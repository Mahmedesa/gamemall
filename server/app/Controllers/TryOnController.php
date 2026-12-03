<?php

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Response;
use App\Services\AvatarAssetsService;
use App\Services\AvatarProfileService;
use App\Services\SizeChartService;
use App\Services\TryOnService;
use RuntimeException;
use Throwable;

/**
 * Web / mobile parity endpoints: product 3D try-on, avatar profile,
 * shared avatar files and size charts.
 */
class TryOnController
{
    private function body(): array
    {
        if (
            isset($_SERVER['CONTENT_TYPE']) &&
            stripos($_SERVER['CONTENT_TYPE'], 'multipart/form-data') !== false
        ) {
            return $_POST;
        }

        $data = json_decode((string) file_get_contents('php://input'), true);

        return is_array($data) ? $data : $_POST;
    }

    private function productId(array $data): int
    {
        $value = $_GET['product_id'] ?? $data['product_id'] ?? null;

        if ($value === null || filter_var($value, FILTER_VALIDATE_INT) === false) {
            throw new RuntimeException('A valid product_id is required', 422);
        }

        return (int) $value;
    }

    private function fail(Throwable $e): void
    {
        $code = (int) $e->getCode();

        if (!in_array($code, [401, 403, 404, 409, 422, 503], true)) {
            error_log('[parity] ' . $e->getMessage());
            $code = $e instanceof \PDOException ? 500 : 400;
        }

        Response::error(
            $code === 500 ? 'Server error' : $e->getMessage(),
            $code
        );
    }

    // ---------------------------------------------------------------- try-on

    /** POST /api/vendor/products/tryon/rebuild {product_id, tryon_type?} */
    public function rebuild(): void
    {
        try {
            $data = $this->body();
            $result = (new TryOnService())->rebuild(Auth::user(), $this->productId($data), $data);
            Response::success($result, '3D build queued');
        } catch (Throwable $e) {
            $this->fail($e);
        }
    }

    /** POST /api/vendor/products/tryon/approve {product_id, approve, note?} */
    public function approve(): void
    {
        try {
            $data = $this->body();
            $result = (new TryOnService())->approve(Auth::user(), $this->productId($data), $data);
            Response::success(
                $result,
                $result['tryon_status'] === 'ready' ? '3D model approved' : '3D model rejected'
            );
        } catch (Throwable $e) {
            $this->fail($e);
        }
    }

    /** GET /api/vendor/products/tryon/status?product_id= */
    public function status(): void
    {
        try {
            $result = (new TryOnService())->status(Auth::user(), $this->productId([]));
            Response::success($result, '3D status fetched');
        } catch (Throwable $e) {
            $this->fail($e);
        }
    }

    /** GET /api/products/tryon/types — the select options for the vendor form. */
    public function types(): void
    {
        Response::success([
            'clothes' => TryOnService::CLOTHES,
            'accessories' => TryOnService::ACCESSORIES,
        ], 'Try-on types');
    }

    // ---------------------------------------------------------- avatar profile

    /** GET /api/customer/avatar */
    public function showAvatar(): void
    {
        try {
            $profile = (new AvatarProfileService())->get(Auth::user());

            // data is null for a customer who never saved an avatar
            Response::json([
                'success' => true,
                'message' => $profile === null ? 'No avatar saved yet' : 'Avatar profile fetched',
                'data' => $profile,
            ]);
        } catch (Throwable $e) {
            $this->fail($e);
        }
    }

    /** PUT /api/customer/avatar (body = the profile document) */
    public function saveAvatar(): void
    {
        try {
            $result = (new AvatarProfileService())->put(
                Auth::user(),
                (string) file_get_contents('php://input')
            );

            if (!$result['saved']) {
                // A newer copy is on the server: the client should load it.
                Response::json([
                    'success' => false,
                    'message' => 'A newer avatar is already saved',
                    'data' => $result['profile'],
                ], 409);
            }

            Response::success($result['profile'], 'Avatar profile saved');
        } catch (Throwable $e) {
            $this->fail($e);
        }
    }

    /** GET /api/avatar/assets */
    public function avatarAssets(): void
    {
        try {
            header('Cache-Control: public, max-age=300');
            Response::success((new AvatarAssetsService())->current(), 'Avatar assets');
        } catch (Throwable $e) {
            $this->fail($e);
        }
    }

    // -------------------------------------------------------------- size chart

    /** GET /api/products/size-chart?product_id= */
    public function sizeChart(): void
    {
        try {
            Response::success(
                (new SizeChartService())->forProduct($this->productId([])),
                'Size chart fetched'
            );
        } catch (Throwable $e) {
            $this->fail($e);
        }
    }

    /** POST /api/vendor/products/size-chart/save {product_id, rows:[...]} */
    public function saveSizeChart(): void
    {
        try {
            $data = $this->body();
            $rows = $data['rows'] ?? null;

            if (is_string($rows)) {
                $rows = json_decode($rows, true);
            }

            Response::success(
                (new SizeChartService())->save(Auth::user(), $this->productId($data), $rows),
                'Size chart saved'
            );
        } catch (Throwable $e) {
            $this->fail($e);
        }
    }
}
