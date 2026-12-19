import { useEffect, useState } from "react";
import { Text, Html } from "@react-three/drei";
import ProductDisplay from "./ProductDisplay";

const API_BASE_URL = "http://localhost/gmaemalling/server/public/api";
const SERVER_BASE_URL = "http://localhost/gmaemalling/server";

function getProductsFromResponse(response) {
    if (Array.isArray(response)) return response;
    if (Array.isArray(response?.products)) return response.products;
    if (Array.isArray(response?.data)) return response.data;
    if (Array.isArray(response?.data?.products)) return response.data.products;
    if (Array.isArray(response?.data?.data)) return response.data.data;
    return [];
}

function getProductName(product) {
    return (
        product?.product_name_en ||
        product?.product_name_ar ||
        product?.name ||
        product?.title ||
        "Product"
    );
}

function getProductPricing(item, parentProduct = null) {
    const originalPrice = Number(
        item?.selling_price ??
        item?.original_price ??
        item?.product_price ??
        item?.price ??
        0
    );

    const discountEnabled =
        Number(
            item?.discount_enabled ??
            parentProduct?.discount_enabled ??
            0
        ) === 1;

    const apiFinalPrice = Number(item?.final_price);

    if (
        item?.final_price !== undefined &&
        item?.final_price !== null &&
        Number.isFinite(apiFinalPrice) &&
        apiFinalPrice >= 0 &&
        apiFinalPrice <= originalPrice
    ) {
        return {
            ...item,
            original_price: originalPrice,
            final_price: apiFinalPrice,
            discount_amount: Number(
                item?.discount_amount ??
                originalPrice - apiFinalPrice
            ),
            has_discount: apiFinalPrice < originalPrice,
        };
    }

    if (!discountEnabled) {
        return {
            ...item,
            original_price: originalPrice,
            final_price: originalPrice,
            discount_amount: 0,
            has_discount: false,
        };
    }

    const discountType =
        item?.discount_type ??
        parentProduct?.discount_type ??
        "percentage";

    const discountValue = Number(
        item?.discount_value ??
        parentProduct?.discount_value ??
        0
    );

    let discountAmount = 0;

    if (discountType === "percentage") {
        discountAmount = originalPrice * discountValue / 100;
    } else if (discountType === "fixed") {
        discountAmount = discountValue;
    }

    discountAmount = Math.min(
        Math.max(discountAmount, 0),
        originalPrice
    );

    const finalPrice = originalPrice - discountAmount;

    return {
        ...item,
        original_price: originalPrice,
        final_price: finalPrice,
        discount_amount: discountAmount,
        has_discount: discountAmount > 0,
    };
}

function getProductImageUrl(image) {
    const imageValue =
        (typeof image === "string" ? image : null) ||
        image?.image_url ||
        image?.image_path ||
        image?.image ||
        null;

    if (!imageValue || typeof imageValue !== "string") return null;

    if (/^https?:\/\//i.test(imageValue)) {
        return imageValue;
    }

    let path = imageValue.replace(/^\/+/, "");

    if (path.startsWith("gamemall/server/")) {
        path = path.slice("gamemall/server/".length);
    } else if (path.startsWith("server/")) {
        path = path.slice("server/".length);
    }

    return `${SERVER_BASE_URL}/${path}`;
}

function getProductImages(product) {
    const images = Array.isArray(product?.images)
        ? product.images
        : [];

    const normalizedImages = images
        .map(getProductImageUrl)
        .filter(Boolean);

    if (normalizedImages.length > 0) {
        return normalizedImages;
    }

    const fallback = getProductImageUrl(
        product?.image_url ||
        product?.image_path ||
        product?.product_image ||
        product?.image
    );

    return fallback ? [fallback] : [];
}

function getProductImage(product) {
    return getProductImages(product)[0] || null;
}
function getProductModel(product) {
    const modelValue = product?.model_url;

    if (!modelValue || typeof modelValue !== "string") {
        return null;
    }

    if (/^https?:\/\//i.test(modelValue)) {
        return modelValue;
    }

    let relativePath = modelValue.replace(/^\/+/, "");

    if (relativePath.startsWith("server/")) {
        relativePath = relativePath.slice("server/".length);
    }

    return `${SERVER_BASE_URL}/${relativePath}`;
}

function Shelf({
    position,
    rotation = 0,
    width = 3.8,
    products = [],
    onProductSelect,
}) {
    const levels = [0.65, 1.45, 2.25];
    const productPositions = [-width * 0.28, 0, width * 0.28];

    return (
        <group position={position} rotation={[0, rotation, 0]}>
            {/* جسم الرف */}
            <mesh position={[0, 1.45, 0]}>
                <boxGeometry args={[width, 2.9, 0.65]} />
                <meshStandardMaterial
                    color="#252936"
                    metalness={0.35}
                    roughness={0.45}
                />
            </mesh>

            {/* مستويات الرف */}
            {levels.map((y, index) => (
                <mesh key={index} position={[0, y, -0.38]}>
                    <boxGeometry args={[width, 0.1, 0.75]} />
                    <meshStandardMaterial
                        color="#555b6e"
                        metalness={0.2}
                        roughness={0.5}
                    />
                </mesh>
            ))}

            {/* أول 3 منتجات مخصصة لهذا الرف */}
            {products.slice(0, 3).map((product, index) => {
    const pricedProduct = getProductPricing(product);

    return (
        <ProductDisplay
            key={
                product.id ??
                product.product_id ??
                `${getProductName(product)}-${index}`
            }
            position={[productPositions[index], 0.98, -0.5]}
            scale={0.8}
            color="#7c3cff"
            imageUrl={getProductImage(product)}
            modelUrl={getProductModel(product)}
            name={getProductName(product)}
            price={pricedProduct.final_price}
            product={pricedProduct}
            onSelect={onProductSelect}
        />
    );
})}
        </group>
    );
}

function Counter({ position, counterWidth = 2.5 }) {
    return (
        <group position={position}>
            <mesh position={[0, 0.65, 0]}>
                <boxGeometry args={[counterWidth, 1.3, 1.1]} />
                <meshStandardMaterial
                    color="#171923"
                    metalness={0.5}
                    roughness={0.35}
                />
            </mesh>

            <mesh position={[0, 1.35, 0]}>
                <boxGeometry
                    args={[Math.max(counterWidth - 0.25, 1.5), 0.12, 0.95]}
                />
                <meshStandardMaterial color="#7c3cff" />
            </mesh>
        </group>
    );
}


function SavedLayoutItem({
    item,
    products = [],
    onProductSelect,
}) {
    const width = Math.max(Number(item.width) || 1, 0.1);
    const height = Math.max(Number(item.height) || 1, 0.1);
    const depth = Math.max(Number(item.depth) || 1, 0.1);

    const type = String(item.item_type || "").toLowerCase();

    const position = [
        Number(item.position_x) || 0,
        Number(item.position_y) || 0,
        Number(item.position_z) || 0,
    ];

    const rotation = [
        Number(item.rotation_x) || 0,
        Number(item.rotation_y) || 0,
        Number(item.rotation_z) || 0,
    ];

    const materialColor = type === "shelf" ? "#252936" : "#171923";

    return (
        <group position={position} rotation={rotation}>
            {/* جسم العنصر: يبدأ من مستوى الأرضية */}
            <mesh position={[0, height / 2, 0]}>
                <boxGeometry args={[width, height, depth]} />
                <meshStandardMaterial
                    color={materialColor}
                    metalness={0.35}
                    roughness={0.45}
                />
            </mesh>

            {/* الرفوف الداخلية */}
            {type === "shelf" &&
                [0.35, 0.62, 0.85].map((level) => (
                    <mesh
                        key={level}
                        position={[
                            0,
                            height * level,
                            depth / 2 + 0.015,
                        ]}
                    >
                        <boxGeometry
                            args={[width, 0.08, Math.min(depth, 0.8)]}
                        />
                        <meshStandardMaterial
                            color="#555b6e"
                            metalness={0.2}
                            roughness={0.5}
                        />
                    </mesh>
                ))}

            {/* واجهة مضيئة لوحدة العرض */}
            {type === "display" && (
                <mesh
                    position={[
                        0,
                        height * 0.65,
                        depth / 2 + 0.02,
                    ]}
                >
                    <boxGeometry
                        args={[
                            width * 0.78,
                            height * 0.42,
                            0.04,
                        ]}
                    />
                    <meshStandardMaterial
                        color="#7c3cff"
                        emissive="#7c3cff"
                        emissiveIntensity={0.45}
                        metalness={0.2}
                    />
                </mesh>
            )}

            {/* المنتجات على الرف */}
            {type === "shelf" &&
    products.slice(0, 3).map((product, index) => {
        const pricedProduct = getProductPricing(product);

        return (
            <ProductDisplay
                key={
                    product.id ??
                    product.product_id ??
                    `${getProductName(product)}-${index}`
                }
                position={[
                    (index - 1) * width * 0.27,
                    height * 0.7,
                    depth / 2 + 0.08,
                ]}
                scale={0.55}
                color="#7c3cff"
                imageUrl={getProductImage(product)}
                modelUrl={getProductModel(product)}
                name={getProductName(product)}
                price={pricedProduct.final_price}
                product={pricedProduct}
                onSelect={onProductSelect}
            />
        );
    })}
        </group>
    );
}


function EntranceFrame({ width, height, depth }) {
    const entranceWidth = Math.min(Math.max(width * 0.36, 1.6), 2.6);

    return (
        <group>
            {/* الباب الشمال */}
            <mesh
                position={[
                    -(entranceWidth / 2 + 0.12),
                    height / 2,
                    depth / 2,
                ]}
            >
                <boxGeometry args={[0.22, height, 0.22]} />
                <meshStandardMaterial
                    color="#7c3cff"
                    emissive="#7c3cff"
                    emissiveIntensity={0.5}
                />
            </mesh>

            {/* الباب اليمين */}
            <mesh
                position={[
                    entranceWidth / 2 + 0.12,
                    height / 2,
                    depth / 2,
                ]}
            >
                <boxGeometry args={[0.22, height, 0.22]} />
                <meshStandardMaterial
                    color="#7c3cff"
                    emissive="#7c3cff"
                    emissiveIntensity={0.5}
                />
            </mesh>

            {/* أعلى الباب */}
            <mesh position={[0, height - 0.12, depth / 2]}>
                <boxGeometry args={[entranceWidth + 0.45, 0.22, 0.22]} />
                <meshStandardMaterial
                    color="#7c3cff"
                    emissive="#7c3cff"
                    emissiveIntensity={0.5}
                />
            </mesh>
        </group>
    );
}

export default function StoreInterior({
    store,
    onExit,
    onProductSelect,
}) {
    const [products, setProducts] = useState([]);
    const [productsLoading, setProductsLoading] = useState(false);
    const [productsError, setProductsError] = useState("");
    const [selectedProduct, setSelectedProduct] = useState(null);
    const [productVariants, setProductVariants] = useState([]);
const [variantsLoading, setVariantsLoading] = useState(false);
const [variantsError, setVariantsError] = useState("");
const [selectedVariant, setSelectedVariant] = useState(null);
    const [savedLayout, setSavedLayout] = useState(null);
const [layoutLoading, setLayoutLoading] = useState(false);
const [layoutError, setLayoutError] = useState("");

    const storeId =
        store?.storeId ??
        store?.store_id ??
        store?.id ??
        store?.shop_id ??
        null;

    useEffect(() => {
        if (!storeId) {
            setProducts([]);
            setProductsError("معرّف المحل غير موجود، لذلك لا يمكن تحميل المنتجات.");
            return;
        }

        const controller = new AbortController();

        async function loadProducts() {
            setProductsLoading(true);
            setProductsError("");

            try {
                const response = await fetch(
                    `${API_BASE_URL}/products?store_id=${encodeURIComponent(storeId)}`,
                    {
                        method: "GET",
                        headers: { Accept: "application/json" },
                        signal: controller.signal,
                    }
                );

                const responseData = await response.json();

                if (!response.ok) {
                    throw new Error(
                        responseData?.message ||
                        responseData?.error ||
                        `فشل تحميل المنتجات (HTTP ${response.status}).`
                    );
                }

                const productList = getProductsFromResponse(responseData);
                setProducts(productList);

                if (productList.length === 0) {
                    setProductsError("لا توجد منتجات متاحة للعرض في هذا المحل حاليًا.");
                }
            } catch (error) {
                if (error.name !== "AbortError") {
                    console.error("Failed to load store products:", error);
                    setProducts([]);
                    setProductsError(
                        error.message || "حدث خطأ أثناء تحميل منتجات المحل."
                    );
                }
            } finally {
                if (!controller.signal.aborted) {
                    setProductsLoading(false);
                }
            }
        }

        loadProducts();
        return () => controller.abort();
    }, [storeId]);


    
useEffect(() => {
    if (!storeId) {
        setSavedLayout(null);
        setLayoutError("معرّف المحل غير موجود.");
        return;
    }

    const controller = new AbortController();

    async function loadStoreLayout() {
        setLayoutLoading(true);
        setLayoutError("");

        try {
            const response = await fetch(
                `${API_BASE_URL}/stores/layout?store_id=${encodeURIComponent(storeId)}`,
                {
                    method: "GET",
                    headers: { Accept: "application/json" },
                    signal: controller.signal,
                }
            );

            const responseData = await response.json();

            if (!response.ok || !responseData?.success) {
                throw new Error(
                    responseData?.message ||
                    `فشل تحميل تصميم المحل (HTTP ${response.status}).`
                );
            }

            setSavedLayout(responseData.data);
        } catch (error) {
            if (error.name !== "AbortError") {
                console.error("Failed to load store layout:", error);
                setSavedLayout(null);
                setLayoutError(
                    error.message || "حدث خطأ أثناء تحميل تصميم المحل."
                );
            }
        } finally {
            if (!controller.signal.aborted) {
                setLayoutLoading(false);
            }
        }
    }

    loadStoreLayout();

    return () => controller.abort();
}, [storeId]);


useEffect(() => {
    if (!selectedProduct?.product_id) {
        setProductVariants([]);
        setSelectedVariant(null);
        setVariantsError("");
        return;
    }

    const controller = new AbortController();

    const loadVariants = async () => {
        setVariantsLoading(true);
        setVariantsError("");
        setProductVariants([]);
        setSelectedVariant(null);

        try {
            const response = await fetch(
                `${API_BASE_URL}/products/variants?product_id=${selectedProduct.product_id}`,
                { signal: controller.signal }
            );

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || "فشل تحميل خيارات المنتج"
                );
            }

            const variants = Array.isArray(result.data)
                ? result.data
                : [];

           const activeVariants = variants
    .filter((variant) => Number(variant.is_active) === 1)
    .map((variant) => {
        const pricing = getProductPricing(
            variant,
            selectedProduct
        );

        return {
            ...variant,
            ...pricing,
        };
    });

setProductVariants(activeVariants);
onProductSelect?.(selectedProduct, activeVariants);
            
        } catch (error) {
            if (error.name !== "AbortError") {
                setVariantsError(error.message);
            }
        } finally {
            if (!controller.signal.aborted) {
                setVariantsLoading(false);
            }
        }
    };

    loadVariants();

    return () => controller.abort();
}, [selectedProduct?.product_id]);
    if (!store) return null;

const layoutStore = savedLayout?.store;

const width = Number(layoutStore?.width ?? store.width) || 6;
const depth = Number(layoutStore?.depth ?? store.depth) || 10;
const height = Number(layoutStore?.height ?? store.height) || 5.5;

const layoutItems = savedLayout?.items || [];
const productPlacements = savedLayout?.placements || [];


    const handleProductSelect = (product) => {
    setSelectedProduct(product);
    setProductVariants([]);
    setSelectedVariant(null);
    setVariantsError("");

    onProductSelect?.(product, []);
};


    return (
        <group
            position={store.position || [0, 0, 0]}
            rotation={[0, store.rotation || 0, 0]}
        >
            {/* FLOOR */}
            <mesh position={[0, 0.05, 0]}>
                <boxGeometry args={[width, 0.1, depth]} />
                <meshStandardMaterial color="#181b25" roughness={0.65} />
            </mesh>

            {/* BACK WALL */}
            <mesh position={[0, height / 2, -depth / 2]}>
                <boxGeometry args={[width, height, 0.18]} />
                <meshStandardMaterial color="#202330" roughness={0.55} />
            </mesh>

            {/* LEFT WALL */}
            <mesh position={[-width / 2, height / 2, 0]}>
                <boxGeometry args={[0.18, height, depth]} />
                <meshStandardMaterial color="#202330" roughness={0.55} />
            </mesh>

            {/* RIGHT WALL */}
            <mesh position={[width / 2, height / 2, 0]}>
                <boxGeometry args={[0.18, height, depth]} />
                <meshStandardMaterial color="#202330" roughness={0.55} />
            </mesh>

            {/* CEILING */}
            <mesh position={[0, height, 0]}>
                <boxGeometry args={[width, 0.15, depth]} />
                <meshStandardMaterial color="#10121a" roughness={0.7} />
            </mesh>

            {/* ENTRANCE */}
            <EntranceFrame width={width} height={height} depth={depth} />

            {/* STORE SIGN */}
            <group position={[0, height - 0.75, -depth / 2 + 0.15]}>
                <mesh>
                    <boxGeometry args={[width * 0.7, 0.75, 0.08]} />
                    <meshStandardMaterial
                        color="#11131c"
                        emissive="#7c3cff"
                        emissiveIntensity={0.25}
                    />
                </mesh>

                <Text
                    position={[0, 0, 0.08]}
                    fontSize={0.34}
                    color="#ffffff"
                    anchorX="center"
                    anchorY="middle"
                >
                    {layoutStore?.shop_name ||
    store.storeName ||
    store.storeCode ||
    "STORE"}
                </Text>
            </group>

            {/* SPECIALIZATION */}
            <Text
                position={[0, height - 1.3, -depth / 2 + 0.15]}
                fontSize={0.18}
                color="#b6a4ff"
                anchorX="center"
                anchorY="middle"
            >
                {layoutStore?.shop_specializes ||
    store.shopSpecializes ||
    "Gaming Store"}
            </Text>

            

{/* العناصر المحفوظة في تصميم البائع */}
{layoutItems.map((item) => (
    <SavedLayoutItem
        key={item.id}
        item={item}
        products={[]}
        onProductSelect={handleProductSelect}
    />
))}

{/* المنتجات في أماكنها المحفوظة */}
{productPlacements.map((placement) => {
    const position = [
        Number(placement.position_x) || 0,
        Number(placement.position_y) || 0.5,
        Number(placement.position_z) || 0,
    ];

    const fullProduct = products.find(
    (item) =>
        Number(item.product_id) === Number(placement.product_id)
);

const product = {
    ...(fullProduct || {}),
    ...placement,
    images:
    fullProduct?.images?.length > 0
        ? fullProduct.images
        : placement.images || [],

image:
    fullProduct?.image ||
    fullProduct?.image_url ||
    fullProduct?.image_path ||
    fullProduct?.product_image ||
    placement.image ||
    placement.image_url ||
    placement.image_path,
    id: placement.product_id,
    product_id: placement.product_id,
};

const pricedProduct = getProductPricing(product);

    return (
        <group
            key={placement.id}
            position={position}
            rotation={[0, Number(placement.rotation_y) || 0, 0]}
        >
            <ProductDisplay
                position={[0, 0, 0]}
                scale={0.8}
                color="#7c3cff"
                imageUrl={getProductImage(product)}
                modelUrl={getProductModel(product)}
                name={getProductName(product)}
                price={pricedProduct.final_price}
product={pricedProduct}
                onSelect={handleProductSelect}
            />
        </group>
    );
})}

                        {/* LIGHTS */}
            <hemisphereLight args={["#ffffff", "#3a3f55", 0.9]} />
            <ambientLight intensity={0.6} />

            {(() => {
                const count = Math.min(4, Math.max(2, Math.round(depth / 4)));

                return Array.from({ length: count }).map((_, i) => {
                    const z = -depth / 2 + (depth / (count + 1)) * (i + 1);

                    return (
                        <pointLight
                            key={i}
                            position={[0, height - 0.5, z]}
                            intensity={12}
                            distance={Math.max(width, 8) * 1.6}
                            decay={1.6}
                            color="#ffffff"
                        />
                    );
                });
            })()}

            <pointLight
                position={[-width / 3, height - 0.8, 1]}
                intensity={4}
                distance={10}
                color="#7c3cff"
            />
            <pointLight
                position={[width / 3, height - 0.8, 1]}
                intensity={4}
                distance={10}
                color="#10b981"
            />

            {/* Product loading/error status */}
            <Html fullscreen>
                <div
                    style={{
                        position: "absolute",
                        top: "20px",
                        left: "20px",
                        zIndex: 500,
                        maxWidth: "320px",
                        padding: "10px 14px",
                        borderRadius: "10px",
                        background: "rgba(15,23,42,0.9)",
                        color: "#fff",
                        fontSize: "13px",
                        pointerEvents: "none",
                    }}
                >
                    {layoutLoading
    ? "جاري تحميل تصميم المحل..."
    : layoutError
      ? layoutError
      : productsLoading
        ? "جاري تحميل المنتجات..."
        : productsError || `عدد المنتجات المحمّلة: ${products.length}`}
                </div>

                  {/* Exit button */}
                <div
                    style={{
                        position: "absolute",
                        top: "20px",
                        right: "20px",
                        zIndex: 500,
                        pointerEvents: "auto",
                    }}
                >
                    <button
                        onClick={onExit}
                        style={{
                            padding: "12px 22px",
                            borderRadius: "10px",
                            border: "1px solid rgba(255,255,255,0.2)",
                            background: "rgba(15,23,42,0.9)",
                            color: "#fff",
                            cursor: "pointer",
                            fontWeight: "bold",
                        }}
                    >
                        ← خروج من المحل
                    </button>
                </div>
            </Html>
        </group>
    );
}
