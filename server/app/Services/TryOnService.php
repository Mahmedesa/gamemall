<?php

namespace App\Services;

use App\Core\Database;
use App\Core\Schema;
use App\Models\Product;
use App\Models\Store;
use RuntimeException;
use Throwable;

/**
 * 3D try-on state of a product (parity doc, Part A).
 *
 * tryon_status:
 *   none     never built                     shoppers: photo only
 *   queued   waiting for the worker          vendor: "3D pending"
 *   running  being built                     photo only
 *   review   built, waiting for approval     vendor/admin: preview
 *   ready    approved                        shoppers: Try on
 *   failed   build failed / rejected         vendor: reason + Rebuild
 *   no_type  not a wearable we support       photo only
 *
 * The worker (server/cli/tryon_worker.php) takes queued rows, so saving a
 * product never waits for a build.
 */
class TryOnService
{
    public const MIGRATION = 'server/database/migrations/2026_12_03_01_product_tryon.up.sql';

    public const STATUSES = ['none', 'queued', 'running', 'review', 'ready', 'failed', 'no_type'];

    public const CLOTHES = ['tee', 'shirt', 'sweater', 'pants', 'dress', 'skirt', 'abaya', 'galabeya'];

    public const ACCESSORIES = ['headphones', 'cap', 'glasses'];

    /**
     * Same words, same order as tools/tryon3d/product3d.py and the app's
     * TryOn.Classify (English + Arabic). First match wins, specific first.
     */
    private const RULES = [
        ['galabeya', ['galabeya', 'galabia', 'jalabiya', 'jellabiya', 'thobe', 'kandura', 'جلابية', 'جلابيه', 'ثوب', 'قفطان']],
        ['abaya', ['abaya', 'abaaya', 'عباية', 'عبايه', 'عبائة']],
        ['dress', ['dress', 'gown', 'فستان', 'فساتين']],
        ['skirt', ['skirt', 'جيبة', 'جيبه', 'تنورة', 'تنوره']],
        ['pants', ['pants', 'jeans', 'trouser', 'jogger', 'chino', 'بنطلون', 'بنطال', 'جينز', 'سروال']],
        ['tee', ['t-shirt', 'tshirt', 't shirt', 'tee', 'polo', 'تيشيرت', 'تي شيرت', 'تيشرت', 'بولو']],
        ['sweater', ['hoodie', 'sweater', 'sweatshirt', 'pullover', 'jumper', 'هودي', 'سويتر', 'بلوفر']],
        ['shirt', ['shirt', 'blouse', 'jacket', 'cardigan', 'قميص', 'بلوزة', 'بلوزه', 'جاكيت', 'جاكت']],
        ['headphones', ['headphone', 'headset', 'earphone', 'سماعة', 'سماعه']],
        ['cap', ['cap', 'hat', 'beanie', 'كاب', 'قبعة', 'طاقية']],
        ['glasses', ['glasses', 'sunglasses', 'نظارة', 'نظاره']],
    ];

    /** Fields shoppers never see. */
    private const PRIVATE_FIELDS = ['tryon_error', 'tryon_type_manual', 'tryon_queued_at'];

    private Product $product;
    private Store $store;

    public function __construct()
    {
        $this->product = new Product();
        $this->store = new Store();
    }

    public static function enabled(): bool
    {
        return Schema::hasColumn('shop_vendors_products', 'tryon_status');
    }

    public static function allTypes(): array
    {
        return array_merge(self::CLOTHES, self::ACCESSORIES);
    }

    /**
     * Try-on type for a product name (English or Arabic), or null.
     */
    public static function classify(?string $name): ?string
    {
        $n = ' ' . mb_strtolower((string) $name, 'UTF-8') . ' ';

        foreach (self::RULES as [$type, $words]) {
            foreach ($words as $word) {
                if (mb_strpos($n, $word, 0, 'UTF-8') !== false) {
                    return $type;
                }
            }
        }

        return null;
    }

    /**
     * Reads the optional "tryon_type" a vendor form sends with a product.
     *   missing      → null (keep what is there)
     *   "" / "auto"  → ['auto']     detect from the name again
     *   "none"       → ['none']     vendor says: no try-on
     *   a type       → ['type', t]
     */
    public static function requestedType(array $data): ?array
    {
        if (!array_key_exists('tryon_type', $data)) {
            return null;
        }

        $value = strtolower(trim((string) $data['tryon_type']));

        if ($value === '' || $value === 'auto') {
            return ['auto'];
        }

        if ($value === 'none') {
            return ['none'];
        }

        if (!in_array($value, self::allTypes(), true)) {
            throw new RuntimeException(
                'tryon_type must be one of: auto, none, ' . implode(', ', self::allTypes()),
                422
            );
        }

        return ['type', $value];
    }

    /**
     * Called after a vendor creates or updates a product.
     * Queues a build on create, and on update when the name or photo changed
     * or the vendor changed the try-on type. Never throws: a try-on problem
     * must not fail the product save.
     */
    public function afterProductSaved(
        int $productId,
        ?array $before,
        array $data,
        bool $photosAdded
    ): void {
        try {
            if (!self::enabled()) {
                return;
            }

            $after = $this->product->find($productId);

            if (!$after) {
                return;
            }

            $requested = self::requestedType($data);

            $changed = $before === null
                || $photosAdded
                || $requested !== null
                || ($before['product_name_en'] ?? null) !== ($after['product_name_en'] ?? null)
                || ($before['product_name_ar'] ?? null) !== ($after['product_name_ar'] ?? null)
                || ($before['image'] ?? null) !== ($after['image'] ?? null);

            if (!$changed) {
                return;
            }

            $this->queue($after, $requested);

        } catch (Throwable $e) {
            error_log('[tryon] could not queue product ' . $productId . ': ' . $e->getMessage());
        }
    }

    /**
     * Puts a product in the queue (or no_type), from any status.
     */
    private function queue(array $product, ?array $requested): array
    {
        $manual = (int) ($product['tryon_type_manual'] ?? 0) === 1;
        $type = $product['tryon_type'] ?? null;

        if ($requested !== null) {
            if ($requested[0] === 'auto') {
                $manual = false;
            } elseif ($requested[0] === 'none') {
                $manual = true;
                $type = null;
            } else {
                $manual = true;
                $type = $requested[1];
            }
        }

        if (!$manual) {
            $type = self::classify(
                trim(($product['product_name_en'] ?? '') . ' ' . ($product['product_name_ar'] ?? ''))
            );
        }

        if ($type === null) {
            $fields = [
                'tryon_type' => null,
                'tryon_status' => 'no_type',
                'tryon_error' => null,
                'tryon_queued_at' => null,
            ];
        } else {
            $fields = [
                'tryon_type' => $type,
                'tryon_status' => 'queued',
                'tryon_error' => null,
                'tryon_queued_at' => date('Y-m-d H:i:s'),
            ];
        }

        $fields['tryon_type_manual'] = $manual ? 1 : 0;

        $this->write((int) $product['product_id'], $fields);

        return array_merge($product, $fields);
    }

    private function write(int $productId, array $fields): void
    {
        $sets = [];

        foreach (array_keys($fields) as $column) {
            $sets[] = "{$column} = :{$column}";
        }

        $stmt = Database::connection()->prepare(
            'UPDATE shop_vendors_products SET ' . implode(', ', $sets) .
            ' WHERE product_id = :product_id'
        );

        $fields['product_id'] = $productId;
        $stmt->execute($fields);
    }

    // ------------------------------------------------------------------
    // Vendor / admin endpoints
    // ------------------------------------------------------------------

    /**
     * POST /api/vendor/products/tryon/rebuild {product_id, tryon_type?}
     */
    public function rebuild(array $authUser, int $productId, array $data): array
    {
        Schema::requireColumn('shop_vendors_products', 'tryon_status', self::MIGRATION);

        $product = $this->ownedProduct($authUser, $productId);

        $requested = self::requestedType($data);

        $product = $this->queue($product, $requested);

        return $this->statusPayload($product);
    }

    /**
     * POST /api/vendor/products/tryon/approve {product_id, approve, note?}
     * review → ready, or review → failed with the note.
     */
    public function approve(array $authUser, int $productId, array $data): array
    {
        Schema::requireColumn('shop_vendors_products', 'tryon_status', self::MIGRATION);

        $product = self::isAdmin($authUser)
            ? $this->existingProduct($productId)
            : $this->ownedProduct($authUser, $productId);

        if (($product['tryon_status'] ?? null) !== 'review') {
            throw new RuntimeException(
                'Only a 3D model waiting for review can be approved or rejected (status is ' .
                ($product['tryon_status'] ?? 'none') . ')',
                409
            );
        }

        if (!array_key_exists('approve', $data)) {
            throw new RuntimeException('approve (true or false) is required', 422);
        }

        $approve = filter_var($data['approve'], FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);

        if ($approve === null) {
            throw new RuntimeException('approve must be true or false', 422);
        }

        if ($approve) {
            $fields = ['tryon_status' => 'ready', 'tryon_error' => null];
        } else {
            $note = trim((string) ($data['note'] ?? ''));
            $fields = [
                'tryon_status' => 'failed',
                'tryon_error' => mb_substr($note !== '' ? 'Rejected: ' . $note : 'Rejected in review', 0, 255, 'UTF-8'),
            ];
        }

        $this->write($productId, $fields);

        return $this->statusPayload(array_merge($product, $fields));
    }

    /**
     * GET /api/vendor/products/tryon/status?product_id=
     */
    public function status(array $authUser, int $productId): array
    {
        Schema::requireColumn('shop_vendors_products', 'tryon_status', self::MIGRATION);

        $product = self::isAdmin($authUser)
            ? $this->existingProduct($productId)
            : $this->ownedProduct($authUser, $productId);

        return $this->statusPayload($product);
    }

    private function statusPayload(array $product): array
    {
        $productId = (int) $product['product_id'];
        $version = (int) ($product['tryon_version'] ?? 0);

        $previews = ['m' => null, 'f' => null];

        if ($version > 0) {
            $dir = 'upload/tryon/' . $productId . '/v' . $version;
            $abs = self::serverRoot() . '/' . $dir;

            foreach (['m', 'f'] as $g) {
                $found = glob($abs . '/preview_' . $g . '*.png') ?: [];
                sort($found);

                if ($found !== []) {
                    $previews[$g] = $dir . '/' . basename($found[0]);
                }
            }
        }

        return [
            'product_id' => $productId,
            'tryon_type' => $product['tryon_type'] ?? null,
            'tryon_type_manual' => (int) ($product['tryon_type_manual'] ?? 0),
            'detected_type' => self::classify(
                trim(($product['product_name_en'] ?? '') . ' ' . ($product['product_name_ar'] ?? ''))
            ),
            'tryon_status' => $product['tryon_status'] ?? 'none',
            'tryon_error' => $product['tryon_error'] ?? null,
            'tryon_version' => $version,
            'tryon_glb_m' => $product['tryon_glb_m'] ?? null,
            'tryon_glb_f' => $product['tryon_glb_f'] ?? null,
            'tryon_queued_at' => $product['tryon_queued_at'] ?? null,
            'preview_m' => $previews['m'],
            'preview_f' => $previews['f'],
        ];
    }

    // ------------------------------------------------------------------
    // Public responses
    // ------------------------------------------------------------------

    /**
     * Shoppers only get a 3D file once it is approved (status ready).
     */
    public static function forPublic(array $product): array
    {
        if (!array_key_exists('tryon_status', $product)) {
            return $product;
        }

        if ($product['tryon_status'] !== 'ready') {
            $product['tryon_glb_m'] = null;
            $product['tryon_glb_f'] = null;
        }

        foreach (self::PRIVATE_FIELDS as $field) {
            unset($product[$field]);
        }

        return $product;
    }

    public static function forPublicList(array $products): array
    {
        return array_map([self::class, 'forPublic'], $products);
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    public static function serverRoot(): string
    {
        return dirname(__DIR__, 2);
    }

    public static function isAdmin(array $authUser): bool
    {
        $type = strtolower((string) ($authUser['account_type'] ?? ''));
        $role = strtolower((string) ($authUser['role'] ?? ''));

        return in_array($type, ['admin', 'superadmin'], true)
            || in_array($role, ['admin', 'superadmin'], true);
    }

    private function existingProduct(int $productId): array
    {
        $product = $this->product->find($productId);

        if (!$product) {
            throw new RuntimeException('Product not found', 404);
        }

        return $product;
    }

    /**
     * Product whose store belongs to the signed-in vendor.
     */
    public function ownedProduct(array $authUser, int $productId): array
    {
        if (($authUser['account_type'] ?? null) !== 'vendor' || empty($authUser['vendor_id'])) {
            throw new RuntimeException('Vendor access required', 403);
        }

        $product = $this->existingProduct($productId);

        $store = empty($product['store_id'])
            ? null
            : $this->store->find((int) $product['store_id']);

        if (!$store || (int) $store['Vendors_com_id'] !== (int) $authUser['vendor_id']) {
            throw new RuntimeException('You are not authorized to manage this product', 403);
        }

        return $product;
    }
}
