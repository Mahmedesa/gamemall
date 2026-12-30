<?php

namespace App\Services;

use App\Core\ApiException;
use App\Core\Database;
use App\Core\Schema;
use App\Models\Product;
use App\Models\Store;
use RuntimeException;
use Throwable;

/**
 * Optional vendor size chart in cm (parity doc, Part D).
 * An empty chart means "use the standard chart", as the app does today.
 */
class SizeChartService
{
    public const MIGRATION = 'server/database/migrations/2026_12_03_03_product_size_chart.up.sql';

    public const MAX_ROWS = 20;

    private const CM_FIELDS = ['chest_cm', 'waist_cm', 'hips_cm', 'length_cm'];

    /** Whom a size fits: from => [to, least, most, name in Arabic, in English] */
    private const RANGES = [
        'age_from' => ['age_to', 0, 120, 'العمر', 'age'],
        'weight_from' => ['weight_to', 1, 300, 'الوزن', 'weight'],
    ];

    /**
     * GET /api/products/size-chart?product_id=  (public, active products only)
     */
    public function forProduct(int $productId): array
    {
        Schema::requireTable('shop_product_size_chart', self::MIGRATION);

        $product = (new Product())->find($productId);

        if (!$product || (int) $product['is_active'] !== 1) {
            throw new RuntimeException('Product not found', 404);
        }

        return $this->rows($productId);
    }

    /**
     * POST /api/vendor/products/size-chart/save {product_id, rows: [...]}
     * Replaces the whole chart. rows = [] clears it.
     */
    public function save(array $authUser, int $productId, $rows): array
    {
        Schema::requireTable('shop_product_size_chart', self::MIGRATION);

        (new TryOnService())->ownedProduct($authUser, $productId);

        if (!is_array($rows) || !array_is_list($rows)) {
            throw new RuntimeException('rows must be a list', 422);
        }

        if (count($rows) > self::MAX_ROWS) {
            throw new RuntimeException('A size chart can have at most ' . self::MAX_ROWS . ' sizes', 422);
        }

        $clean = [];
        $labels = [];
        $variantIds = $this->variantIds($productId);

        foreach ($rows as $i => $row) {
            if (!is_array($row)) {
                throw new RuntimeException("rows[{$i}] must be an object", 422);
            }

            $label = trim((string) ($row['size_label'] ?? ''));

            if ($label === '' || mb_strlen($label, 'UTF-8') > 16) {
                throw new RuntimeException("rows[{$i}].size_label is required (max 16 characters)", 422);
            }

            $key = mb_strtolower($label, 'UTF-8');

            if (isset($labels[$key])) {
                throw new RuntimeException("Size {$label} appears twice", 422);
            }

            $labels[$key] = true;

            $variantId = $row['variant_id'] ?? null;

            if ($variantId !== null && $variantId !== '') {
                if (filter_var($variantId, FILTER_VALIDATE_INT) === false || !in_array((int) $variantId, $variantIds, true)) {
                    throw new RuntimeException("rows[{$i}].variant_id is not a variant of this product", 422);
                }

                $variantId = (int) $variantId;
            } else {
                $variantId = null;
            }

            $item = [
                'size_label' => $label,
                'variant_id' => $variantId,
                'sort_order' => isset($row['sort_order']) && is_numeric($row['sort_order'])
                    ? (int) $row['sort_order']
                    : $i,
            ];

            $hasMeasure = false;

            foreach (self::CM_FIELDS as $field) {
                $value = $row[$field] ?? null;

                if ($value === null || $value === '') {
                    $item[$field] = null;
                    continue;
                }

                if (!is_numeric($value) || (float) $value < 10 || (float) $value > 300) {
                    throw new RuntimeException("rows[{$i}].{$field} must be between 10 and 300 cm", 422);
                }

                $item[$field] = round((float) $value, 1);
                $hasMeasure = true;
            }

            foreach (self::RANGES as $from => [$to, $least, $most, $ar, $en]) {
                foreach ([$from, $to] as $field) {
                    $value = $row[$field] ?? null;
                    $item[$field] = null;

                    if ($value === null || $value === '') {
                        continue;
                    }
                    if (!is_numeric($value) || $value < $least || $value > $most) {
                        throw new ApiException(
                            'VALIDATION_ERROR',
                            "المقاس {$label}: {$ar} يجب أن يكون بين {$least} و {$most}",
                            "Size {$label}: {$en} must be between {$least} and {$most}",
                            422
                        );
                    }

                    $item[$field] = $en === 'age' ? (int) $value : round((float) $value, 1);
                    $hasMeasure = true;
                }

                if ($item[$from] !== null && $item[$to] !== null && $item[$from] > $item[$to]) {
                    throw new ApiException(
                        'VALIDATION_ERROR',
                        "المقاس {$label}: {$ar} «من» يجب ألا يزيد عن «إلى»",
                        "Size {$label}: {$en} \"from\" must not be more than \"to\"",
                        422
                    );
                }
            }

            if (!$hasMeasure) {
                throw new RuntimeException("rows[{$i}] needs at least one measurement in cm, an age or a weight", 422);
            }

            $clean[] = $item;
        }

        $db = Database::connection();

        try {
            $db->beginTransaction();

            $db->prepare('DELETE FROM shop_product_size_chart WHERE product_id = ?')
                ->execute([$productId]);

            $insert = $db->prepare(
                'INSERT INTO shop_product_size_chart ' .
                '(product_id, size_label, variant_id, chest_cm, waist_cm, hips_cm, length_cm, age_from, age_to, weight_from, weight_to, sort_order) ' .
                'VALUES (:product_id, :size_label, :variant_id, :chest_cm, :waist_cm, :hips_cm, :length_cm, :age_from, :age_to, :weight_from, :weight_to, :sort_order)'
            );

            foreach ($clean as $item) {
                $insert->execute(['product_id' => $productId] + $item);
            }

            $db->commit();
        } catch (Throwable $e) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }

            throw $e;
        }

        return $this->rows($productId);
    }

    private function rows(int $productId): array
    {
        $stmt = Database::connection()->prepare(
            'SELECT id, product_id, size_label, variant_id, chest_cm, waist_cm, hips_cm, length_cm, age_from, age_to, weight_from, weight_to, sort_order ' .
            'FROM shop_product_size_chart WHERE product_id = ? ORDER BY sort_order ASC, id ASC'
        );
        $stmt->execute([$productId]);

        $rows = $stmt->fetchAll() ?: [];

        foreach ($rows as &$row) {
            foreach (self::CM_FIELDS as $field) {
                $row[$field] = $row[$field] === null ? null : (float) $row[$field];
            }
            foreach (self::RANGES as $from => [$to]) {
                $row[$from] = $row[$from] === null ? null : (float) $row[$from];
                $row[$to] = $row[$to] === null ? null : (float) $row[$to];
            }
        }
        unset($row);

        return $rows;
    }

    private function variantIds(int $productId): array
    {
        if (!Schema::hasTable('shop_product_variants')) {
            return [];
        }

        $stmt = Database::connection()->prepare(
            'SELECT variant_id FROM shop_product_variants WHERE product_id = ?'
        );
        $stmt->execute([$productId]);

        return array_map('intval', $stmt->fetchAll(\PDO::FETCH_COLUMN) ?: []);
    }
}
