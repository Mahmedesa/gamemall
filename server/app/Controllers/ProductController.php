<?php

namespace App\Controllers;

use App\Services\ProductService;
use App\Core\Response;
use App\Core\Auth;
use RuntimeException;
use Throwable;

class ProductController
{
    private ProductService $productService;

    public function __construct()
    {
        $this->productService = new ProductService();
    }

    /**
     * Get JSON request body
     */
    
/**
 * قراءة البيانات سواء JSON أو multipart/form-data
 */
private function getRequestData(): array
{
    if (
        isset($_SERVER['CONTENT_TYPE']) &&
        stripos($_SERVER['CONTENT_TYPE'], 'multipart/form-data') !== false
    ) {
        return $_POST;
    }

    $input = file_get_contents('php://input');

    if (!$input) {
        return [];
    }

    $data = json_decode($input, true);

    return is_array($data) ? $data : [];
}

/**
 * رفع صورة المنتج إلى server/upload/products
 * يرجع المسار النسبي الذي سيتم حفظه في قاعدة البيانات.
 */
private function uploadProductImage(): ?string
{
    if (
        !isset($_FILES['image']) ||
        !is_array($_FILES['image']) ||
        $_FILES['image']['error'] === UPLOAD_ERR_NO_FILE
    ) {
        return null;
    }

    $file = $_FILES['image'];

    if ($file['error'] !== UPLOAD_ERR_OK) {
        throw new RuntimeException(
            'Image upload failed. Error code: ' . $file['error'],
            422
        );
    }

    // الحد الأقصى 5 ميجابايت
    if ($file['size'] > 5 * 1024 * 1024) {
        throw new RuntimeException(
            'Image size must not exceed 5 MB',
            422
        );
    }

    if (!is_uploaded_file($file['tmp_name'])) {
        throw new RuntimeException('Invalid uploaded image', 422);
    }

    // التحقق من نوع الملف الفعلي، وليس امتداده فقط
    $finfo = new \finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->file($file['tmp_name']);

    $allowedTypes = [
        'image/jpeg' => 'jpg',
        'image/png'  => 'png',
        'image/webp' => 'webp',
    ];

    if (!isset($allowedTypes[$mime])) {
        throw new RuntimeException(
            'Only JPG, PNG and WEBP images are allowed',
            422
        );
    }

    // __DIR__ = server/app/Controllers
    // dirname(__DIR__, 2) = مجلد server
    $uploadDirectory = dirname(__DIR__, 2)
        . DIRECTORY_SEPARATOR . 'upload'
        . DIRECTORY_SEPARATOR . 'products';

    if (
        !is_dir($uploadDirectory) &&
        !mkdir($uploadDirectory, 0755, true) &&
        !is_dir($uploadDirectory)
    ) {
        throw new RuntimeException(
            'Could not create product upload directory',
            500
        );
    }

    if (!is_writable($uploadDirectory)) {
        throw new RuntimeException(
            'Product upload directory is not writable',
            500
        );
    }

    // اسم عشوائي لمنع تعارض الأسماء أو استخدام اسم الملف الأصلي
    $filename = bin2hex(random_bytes(16))
        . '.' . $allowedTypes[$mime];

    $destination = $uploadDirectory
        . DIRECTORY_SEPARATOR . $filename;

    if (!move_uploaded_file($file['tmp_name'], $destination)) {
        throw new RuntimeException(
            'Could not save uploaded image',
            500
        );
    }

    return 'upload/products/' . $filename;
}

/**
 * رفع عدة صور من images[]، مع استمرار دعم الحقل القديم image.
 * يرجع قائمة بالمسارات النسبية المحفوظة.
 */
private function uploadProductImages(): array
{
    $originalImageField = $_FILES['image'] ?? null;
    $uploadedPaths = [];

    try {
        $files = [];

        if (isset($_FILES['images']) && is_array($_FILES['images'])) {
            $field = $_FILES['images'];

            // صيغة متعددة الملفات: images[]
            if (is_array($field['name'] ?? null)) {
                $count = count($field['name']);
                for ($i = 0; $i < $count; $i++) {
                    $files[] = [
                        'name' => $field['name'][$i] ?? '',
                        'type' => $field['type'][$i] ?? '',
                        'tmp_name' => $field['tmp_name'][$i] ?? '',
                        'error' => $field['error'][$i] ?? UPLOAD_ERR_NO_FILE,
                        'size' => $field['size'][$i] ?? 0,
                    ];
                }
            } else {
                // يقبل أيضًا ملفًا واحدًا مرسلًا باسم images
                $files[] = $field;
            }
        } elseif (isset($_FILES['image']) && is_array($_FILES['image'])) {
            // التوافق مع الواجهة القديمة التي ترسل image
            $files[] = $_FILES['image'];
        }

        foreach ($files as $file) {
            if (($file['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
                continue;
            }

            // إعادة استخدام التحقق الحالي من النوع والحجم ومكان الحفظ
            $_FILES['image'] = $file;
            $path = $this->uploadProductImage();

            if ($path !== null) {
                $uploadedPaths[] = $path;
            }
        }

        return $uploadedPaths;
    } catch (Throwable $e) {
        $this->removeUploadedImages($uploadedPaths);
        throw $e;
    } finally {
        if ($originalImageField === null) {
            unset($_FILES['image']);
        } else {
            $_FILES['image'] = $originalImageField;
        }
    }
}

/**
 * حذف مجموعة صور رُفعت لكن فشلت عملية حفظها.
 */
private function removeUploadedImages(array $imagePaths): void
{
    foreach ($imagePaths as $imagePath) {
        $this->removeUploadedImage($imagePath);
    }
}

/**
 * حذف الصورة المرفوعة إذا فشلت عملية حفظ المنتج.
 */
private function removeUploadedImage(?string $imagePath): void
{
    if (!$imagePath) {
        return;
    }

    $prefix = 'upload/products/';

    if (strpos($imagePath, $prefix) !== 0) {
        return;
    }

    $filename = substr($imagePath, strlen($prefix));

    // السماح بأسماء الملفات المولدة فقط
    if (!preg_match('/^[a-f0-9]{32}\.(jpg|png|webp)$/', $filename)) {
        return;
    }

    $path = dirname(__DIR__, 2)
        . DIRECTORY_SEPARATOR . 'upload'
        . DIRECTORY_SEPARATOR . 'products'
        . DIRECTORY_SEPARATOR . $filename;

    if (is_file($path)) {
        @unlink($path);
    }
}

    /**
     * قراءة id (store_id أو product_id) من query string أو body
     */
    private function resolveId(array $data, string $key): int
    {
        $value = $_GET[$key] ?? $data[$key] ?? null;

        if (
            $value === null ||
            filter_var($value, FILTER_VALIDATE_INT) === false
        ) {
            throw new RuntimeException(
                "A valid {$key} is required",
                422
            );
        }

        return (int) $value;
    }

    /**
     * تحويل كود الاستثناء لكود HTTP صحيح
     */
    private function statusFromException(Throwable $e): int
    {
        $code = $e->getCode();

        if (in_array($code, [401, 403, 404, 422], true)) {
            return $code;
        }

        return 400;
    }

    /**
     * List products for a given store owned by the authenticated vendor
     * GET /api/vendor/products?store_id=5
     */
    public function index(): void
    {
        try {

            $authUser = Auth::user();

            $storeId = $this->resolveId([], 'store_id');

            $result = $this->productService->listByStore($authUser, $storeId);

            Response::success(
                $result,
                'Products fetched successfully'
            );

        } catch (Throwable $e) {

            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }

    /**
     * Show a single product (must belong to a store owned by the vendor)
     * GET /api/vendor/products/show?product_id=10
     */
    public function show(): void
    {
        try {

            $authUser = Auth::user();

            $productId = $this->resolveId([], 'product_id');

            $result = $this->productService->show($authUser, $productId);

            Response::success(
                $result,
                'Product fetched successfully'
            );

        } catch (Throwable $e) {

            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }


    /**
 * POST /api/vendor/products/attributes/create
 * إنشاء خاصية عامة مشتركة بين البائعين
 */
public function createAttribute(): void
{
    try {
        $authUser = Auth::user();
        $data = $this->getRequestData();

        $result = $this->productService->createAttribute(
            $authUser,
            $data
        );

        Response::success(
            $result,
            'Product attribute created successfully',
            201
        );
    } catch (Throwable $e) {
        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}

/**
 * POST /api/vendor/products/attributes/values/create
 * إضافة قيمة إلى خاصية موجودة
 */
public function createAttributeValue(): void
{
    try {
        $authUser = Auth::user();
        $data = $this->getRequestData();

        $result = $this->productService->createAttributeValue(
            $authUser,
            $data
        );

        Response::success(
            $result,
            'Attribute value created successfully',
            201
        );
    } catch (Throwable $e) {
        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}

/**
 * POST /api/vendor/products/attributes/assign
 * ربط خاصية بمنتج وتحديد هل هي مطلوبة أم اختيارية
 */
public function assignAttributeToProduct(): void
{
    try {
        $authUser = Auth::user();
        $data = $this->getRequestData();

        $result = $this->productService->assignAttributeToProduct(
            $authUser,
            $data
        );

        Response::success(
            $result,
            'Attribute assigned to product successfully',
            201
        );
    } catch (Throwable $e) {
        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}


/**
 * GET /api/vendor/products/attributes?product_id=1
 */
public function attributes(): void
{
    try {
        $authUser = Auth::user();
        $productId = $this->resolveId([], 'product_id');

        $attributes = $this->productService->productAttributes(
            $authUser,
            $productId
        );

        Response::success(
            $attributes,
            'Product attributes fetched successfully'
        );
    } catch (Throwable $e) {
        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}

/**
 * GET /api/vendor/products/attributes/all
 * جلب جميع الخصائص العامة الموجودة في قاعدة البيانات
 */
public function allAttributes(): void
{
    try {
        $authUser = Auth::user();

        $attributes = $this->productService->allProductAttributes(
            $authUser
        );

        Response::success(
            $attributes,
            'All product attributes fetched successfully'
        );
    } catch (Throwable $e) {
        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}

/**
 * GET /api/vendor/products/variants?product_id=2
 */
public function variants(): void
{
    try {
        $authUser = Auth::user();

        $productId = $this->resolveId([], 'product_id');

        $variants = $this->productService->productVariants(
            $authUser,
            $productId
        );

        Response::success(
            $variants,
            'Product variants fetched successfully'
        );
    } catch (Throwable $e) {
        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}



/**
 * POST /api/vendor/products/variants/create
 */
public function createVariant(): void
{
    try {
        $authUser = Auth::user();
        $data = $this->getRequestData();

        $result = $this->productService->createVariant(
            $authUser,
            $data
        );

        Response::success(
            $result,
            'Product variant created successfully',
            201
        );
    } catch (Throwable $e) {
        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}

/**
 * POST /api/vendor/products/variants/update
 */
public function updateVariant(): void
{
    try {
        $authUser = Auth::user();
        $data = $this->getRequestData();

        $variantId = $this->resolveId($data, 'variant_id');

        $result = $this->productService->updateVariant(
            $authUser,
            $variantId,
            $data
        );

        Response::success(
            $result,
            'Product variant updated successfully'
        );
    } catch (Throwable $e) {
        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}

public function deactivateVariant(): void
{
    try {
        $authUser = Auth::user();
        $data = $this->getRequestData();
        $variantId = $this->resolveId($data, 'variant_id');

        $result = $this->productService->deactivateVariant(
            $authUser,
            $variantId
        );

        Response::success(
            $result,
            'Product variant deactivated successfully'
        );
    } catch (Throwable $e) {
        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}

public function activateVariant(): void
{
    try {
        $authUser = Auth::user();
        $data = $this->getRequestData();
        $variantId = $this->resolveId($data, 'variant_id');

        $result = $this->productService->activateVariant(
            $authUser,
            $variantId
        );

        Response::success(
            $result,
            'Product variant activated successfully'
        );
    } catch (Throwable $e) {
        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}

    /**
     * Create a product inside a store owned by the authenticated vendor
     * POST /api/vendor/products  body: { "store_id": 5, "product_name_en": "...", ... }
     */
    
public function store(): void
{
    $uploadedImages = [];

    try {
        $authUser = Auth::user();
        $data = $this->getRequestData();

        $uploadedImages = $this->uploadProductImages();

        if ($uploadedImages !== []) {
            $data['images'] = $uploadedImages;
            // الاحتفاظ بالصورة الأولى في العمود القديم للتوافق مع النظام الحالي.
            $data['image'] = $uploadedImages[0];
        }

        $result = $this->productService->create($authUser, $data);

        Response::success(
            $result,
            'Product created successfully',
            201
        );
    } catch (Throwable $e) {
        $this->removeUploadedImages($uploadedImages);

        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}

    /**
     * Update a product owned (via its store) by the authenticated vendor
     * POST /api/vendor/products/update  body: { "product_id": 10, ... }
     */
   
public function update(): void
{
    $uploadedImages = [];

    try {
        $authUser = Auth::user();
        $data = $this->getRequestData();
        $productId = $this->resolveId($data, 'product_id');

        $uploadedImages = $this->uploadProductImages();

        if ($uploadedImages !== []) {
            $data['images'] = $uploadedImages;
        }

        $result = $this->productService->update(
            $authUser,
            $productId,
            $data
        );

        Response::success(
            $result,
            'Product updated successfully'
        );
    } catch (Throwable $e) {
        $this->removeUploadedImages($uploadedImages);

        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}

    /**
     * Delete a product owned (via its store) by the authenticated vendor
     * POST /api/vendor/products/delete  body: { "product_id": 10 }
     */
    public function destroy(): void
    {
        try {

            $authUser = Auth::user();

            $data = $this->getRequestData();

            $productId = $this->resolveId($data, 'product_id');

            $this->productService->delete($authUser, $productId);

            Response::success(
                [],
                'Product deleted successfully'
            );

        } catch (Throwable $e) {

            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }
    public function publicIndex(): void
    {
        try {
            $storeId = $_GET['store_id'] ?? null;

            if ($storeId !== null) {
                if (
                    filter_var($storeId, FILTER_VALIDATE_INT) === false
                ) {
                    throw new RuntimeException(
                        'A valid store_id is required',
                        422
                    );
                }

                $storeId = (int) $storeId;
            }

            $result = $this->productService->publicList($storeId);

            Response::success(
                $result,
                'Products fetched successfully'
            );
        } catch (Throwable $e) {
            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }

    public function publicShow(): void
    {
        try {
            $productId = $this->resolveId([], 'product_id');

            $result = $this->productService->publicShow($productId);

            Response::success(
                $result,
                'Product fetched successfully'
            );
        } catch (Throwable $e) {
            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }

    /**
 * GET /api/products/variants?product_id=2
 */
public function publicVariants(): void
{
    try {
        $productId = $this->resolveId([], 'product_id');

        $variants = $this->productService->publicProductVariants(
            $productId
        );

        Response::success(
            $variants,
            'Product variants fetched successfully'
        );
    } catch (Throwable $e) {
        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}
}