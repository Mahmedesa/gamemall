import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Canvas } from "@react-three/fiber";
import api from "../../Api/axios";
import {
    OrbitControls,
    TransformControls,
} from "@react-three/drei";

import {
    getStoreLayout,
    createStoreLayoutItem,
    updateStoreLayoutItem,
    deleteStoreLayoutItem,
    getVendorProducts,
    getStoreProductPlacements,
    saveStoreProductPlacement,
    deleteStoreProductPlacement,
    getStoreReviews,
} from "../../Api/storeLayoutApi";
import ProductDisplay from "../../Componant/Mall/ProductDisplay";
import { SERVER_ROOT } from "../../Api/serverBase";



const ITEM_TYPES = [
    {
        type: "shelf",
        label: "Shelf",
    },
    {
        type: "counter",
        label: "Counter",
    },
    {
        type: "display",
        label: "Display",
    },
    {
        type: "table",
        label: "Table",
    },
    {
        type: "wall_display",
        label: "Wall Display",
    },
];


/* =========================================================
   Helpers
========================================================= */

function number(value, fallback = 0) {
    const result = Number(value);

    return Number.isFinite(result)
        ? result
        : fallback;
}

function clampItemPosition({
    x,
    z,
    width,
    depth,
    rotationY,
    storeWidth,
    storeDepth,
    wallThickness = 0.25,
}) {
    const halfWidth = width / 2;
    const halfDepth = depth / 2;

    // حساب الـ bounding box بعد الدوران
    const cos = Math.abs(Math.cos(rotationY));
    const sin = Math.abs(Math.sin(rotationY));

    const rotatedHalfWidth =
        cos * halfWidth +
        sin * halfDepth;

    const rotatedHalfDepth =
        sin * halfWidth +
        cos * halfDepth;

    const limitX =
        storeWidth / 2 -
        wallThickness -
        rotatedHalfWidth;

    const limitZ =
        storeDepth / 2 -
        wallThickness -
        rotatedHalfDepth;

    return {
        x: Math.max(
            -limitX,
            Math.min(limitX, x)
        ),

        z: Math.max(
            -limitZ,
            Math.min(limitZ, z)
        ),
    };
}

const SERVER_BASE_URL = SERVER_ROOT;

const getProductImageUrl = (product) => {
    const image =
        product?.image_url ||
        product?.image_path ||
        product?.product_image ||
        product?.image;

    if (!image) return null;
    if (/^https?:\/\//i.test(image)) return image;

    const path = image
        .replace(/^\/+/, "")
        .replace(/^server\//i, "");

    return `${SERVER_BASE_URL}/${path}`;
};

const getProductModelUrl = (product) => {
    const model = product?.model_url;

    if (!model) return null;
    if (/^https?:\/\//i.test(model)) return model;

    return `${SERVER_BASE_URL}/${model.replace(/^\/+/, "").replace(/^server\//i, "")}`;
};

/* =========================================================
   Store item 3D object
========================================================= */

function StoreLayoutObject({
    item,
    selected,
    mode,
    onSelect,
    onTransformEnd,
    storeWidth,
    storeDepth,
}) {
    const groupRef = useRef(null);
    
    const [groupObject, setGroupObject] = useState(null);

    const width = Math.max(number(item.width, 2), 0.2);
    const height = Math.max(number(item.height, 2), 0.2);
    const depth = Math.max(number(item.depth, 1), 0.2);

    const position = [
        Number(item.position_x),
        Number(item.position_y) + height / 2,
        Number(item.position_z),
    ];

    const rotation = [
        Number(item.rotation_x),
        Number(item.rotation_y),
        Number(item.rotation_z),
    ];

    const color = selected ? "#a855f7" : "#5b21b6";


    const keepInsideStore = () => {
    if (!groupRef.current) return;

    const object = groupRef.current;

    const halfWidth = width / 2;
    const halfDepth = depth / 2;

    const rotationY = object.rotation.y;

    const cos = Math.abs(Math.cos(rotationY));
    const sin = Math.abs(Math.sin(rotationY));

    const rotatedHalfWidth =
        cos * halfWidth +
        sin * halfDepth;

    const rotatedHalfDepth =
        sin * halfWidth +
        cos * halfDepth;

    const wallThickness = 0.25;

const maxX =
    storeWidth / 2 -
    wallThickness -
    rotatedHalfWidth;

const maxZ =
    storeDepth / 2 -
    wallThickness -
    rotatedHalfDepth;

    object.position.x = Math.max(
        -maxX,
        Math.min(maxX, object.position.x)
    );

    object.position.z = Math.max(
        -maxZ,
        Math.min(maxZ, object.position.z)
    );
};

    const handleTransformEnd = () => {
        if (!groupRef.current) return;

        const object = groupRef.current;

        onTransformEnd(item, {
            position_x: object.position.x,
            position_y: object.position.y - height / 2,
            position_z: object.position.z,
            rotation_x: object.rotation.x,
            rotation_y: object.rotation.y,
            rotation_z: object.rotation.z,
        });
    };

    return (
        <>
            <group
    ref={(node) => {
        groupRef.current = node;
        if (node) setGroupObject(node);
    }}
                position={position}
                rotation={rotation}
                onClick={(event) => {
                    event.stopPropagation();
                    onSelect(item.id);
                }}
            >
                {/* Main body */}
                <mesh castShadow receiveShadow>
                    <boxGeometry args={[width, height, depth]} />
                    <meshStandardMaterial
                        color={color}
                        metalness={0.25}
                        roughness={0.55}
                    />
                </mesh>

                {/* باقي الأجزاء (Shelves, Counter, Display, Table...) بنفس كودك */}
                {/* ... */}

                {/* Selection outline */}
                {selected && (
                    <mesh>
                        <boxGeometry args={[width + 0.12, height + 0.12, depth + 0.12]} />
                        <meshBasicMaterial color="#c084fc" wireframe />
                    </mesh>
                )}
            </group>

            {/* نضع TransformControls منفصلاً ونربطه بـ groupRef */}
            {selected && groupObject && (
    <TransformControls
        object={groupObject}
        mode={mode}
        translationSnap={0.5}
        rotationSnap={Math.PI / 12}
        onChange={keepInsideStore}
        onMouseUp={handleTransformEnd}
    />
)}
        </>
    );
}



function ProductPlacementObject({
    placement,
    selected,
    mode,
    onSelect,
    onTransformEnd,
    storeWidth,
    storeDepth,
}) {
    const groupRef = useRef(null);
    const [groupObject, setGroupObject] = useState(null);

    const product = placement;
const productName =
    product?.product_name_en ||
    product?.product_name_ar ||
    "Product";

    const position = [
        number(placement.position_x),
        number(placement.position_y, 0.5),
        number(placement.position_z),
    ];

    const rotation = [
        0,
        number(placement.rotation_y),
        0,
    ];

    const handleTransformEnd = () => {
        const object = groupRef.current;
        if (!object) return;

        const bounds = clampItemPosition({
            x: object.position.x,
            z: object.position.z,
            width: 0.7,
            depth: 0.7,
            rotationY: object.rotation.y,
            storeWidth,
            storeDepth,
        });

        object.position.x = bounds.x;
        object.position.z = bounds.z;

        onTransformEnd(placement, {
            position_x: bounds.x,
            position_y: Math.max(0.15, object.position.y),
            position_z: bounds.z,
            rotation_y: object.rotation.y,
        });
    };

    return (
        <>
            <group
                ref={(node) => {
                    groupRef.current = node;
                    if (node) setGroupObject(node);
                }}
                position={position}
                rotation={rotation}
                onClick={(event) => {
                    event.stopPropagation();
                    onSelect(placement.id);
                }}
            >
                <ProductDisplay
    position={[0, 0, 0]}
    scale={0.8}
    color={selected ? "#d946ef" : "#7c3cff"}
    imageUrl={getProductImageUrl(product)}
    modelUrl={getProductModelUrl(product)}
    name={productName}
    price={product?.selling_price}
    product={product}
    onSelect={() => onSelect(placement.id)}
/>

                {selected && (
                    <mesh>
                        <boxGeometry args={[0.82, 0.82, 0.82]} />
                        <meshBasicMaterial
                            color="#e879f9"
                            wireframe
                        />
                    </mesh>
                )}
            </group>

            {selected && groupObject && (
                <TransformControls
                    object={groupObject}
                    mode={mode}
                    translationSnap={0.5}
                    rotationSnap={Math.PI / 12}
                    onMouseUp={handleTransformEnd}
                />
            )}
        </>
    );
}


/* =========================================================
   Store room
========================================================= */

function StoreRoom({
    width = 12,
    depth = 18,
    height = 5,
}) {
    const wallThickness = 0.25;

    return (
        <group>
            {/* Floor */}
            <mesh
                rotation={[
                    -Math.PI / 2,
                    0,
                    0,
                ]}
                receiveShadow
            >
                <planeGeometry
                    args={[
                        width,
                        depth,
                    ]}
                />

                <meshStandardMaterial
                    color="#20202c"
                    roughness={0.75}
                />
            </mesh>


            {/* Back wall */}
            <mesh
                position={[
                    0,
                    height / 2,
                    -depth / 2,
                ]}
            >
                <boxGeometry
                    args={[
                        width,
                        height,
                        wallThickness,
                    ]}
                />

                <meshStandardMaterial
                    color="#171722"
                />
            </mesh>


            {/* Left wall */}
            <mesh
                position={[
                    -width / 2,
                    height / 2,
                    0,
                ]}
            >
                <boxGeometry
                    args={[
                        wallThickness,
                        height,
                        depth,
                    ]}
                />

                <meshStandardMaterial
                    color="#171722"
                />
            </mesh>


            {/* Right wall */}
            <mesh
                position={[
                    width / 2,
                    height / 2,
                    0,
                ]}
            >
                <boxGeometry
                    args={[
                        wallThickness,
                        height,
                        depth,
                    ]}
                />

                <meshStandardMaterial
                    color="#171722"
                />
            </mesh>


            {/* Ceiling frame */}
            <mesh
                position={[
                    0,
                    height,
                    0,
                ]}
            >
                <boxGeometry
                    args={[
                        width,
                        0.12,
                        depth,
                    ]}
                />

                <meshStandardMaterial
                    color="#11111b"
                    transparent
                    opacity={0.35}
                />
            </mesh>


            {/* Entrance opening visual */}
            <mesh
                position={[
                    0,
                    0.05,
                    depth / 2 - 0.15,
                ]}
            >
                <boxGeometry
                    args={[
                        Math.min(width * 0.45, 5),
                        0.1,
                        0.3,
                    ]}
                />

                <meshStandardMaterial
                    color="#7c3cff"
                    emissive="#3b0764"
                />
            </mesh>
        </group>
    );
}


/* =========================================================
   3D Editor Scene
========================================================= */

function StoreEditorScene({
    items,
    selectedItemId,
    setSelectedItemId,
    productPlacements,
    selectedPlacementId,
    setSelectedPlacementId,
    mode,
    handleTransformEnd,
    handleProductTransformEnd,
    storeWidth,
    storeDepth,
    storeHeight,
}) {

     console.log(
    "Layout item IDs:",
    items.map((item) => item.id)
  );

  console.log(
    "Duplicate IDs:",
    items
      .map((item) => item.id)
      .filter((id, index, ids) => ids.indexOf(id) !== index)
  );

    return (
        <>
            <ambientLight intensity={1.2} />

            <directionalLight
                position={[
                    8,
                    12,
                    8,
                ]}
                intensity={2}
                castShadow
            />

            <pointLight
                position={[
                    -5,
                    5,
                    5,
                ]}
                intensity={20}
                distance={30}
            />


            <StoreRoom
                width={storeWidth}
                depth={storeDepth}
                height={storeHeight}
            />


            {items.map((item, index) => {
    console.log("Store item:", {
        index,
        id: item.id,
        idType: typeof item.id,
        reactKey: String(item.id),
    });

    return (
        <StoreLayoutObject
            key={String(item.id)}
            item={item}
            selected={Number(selectedItemId) === Number(item.id)}
            mode={mode}
            onSelect={(id) => {
    setSelectedItemId(id);
    setSelectedPlacementId(null);
}}
            onTransformEnd={handleTransformEnd}
            storeWidth={storeWidth}
            storeDepth={storeDepth}
        />
    );
})}

{productPlacements.map((placement) => (
    <ProductPlacementObject
        key={`product-${placement.id}`}
        placement={placement}
        selected={
            Number(selectedPlacementId) === Number(placement.id)
        }
        mode={mode}
        onSelect={(id) => {
            setSelectedPlacementId(id);
            setSelectedItemId(null);
        }}
        onTransformEnd={handleProductTransformEnd}
        storeWidth={storeWidth}
        storeDepth={storeDepth}
    />
))}


            {/* Grid */}
            <gridHelper
                args={[
                    Math.max(
                        storeWidth,
                        storeDepth
                    ),
                    20,
                    "#52525b",
                    "#27272a",
                ]}
                position={[
                    0,
                    0.01,
                    0,
                ]}
            />


            <OrbitControls
                makeDefault
                enableDamping
                dampingFactor={0.08}
                minDistance={5}
                maxDistance={30}
                maxPolarAngle={
                    Math.PI / 2.05
                }
            />
        </>
    );
}


/* =========================================================
   Main Component
========================================================= */

export default function VendorStoreEditor() {
    const { storeId } = useParams();

    const [items, setItems] = useState([]);

    const [selectedItemId, setSelectedItemId] = useState(null);

    
const [products, setProducts] = useState([]);
const [productPlacements, setProductPlacements] = useState([]);

const [selectedPlacementId, setSelectedPlacementId] = useState(null);
const [selectedProductId, setSelectedProductId] = useState("");

    const [storeInfo, setStoreInfo] = useState(null);

    const storeWidth = Math.max(
    number(storeInfo?.width, 14),
    1
);

const storeDepth = Math.max(
    number(storeInfo?.depth, 20),
    1
);

const storeHeight = Math.max(
    number(storeInfo?.height, 5.5),
    1
);

const selectedItem = useMemo(() => {
    if (selectedItemId === null) return null;

    return (
        items.find(
            (item) =>
                Number(item.id) === Number(selectedItemId)
        ) || null
    );
}, [items, selectedItemId]);

    const [loading, setLoading] =
        useState(true);

    const [saving, setSaving] =
        useState(false);

    const [error, setError] =
        useState("");

    const [mode, setMode] =
        useState("translate");

        const [storeReviews, setStoreReviews] = useState([]);
const [storeRating, setStoreRating] = useState({
    average_rating: 0,
    reviews_count: 0,
    rating_breakdown: {
        1: 0,
        2: 0,
        3: 0,
        4: 0,
        5: 0,
    },
});
const [reviewsLoading, setReviewsLoading] = useState(false);
const [reviewsError, setReviewsError] = useState("");

// Store Music
const [musicTracks, setMusicTracks] = useState([]);
const [musicLoading, setMusicLoading] = useState(false);
const [musicSaving, setMusicSaving] = useState(false);
const [musicError, setMusicError] = useState("");
const [musicSuccess, setMusicSuccess] = useState("");

const [musicTitle, setMusicTitle] = useState("");
const [musicOrder, setMusicOrder] = useState(1);
const [musicFile, setMusicFile] = useState(null);


    /* =====================================================
       Load Layout
    ===================================================== */

    const loadLayout = async () => {
        if (!storeId) return;

        try {
            setLoading(true);
            setError("");
            

            const response =
                await getStoreLayout(storeId);

                console.log(
  "STORE INFO:",
  response?.data?.store || response?.store
);

console.table(
  (response?.data?.items || response?.items || []).map((item) => ({
    id: item.id,
    item_type: item.item_type,
    position_x: item.position_x,
    position_y: item.position_y,
    position_z: item.position_z,
    rotation_x: item.rotation_x,
    rotation_y: item.rotation_y,
    rotation_z: item.rotation_z,
    width: item.width,
    height: item.height,
    depth: item.depth,
  }))
);

                const store =
    response?.data?.store ||
    response?.store ||
    null;

setStoreInfo(store);

            const layoutItems =
                response?.data?.items ||
                response?.items ||
                [];

            setItems(layoutItems);

            
const [productsResponse, placementsResponse] = await Promise.all([
    getVendorProducts(storeId),
    getStoreProductPlacements(storeId),
]);

setProducts(
    productsResponse?.data?.data ||
    productsResponse?.data ||
    []
);

setProductPlacements(
    placementsResponse?.data?.data ||
    placementsResponse?.data ||
    []
);

setSelectedPlacementId(null);


            setSelectedItemId(null);
        } catch (err) {
            console.error(
                "Failed to load store layout:",
                err
            );

            setError(
                err?.response?.data?.message ||
                    "Failed to load store layout"
            );
        } finally {
            setLoading(false);
        }
    };


    useEffect(() => {
        loadLayout();
    }, [storeId]);


    const loadStoreReviews = async () => {
    if (!storeId) return;

    try {
        setReviewsLoading(true);
        setReviewsError("");

        const response = await getStoreReviews(storeId);

        const result =
            response?.data?.summary ||
            response?.summary ||
            response?.data ||
            response;

        const reviews =
            result?.reviews ||
            response?.data?.reviews ||
            response?.reviews ||
            [];

        setStoreReviews(Array.isArray(reviews) ? reviews : []);

        setStoreRating({
            average_rating: Number(result?.average_rating || 0),
            reviews_count: Number(result?.reviews_count || reviews.length || 0),
            rating_breakdown: {
                1: Number(result?.rating_breakdown?.[1] || 0),
                2: Number(result?.rating_breakdown?.[2] || 0),
                3: Number(result?.rating_breakdown?.[3] || 0),
                4: Number(result?.rating_breakdown?.[4] || 0),
                5: Number(result?.rating_breakdown?.[5] || 0),
            },
        });
    } catch (err) {
        console.error("Failed to load store reviews:", err);

        setReviewsError(
            err?.response?.data?.message ||
            "Failed to load store reviews"
        );
    } finally {
        setReviewsLoading(false);
    }
};

    /* =====================================================
       Add Item
    ===================================================== */

    const handleAddItem = async (
        itemType
    ) => {
        if (!storeId || saving) return;

        try {
            setSaving(true);
            setError("");

            const newItem = {
                item_type: itemType,

                position_x: 0,
                position_y: 0,
                position_z: 0,

                rotation_x: 0,
                rotation_y: 0,
                rotation_z: 0,

                width:
                    itemType === "counter"
                        ? 3
                        : itemType === "table"
                        ? 3
                        : 2,

                height:
                    itemType === "shelf"
                        ? 2.5
                        : itemType === "wall_display"
                        ? 2.5
                        : 2,

                depth:
                    itemType === "counter"
                        ? 1
                        : itemType === "table"
                        ? 2
                        : 1,
            };


            const response =
                await createStoreLayoutItem(
                    storeId,
                    newItem
                );


            
const createdItem = response?.data || response?.item || response;

if (createdItem?.id == null) {
  throw new Error("لم يرجع السيرفر ID صالحًا للعنصر الجديد");
}
            setItems((prev) => [
                ...prev,
                createdItem,
            ]);

            setSelectedItemId(createdItem.id);
        } catch (err) {
            console.error(
                "Failed to create layout item:",
                err
            );

            setError(
                err?.response?.data?.message ||
                    "Failed to create layout item"
            );
        } finally {
            setSaving(false);
        }
    };


    /* =====================================================
       Delete Item
    ===================================================== */

    const handleDeleteItem = async () => {
        if (!selectedItem || saving)
            return;

        const confirmed =
            window.confirm(
                "هل أنت متأكد من حذف هذا العنصر؟"
            );

        if (!confirmed) return;


        try {
            setSaving(true);
            setError("");

            await deleteStoreLayoutItem(
                storeId,
                selectedItem.id
            );


            setItems((prev) =>
                prev.filter(
                    (item) =>
                        Number(item.id) !==
                        Number(
                            selectedItem.id
                        )
                )
            );


            setSelectedItemId(null);
        } catch (err) {
            console.error(
                "Failed to delete layout item:",
                err
            );

            setError(
                err?.response?.data?.message ||
                    "Failed to delete layout item"
            );
        } finally {
            setSaving(false);
        }
    };


    /* =====================================================
       Transform
    ===================================================== */

    const handleTransformEnd = async (
    originalItem,
    transform
) => {
    const width = Math.max(
        number(originalItem.width, 2),
        0.2
    );

    const height = Math.max(
        number(originalItem.height, 2),
        0.2
    );

    const depth = Math.max(
        number(originalItem.depth, 1),
        0.2
    );

    const rotationY = Number(
        transform.rotation_y
    ) || 0;


    // منع العنصر من الخروج خارج المحل
    const clampedPosition =
        clampItemPosition({
            x: Number(transform.position_x) || 0,
            z: Number(transform.position_z) || 0,
            width,
            depth,
            rotationY,
            storeWidth,
            storeDepth,
        });

    const updatedItem = {
        position_x: clampedPosition.x,

        position_y:
            Number(transform.position_y) || 0,

        position_z: clampedPosition.z,

        rotation_x:
            Number(transform.rotation_x) || 0,

        rotation_y: rotationY,

        rotation_z:
            Number(transform.rotation_z) || 0,
    };

    // تحديث الشاشة فوراً
    setItems((prev) =>
        prev.map((item) =>
            Number(item.id) ===
            Number(originalItem.id)
                ? {
                      ...item,
                      ...updatedItem,
                  }
                : item
        )
    );

    try {
        setSaving(true);
        setError("");

        await updateStoreLayoutItem(
            storeId,
            originalItem.id,
            updatedItem
        );
    } catch (error) {
        console.error(
            "Failed to save layout item:",
            error
        );

        setError(
            error?.response?.data?.message ||
            "Failed to save layout item"
        );
    } finally {
        setSaving(false);
    }
};



const handleProductTransformEnd = async (placement, transform) => {
    const updatedPlacement = {
        position_x: transform.position_x,
        position_y: transform.position_y,
        position_z: transform.position_z,
        rotation_y: transform.rotation_y,
        layout_item_id: placement.layout_item_id ?? null,
        display_type: placement.display_type || "default",
        shelf_level: Number(placement.shelf_level) || 0,
        display_order: Number(placement.display_order) || 0,
    };

    setProductPlacements((prev) =>
        prev.map((item) =>
            Number(item.id) === Number(placement.id)
                ? { ...item, ...updatedPlacement }
                : item
        )
    );

    try {
        setSaving(true);
        setError("");

        await saveStoreProductPlacement(storeId, {
            product_id: placement.product_id,
            ...updatedPlacement,
        });
    } catch (err) {
        console.error("Failed to save product placement:", err);
        setError(
            err?.response?.data?.message ||
            "Failed to save product position"
        );
    } finally {
        setSaving(false);
    }
};


const handleAddProductPlacement = async () => {
    if (!storeId || !selectedProductId || saving) return;

    const productId = Number(selectedProductId);

    // منع إضافة نفس المنتج مرتين
    const alreadyPlaced = productPlacements.some(
        (placement) =>
            Number(placement.product_id) === productId
    );

    if (alreadyPlaced) {
        setError("المنتج ده موجود بالفعل داخل المحل.");
        return;
    }

    try {
        setSaving(true);
        setError("");

        await saveStoreProductPlacement(storeId, {
            product_id: productId,
            layout_item_id: null,
            position_x: 0,
            position_y: 0.5,
            position_z: 0,
            rotation_y: 0,
            display_type: "default",
            shelf_level: 0,
            display_order: 0,
        });

        // إعادة تحميل التوزيعات المحفوظة من السيرفر
        const response = await getStoreProductPlacements(storeId);

        const placements = Array.isArray(response?.data)
            ? response.data
            : Array.isArray(response)
                ? response
                : [];

        setProductPlacements(placements);
        setSelectedProductId("");
        setSelectedItemId(null);
        setError("");
    } catch (err) {
        console.error("Failed to place product:", err);

        setError(
            err?.response?.data?.message ||
            err?.message ||
            "Failed to place product"
        );
    } finally {
        setSaving(false);
    }
};


    /* =====================================================
       Selected Item
    ===================================================== */

    const selectedInfo = useMemo(() => {
        if (!selectedItem) return null;

        return {
            x: number(
                selectedItem.position_x
            ),

            y: number(
                selectedItem.position_y
            ),

            z: number(
                selectedItem.position_z
            ),

            rx: number(
                selectedItem.rotation_x
            ),

            ry: number(
                selectedItem.rotation_y
            ),

            rz: number(
                selectedItem.rotation_z
            ),

            width: number(
                selectedItem.width,
                1
            ),

            height: number(
                selectedItem.height,
                1
            ),

            depth: number(
                selectedItem.depth,
                1
            ),
        };
    }, [selectedItem]);

    useEffect(() => {
    loadStoreReviews();
}, [storeId]);

useEffect(() => {
    loadMusicTracks();
}, [storeId]);
/* =====================================================
   Store Music Management
===================================================== */

const loadMusicTracks = async () => {
    if (!storeId) return;

    try {
        setMusicLoading(true);
        setMusicError("");

        const response = await api.get("/api/vendor/audio", {
            params: {
                store_id: storeId,
            },
        });

        const result =
            response?.data?.data?.tracks ||
            response?.data?.data ||
            response?.data?.tracks ||
            [];

        const tracks = Array.isArray(result) ? result : [];

        setMusicTracks(tracks);
        setMusicOrder(tracks.length + 1);

    } catch (err) {
        console.error("Failed to load store music:", err);

        setMusicError(
            err?.response?.data?.message ||
            "Failed to load store music"
        );
    } finally {
        setMusicLoading(false);
    }
};

const handleUploadMusic = async (e) => {
    e.preventDefault();

    if (!musicFile || musicSaving) {
        setMusicError("اختار ملف MP3 الأول.");
        return;
    }

    const extension = musicFile.name
        .split(".")
        .pop()
        .toLowerCase();

    if (extension !== "mp3") {
        setMusicError("المسموح به ملفات MP3 فقط.");
        return;
    }

    if (musicFile.size > 20 * 1024 * 1024) {
        setMusicError("حجم الملف يجب ألا يتجاوز 20MB.");
        return;
    }

    try {
        setMusicSaving(true);
        setMusicError("");
        setMusicSuccess("");

        const formData = new FormData();

formData.append("store_id", String(storeId));
formData.append("title", musicTitle.trim());
formData.append("sort_order", String(musicOrder));
formData.append("audio", musicFile);

console.log("Upload URL:", "/api/vendor/audio/upload");
console.log("Selected file:", musicFile);

for (const [key, value] of formData.entries()) {
    console.log(
        `FormData ${key}:`,
        value instanceof File
            ? {
                name: value.name,
                size: value.size,
                type: value.type,
            }
            : value
    );
}

const response = await api.post(
    "/api/vendor/audio/upload",
    formData,
    {
        headers: {
            "Content-Type": false,
        },
    }
);

console.log("Upload response:", response.data);

for (const [key, value] of formData.entries()) {
    console.log(
        key,
        value instanceof File
            ? {
                name: value.name,
                size: value.size,
                type: value.type
            }
            : value
    );
}

        setMusicTitle("");
        setMusicFile(null);
        setMusicSuccess("تم رفع الأغنية بنجاح.");

        const fileInput = document.getElementById("storeMusicFile");

        if (fileInput) {
            fileInput.value = "";
        }

        await loadMusicTracks();

    } catch (err) {
        console.error("Music upload failed:", err);

        setMusicError(
            err?.response?.data?.message ||
            "حدث خطأ أثناء رفع الأغنية."
        );
    } finally {
        setMusicSaving(false);
    }
};

const handleUpdateMusic = async (track) => {
    try {
        setMusicSaving(true);
        setMusicError("");
        setMusicSuccess("");

        await api.post("/api/audio/update", {
            track_id: track.track_id,
            title: track.title,
            sort_order: Number(track.sort_order),
            is_active: Number(track.is_active) === 1 ? 1 : 0,
        });

        setMusicSuccess("تم تحديث الأغنية.");
        await loadMusicTracks();

    } catch (err) {
        console.error("Music update failed:", err);

        setMusicError(
            err?.response?.data?.message ||
            "فشل تحديث الأغنية."
        );
    } finally {
        setMusicSaving(false);
    }
};

const handleDeleteMusic = async (trackId) => {
    const confirmed = window.confirm(
        "هل أنت متأكد من حذف الأغنية؟"
    );

    if (!confirmed) return;

    try {
        setMusicSaving(true);
        setMusicError("");
        setMusicSuccess("");

        await api.post("/api/audio/delete", {
            track_id: trackId,
        });

        setMusicSuccess("تم حذف الأغنية.");
        await loadMusicTracks();

    } catch (err) {
        console.error("Music delete failed:", err);

        setMusicError(
            err?.response?.data?.message ||
            "فشل حذف الأغنية."
        );
    } finally {
        setMusicSaving(false);
    }
};


    /* =====================================================
       Render
    ===================================================== */

    return (
        <div
            style={{
                minHeight: "100vh",
                background: "#080812",
                color: "#fff",
                padding: "30px",
                fontFamily:
                    "Arial, sans-serif",
            }}
        >
            {/* Header */}
<div
    style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "20px",
        marginBottom: "25px",
    }}
>
    {/* Page Title */}
    <div>
        <h1
            style={{
                margin: 0,
                fontSize: "28px",
                color: "#fff",
            }}
        >
            Store Editor
        </h1>

        <p
            style={{
                marginTop: "8px",
                marginBottom: 0,
                color: "#9ca3af",
            }}
        >
            Store ID: {storeId}
        </p>
    </div>

    {/* Navigation Links + Refresh */}
    <div
        style={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "10px",
        }}
    >
        <Link
            to={`/vendor/store/${storeId}/products`}
            style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "10px 18px",
                border: "1px solid #7c3cff",
                borderRadius: "8px",
                background: "#211438",
                color: "#c4b5fd",
                textDecoration: "none",
                fontWeight: "600",
                fontSize: "14px",
                transition: "0.2s",
            }}
        >
            إدارة المنتجات
        </Link>

        <Link
    to={`/vendor/store/${storeId}/orders`}
    style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "10px 18px",
        border: "1px solid #a855f7",
        borderRadius: "8px",
        background: "rgba(124,60,255,.15)",
        color: "#d8b4fe",
        textDecoration: "none",
        fontWeight: "600",
        fontSize: "14px",
        transition: "0.2s",
    }}
>
    إدارة الطلبات
</Link>

        <Link
            to="/vendor"
            style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "10px 18px",
                border: "1px solid #34344a",
                borderRadius: "8px",
                background: "#181827",
                color: "#e5e7eb",
                textDecoration: "none",
                fontWeight: "600",
                fontSize: "14px",
                transition: "0.2s",
            }}
        >
            لوحة تحكم البائع
        </Link>

        <button
            onClick={loadLayout}
            disabled={loading || saving}
            style={{
                padding: "10px 18px",
                border: "none",
                borderRadius: "8px",
                background: "#7c3cff",
                color: "#fff",
                cursor:
                    loading || saving
                        ? "not-allowed"
                        : "pointer",
                opacity:
                    loading || saving
                        ? 0.6
                        : 1,
                fontWeight: "600",
            }}
        >
            {loading ? "Loading..." : "Refresh"}
        </button>
    </div>
</div>

{/* =====================================================
    Store Reviews
===================================================== */}

<div
    style={{
        background: "#11111d",
        border: "1px solid #27273a",
        borderRadius: "12px",
        padding: "22px",
        marginBottom: "25px",
    }}
>
    {/* Reviews Header */}
    <div
        style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
            marginBottom: "20px",
        }}
    >
        <div>
            <h2 style={{ margin: 0, fontSize: "21px" }}>
                Store Reviews
            </h2>

            <p
                style={{
                    color: "#9ca3af",
                    margin: "6px 0 0",
                    fontSize: "13px",
                }}
            >
                Customer feedback and store rating
            </p>
        </div>

        <button
            onClick={loadStoreReviews}
            disabled={reviewsLoading}
            style={{
                padding: "9px 16px",
                border: "1px solid #7c3cff",
                borderRadius: "8px",
                background: "#211438",
                color: "#d8b4fe",
                cursor: reviewsLoading ? "not-allowed" : "pointer",
            }}
        >
            {reviewsLoading ? "Loading..." : "Refresh Reviews"}
        </button>
    </div>

    {reviewsError && (
        <div
            style={{
                background: "#3b1111",
                border: "1px solid #ef4444",
                color: "#fca5a5",
                padding: "12px",
                borderRadius: "8px",
                marginBottom: "15px",
            }}
        >
            {reviewsError}
        </div>
    )}

    {reviewsLoading && storeReviews.length === 0 ? (
        <p style={{ color: "#9ca3af" }}>
            Loading store reviews...
        </p>
    ) : (
        <>
            {/* Rating Summary */}
            <div
                className="xcity-reviews-grid"
                style={{
                    display: "grid",
                    gridTemplateColumns: "220px 1fr",
                    gap: "25px",
                    marginBottom: "25px",
                }}
            >
                {/* Average */}
                <div
                    style={{
                        background: "#1a1929",
                        borderRadius: "10px",
                        padding: "20px",
                        textAlign: "center",
                    }}
                >
                    <div
                        style={{
                            fontSize: "42px",
                            fontWeight: "bold",
                            color: "#fbbf24",
                        }}
                    >
                        {storeRating.average_rating.toFixed(2)}
                    </div>

                    <div
                        style={{
                            color: "#fbbf24",
                            fontSize: "23px",
                            letterSpacing: "3px",
                        }}
                    >
                        {"★".repeat(
                            Math.round(storeRating.average_rating)
                        )}
                        {"☆".repeat(
                            5 - Math.round(storeRating.average_rating)
                        )}
                    </div>

                    <p
                        style={{
                            color: "#9ca3af",
                            margin: "8px 0 0",
                            fontSize: "13px",
                        }}
                    >
                        {storeRating.reviews_count} customer reviews
                    </p>
                </div>

                {/* Rating Breakdown */}
                <div>
                    {[5, 4, 3, 2, 1].map((rating) => {
                        const count =
                            storeRating.rating_breakdown[rating] || 0;

                        const percentage =
                            storeRating.reviews_count > 0
                                ? (count / storeRating.reviews_count) * 100
                                : 0;

                        return (
                            <div
                                key={rating}
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "12px",
                                    marginBottom: "10px",
                                }}
                            >
                                <span
                                    style={{
                                        width: "45px",
                                        color: "#fbbf24",
                                        fontSize: "13px",
                                    }}
                                >
                                    {rating} ★
                                </span>

                                <div
                                    style={{
                                        flex: 1,
                                        height: "9px",
                                        background: "#29283a",
                                        borderRadius: "10px",
                                        overflow: "hidden",
                                    }}
                                >
                                    <div
                                        style={{
                                            width: `${percentage}%`,
                                            height: "100%",
                                            background: "#fbbf24",
                                            borderRadius: "10px",
                                        }}
                                    />
                                </div>

                                <span
                                    style={{
                                        width: "25px",
                                        color: "#9ca3af",
                                        fontSize: "12px",
                                    }}
                                >
                                    {count}
                                </span>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Reviews List */}
            <div
                style={{
                    borderTop: "1px solid #27273a",
                    paddingTop: "20px",
                }}
            >
                <h3 style={{ marginTop: 0, marginBottom: "15px" }}>
                    Customer Feedback
                </h3>

                {storeReviews.length === 0 ? (
                    <div
                        style={{
                            padding: "25px",
                            textAlign: "center",
                            background: "#1a1929",
                            borderRadius: "8px",
                            color: "#9ca3af",
                        }}
                    >
                        No reviews yet for this store.
                    </div>
                ) : (
                    <div
                        style={{
                            display: "grid",
                            gridTemplateColumns:
                                "repeat(auto-fill, minmax(min(260px, 100%), 1fr))",
                            gap: "12px",
                        }}
                    >
                        {storeReviews.map((review) => (
                            <div
                                key={review.review_id}
                                style={{
                                    background: "#1a1929",
                                    border: "1px solid #29283a",
                                    borderRadius: "10px",
                                    padding: "16px",
                                }}
                            >
                                <div
                                    style={{
                                        display: "flex",
                                        justifyContent: "space-between",
                                        gap: "10px",
                                        marginBottom: "10px",
                                    }}
                                >
                                    <strong
                                        style={{
                                            color: "#d8b4fe",
                                            fontSize: "14px",
                                        }}
                                    >
                                        {review.reviewer_label ||
                                            "Verified Customer"}
                                    </strong>

                                    <span
                                        style={{
                                            color: "#9ca3af",
                                            fontSize: "12px",
                                        }}
                                    >
                                        {review.created_at
                                            ? new Date(
                                                review.created_at
                                            ).toLocaleDateString()
                                            : ""}
                                    </span>
                                </div>

                                <div
                                    style={{
                                        color: "#fbbf24",
                                        fontSize: "18px",
                                        marginBottom: "10px",
                                    }}
                                >
                                    {"★".repeat(
                                        Math.min(
                                            5,
                                            Math.max(
                                                0,
                                                Number(review.rating) || 0
                                            )
                                        )
                                    )}
                                    {"☆".repeat(
                                        5 - Math.min(
                                            5,
                                            Math.max(
                                                0,
                                                Number(review.rating) || 0
                                            )
                                        )
                                    )}
                                </div>

                                <p
                                    style={{
                                        color: "#d1d5db",
                                        fontSize: "14px",
                                        lineHeight: 1.7,
                                        margin: 0,
                                        whiteSpace: "pre-wrap",
                                        overflowWrap: "anywhere",
                                    }}
                                >
                                    {review.review_text ||
                                        "No written feedback."}
                                </p>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </>
    )}
</div>


{/* =====================================================
    Store Music Management
===================================================== */}

<div
    style={{
        background: "#11111d",
        border: "1px solid #27273a",
        borderRadius: "12px",
        padding: "22px",
        marginBottom: "25px",
    }}
>
    <div
        style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
            marginBottom: "20px",
        }}
    >
        <div>
            <h2 style={{ margin: 0, fontSize: "21px" }}>
                Store Music
            </h2>

            <p style={{
                color: "#9ca3af",
                margin: "6px 0 0",
                fontSize: "13px",
            }}>
                Manage the music playlist for this store
            </p>
        </div>

        <button
            onClick={loadMusicTracks}
            disabled={musicLoading || musicSaving}
            style={{
                padding: "9px 16px",
                border: "1px solid #7c3cff",
                borderRadius: "8px",
                background: "#211438",
                color: "#d8b4fe",
                cursor: "pointer",
            }}
        >
            {musicLoading ? "Loading..." : "Refresh Playlist"}
        </button>
    </div>

    {musicError && (
        <div style={{
            background: "#3b1111",
            border: "1px solid #ef4444",
            color: "#fca5a5",
            padding: "12px",
            borderRadius: "8px",
            marginBottom: "15px",
        }}>
            {musicError}
        </div>
    )}

    {musicSuccess && (
        <div style={{
            background: "#12351f",
            border: "1px solid #22c55e",
            color: "#86efac",
            padding: "12px",
            borderRadius: "8px",
            marginBottom: "15px",
        }}>
            {musicSuccess}
        </div>
    )}

    {/* Upload Form */}
    <form
        onSubmit={handleUploadMusic}
        style={{
            background: "#1a1929",
            border: "1px solid #34344a",
            borderRadius: "10px",
            padding: "18px",
            marginBottom: "22px",
        }}
    >
        <h3 style={{ marginTop: 0 }}>
            Upload New Song
        </h3>

        <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: "12px",
        }}>
            <div>
                <label style={{
                    display: "block",
                    color: "#a1a1aa",
                    marginBottom: "7px",
                    fontSize: "13px",
                }}>
                    Song Title
                </label>

                <input
                    type="text"
                    value={musicTitle}
                    onChange={(e) => setMusicTitle(e.target.value)}
                    placeholder="Enter song title"
                    required
                    style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "11px",
                        borderRadius: "7px",
                        border: "1px solid #34344a",
                        background: "#11111d",
                        color: "#fff",
                    }}
                />
            </div>

            <div>
                <label style={{
                    display: "block",
                    color: "#a1a1aa",
                    marginBottom: "7px",
                    fontSize: "13px",
                }}>
                    Playlist Order
                </label>

                <input
                    type="number"
                    min="0"
                    value={musicOrder}
                    onChange={(e) => setMusicOrder(e.target.value)}
                    style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "11px",
                        borderRadius: "7px",
                        border: "1px solid #34344a",
                        background: "#11111d",
                        color: "#fff",
                    }}
                />
            </div>
        </div>

        <div style={{ marginTop: "14px" }}>
            <label style={{
                display: "block",
                color: "#a1a1aa",
                marginBottom: "7px",
                fontSize: "13px",
            }}>
                MP3 File (Max 20MB)
            </label>

            <input
                id="storeMusicFile"
                type="file"
                accept=".mp3,audio/mpeg"
                required
                onChange={(e) => setMusicFile(e.target.files?.[0] || null)}
                style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "10px",
                    borderRadius: "7px",
                    border: "1px solid #34344a",
                    background: "#11111d",
                    color: "#d1d5db",
                }}
            />
        </div>

        <button
            type="submit"
            disabled={musicSaving || !musicFile || !musicTitle.trim()}
            style={{
                marginTop: "15px",
                width: "100%",
                padding: "12px",
                border: "none",
                borderRadius: "8px",
                background: "#7c3cff",
                color: "#fff",
                fontWeight: "bold",
                cursor: musicSaving ? "not-allowed" : "pointer",
                opacity: musicSaving ? 0.6 : 1,
            }}
        >
            {musicSaving ? "Uploading..." : "+ Upload Song"}
        </button>
    </form>

    {/* Playlist */}
    <h3 style={{ marginBottom: "14px" }}>
        Store Playlist ({musicTracks.length})
    </h3>

    {musicLoading && musicTracks.length === 0 ? (
        <p style={{ color: "#9ca3af" }}>
            Loading playlist...
        </p>
    ) : musicTracks.length === 0 ? (
        <div style={{
            padding: "25px",
            textAlign: "center",
            background: "#1a1929",
            borderRadius: "8px",
            color: "#9ca3af",
        }}>
            No songs uploaded for this store yet.
        </div>
    ) : (
        <div style={{
            display: "grid",
            gap: "12px",
        }}>
            {musicTracks.map((track, index) => (
                <div
                    key={track.track_id}
                    style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: "15px",
                        padding: "15px",
                        background: "#1a1929",
                        border: "1px solid #34344a",
                        borderRadius: "9px",
                    }}
                >
                    <div style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "12px",
                        flex: 1,
                        minWidth: "180px",
                    }}>
                        <div style={{
                            width: "42px",
                            height: "42px",
                            borderRadius: "9px",
                            background: "#30204d",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: "20px",
                        }}>
                            ♪
                        </div>

                        <div>
                            <strong style={{
                                display: "block",
                                color: "#fff",
                                marginBottom: "5px",
                            }}>
                                {track.title || `Song ${index + 1}`}
                            </strong>

                            <span style={{
                                color: "#9ca3af",
                                fontSize: "12px",
                            }}>
                                Order: {track.sort_order} · ID: {track.track_id}
                            </span>
                        </div>
                    </div>

                    <div style={{
                        display: "flex",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: "8px",
                    }}>
                        <button
                            type="button"
                            disabled={musicSaving}
                            onClick={() => handleUpdateMusic({
                                ...track,
                                is_active: Number(track.is_active) === 1 ? 0 : 1,
                            })}
                            style={{
                                padding: "8px 12px",
                                border: "1px solid #34344a",
                                borderRadius: "7px",
                                background: Number(track.is_active) === 1
                                    ? "#12351f"
                                    : "#3b1111",
                                color: Number(track.is_active) === 1
                                    ? "#86efac"
                                    : "#fca5a5",
                                cursor: "pointer",
                            }}
                        >
                            {Number(track.is_active) === 1 ? "Active" : "Disabled"}
                        </button>

                        <button
                            type="button"
                            disabled={musicSaving}
                            onClick={() => {
                                const title = window.prompt(
                                    "Enter song title:",
                                    track.title || ""
                                );

                                if (title === null || !title.trim()) return;

                                const order = window.prompt(
                                    "Enter playlist order:",
                                    String(track.sort_order ?? 0)
                                );

                                if (order === null || !Number.isFinite(Number(order))) return;

                                handleUpdateMusic({
                                    ...track,
                                    title: title.trim(),
                                    sort_order: Number(order),
                                });
                            }}
                            style={{
                                padding: "8px 12px",
                                border: "1px solid #7c3cff",
                                borderRadius: "7px",
                                background: "#211438",
                                color: "#d8b4fe",
                                cursor: "pointer",
                            }}
                        >
                            Edit
                        </button>

                        <button
                            type="button"
                            disabled={musicSaving}
                            onClick={() => handleDeleteMusic(track.track_id)}
                            style={{
                                padding: "8px 12px",
                                border: "1px solid #ef4444",
                                borderRadius: "7px",
                                background: "#3b1111",
                                color: "#fca5a5",
                                cursor: "pointer",
                            }}
                        >
                            Delete
                        </button>
                    </div>
                </div>
            ))}
        </div>
    )}
</div>


            {/* Error */}

            {error && (
                <div
                    style={{
                        background:
                            "#3b1111",
                        border:
                            "1px solid #ef4444",
                        color:
                            "#fca5a5",
                        padding:
                            "12px 15px",
                        borderRadius:
                            "8px",
                        marginBottom:
                            "20px",
                    }}
                >
                    {error}
                </div>
            )}


            {/* Editor */}

            <div
                className="xcity-editor-grid"
                style={{
                    display: "grid",
                    gridTemplateColumns:
                        "260px 1fr 280px",
                    gap: "20px",
                }}
            >
                {/* Tools */}

                <div
                    className="xcity-editor-tools"
                    style={{
                        background:
                            "#11111d",
                        border:
                            "1px solid #27273a",
                        borderRadius:
                            "12px",
                        padding: "20px",
                    }}
                >
                    <h3
                        style={{
                            marginTop: 0,
                            marginBottom:
                                "18px",
                        }}
                    >
                        Add Item
                    </h3>


                    {ITEM_TYPES.map(
                        (item) => (
                            <button
                                key={
                                    item.type
                                }
                                onClick={() =>
                                    handleAddItem(
                                        item.type
                                    )
                                }
                                disabled={
                                    saving
                                }
                                style={{
                                    width:
                                        "100%",
                                    padding:
                                        "12px",
                                    marginBottom:
                                        "10px",
                                    border:
                                        "1px solid #34344a",
                                    borderRadius:
                                        "8px",
                                    background:
                                        "#181827",
                                    color:
                                        "#fff",
                                    cursor:
                                        saving
                                            ? "not-allowed"
                                            : "pointer",
                                    textAlign:
                                        "left",
                                }}
                            >
                                +{" "}
                                {
                                    item.label
                                }
                            </button>
                        )
                    )}


                    
<div style={{ marginTop: 16, padding: 12, background: "#20202c", borderRadius: 8 }}>
  <h4>Place Product</h4>

  <select
    value={selectedProductId}
    onChange={(e) => setSelectedProductId(e.target.value)}
    style={{ width: "100%", padding: 8, marginBottom: 10 }}
  >
    <option value="">Select a product</option>
    {products.map((product) => (
      <option
        key={product.product_id}
        value={product.product_id}
      >
        {product.product_name_en ||
          product.product_name_ar ||
          `Product ${product.product_id}`}
      </option>
    ))}
  </select>

  <button
    onClick={handleAddProductPlacement}
    disabled={!selectedProductId || saving}
    style={{ width: "100%", padding: 10, cursor: "pointer" }}
  >
    Place Product
  </button>
</div>



                    <div
                        style={{
                            marginTop:
                                "25px",
                            paddingTop:
                                "20px",
                            borderTop:
                                "1px solid #27273a",
                        }}
                    >
                        <h3>
                            Transform
                        </h3>


                        <button
                            onClick={() =>
                                setMode(
                                    "translate"
                                )
                            }
                            style={{
                                width:
                                    "100%",
                                padding:
                                    "10px",
                                marginBottom:
                                    "8px",
                                border:
                                    mode ===
                                    "translate"
                                        ? "2px solid #a855f7"
                                        : "1px solid #34344a",
                                borderRadius:
                                    "8px",
                                background:
                                    "#181827",
                                color:
                                    "#fff",
                                cursor:
                                    "pointer",
                            }}
                        >
                            Move
                        </button>


                        <button
                            onClick={() =>
                                setMode(
                                    "rotate"
                                )
                            }
                            style={{
                                width:
                                    "100%",
                                padding:
                                    "10px",
                                border:
                                    mode ===
                                    "rotate"
                                        ? "2px solid #a855f7"
                                        : "1px solid #34344a",
                                borderRadius:
                                    "8px",
                                background:
                                    "#181827",
                                color:
                                    "#fff",
                                cursor:
                                    "pointer",
                            }}
                        >
                            Rotate
                        </button>
                    </div>
                </div>



                {/* 3D Editor */}

                <div
                    className="xcity-editor-canvas"
                    style={{
                        height:
                            "650px",
                        background:
                            "#090912",
                        border:
                            "1px solid #27273a",
                        borderRadius:
                            "12px",
                        overflow:
                            "hidden",
                    }}
                >
                    <Canvas
                        shadows
                        camera={{
                            position: [
                                12,
                                12,
                                16,
                            ],
                            fov: 50,
                        }}
                        onPointerMissed={() => {
    setSelectedItemId(null);
    setSelectedPlacementId(null);
}}
                    >
                        <color
                            attach="background"
                            args={[
                                "#090912",
                            ]}
                        />

                        <StoreEditorScene
    items={items}
    selectedItemId={selectedItemId}
    setSelectedItemId={setSelectedItemId}
    mode={mode}
    handleTransformEnd={handleTransformEnd}
    storeWidth={storeWidth}
    storeDepth={storeDepth}
    storeHeight={storeHeight}
    productPlacements={productPlacements}
selectedPlacementId={selectedPlacementId}
setSelectedPlacementId={setSelectedPlacementId}
handleProductTransformEnd={handleProductTransformEnd}
/>
                    </Canvas>
                </div>


                {/* Properties */}

                <div
                    className="xcity-editor-props"
                    style={{
                        background:
                            "#11111d",
                        border:
                            "1px solid #27273a",
                        borderRadius:
                            "12px",
                        padding: "20px",
                    }}
                >
                    <h3
                        style={{
                            marginTop: 0,
                            marginBottom:
                                "20px",
                        }}
                    >
                        Properties
                    </h3>


                    {!selectedItem ? (
                        <p
                            style={{
                                color:
                                    "#71717a",
                                lineHeight:
                                    1.6,
                            }}
                        >
                            اختر عنصر من
                            المحل لعرض
                            خصائصه
                            والتحكم فيه.
                        </p>
                    ) : (
                        <>
                            <div
                                style={{
                                    marginBottom:
                                        "18px",
                                }}
                            >
                                <div
                                    style={{
                                        color:
                                            "#a1a1aa",
                                        fontSize:
                                            "13px",
                                        marginBottom:
                                            "5px",
                                    }}
                                >
                                    Type
                                </div>

                                <strong>
                                    {
                                        selectedItem.item_type
                                    }
                                </strong>
                            </div>


                            {selectedInfo && (
                                <>
                                    <div
                                        style={{
                                            marginBottom:
                                                "18px",
                                        }}
                                    >
                                        <div
                                            style={{
                                                color:
                                                    "#a1a1aa",
                                                fontSize:
                                                    "13px",
                                                marginBottom:
                                                    "7px",
                                            }}
                                        >
                                            Position
                                        </div>

                                        <div>
                                            X:{" "}
                                            {selectedInfo.x.toFixed(
                                                2
                                            )}
                                            <br />
                                            Y:{" "}
                                            {selectedInfo.y.toFixed(
                                                2
                                            )}
                                            <br />
                                            Z:{" "}
                                            {selectedInfo.z.toFixed(
                                                2
                                            )}
                                        </div>
                                    </div>


                                    <div
                                        style={{
                                            marginBottom:
                                                "18px",
                                        }}
                                    >
                                        <div
                                            style={{
                                                color:
                                                    "#a1a1aa",
                                                fontSize:
                                                    "13px",
                                                marginBottom:
                                                    "7px",
                                            }}
                                        >
                                            Rotation
                                        </div>

                                        <div>
                                            X:{" "}
                                            {selectedInfo.rx.toFixed(
                                                2
                                            )}
                                            <br />
                                            Y:{" "}
                                            {selectedInfo.ry.toFixed(
                                                2
                                            )}
                                            <br />
                                            Z:{" "}
                                            {selectedInfo.rz.toFixed(
                                                2
                                            )}
                                        </div>
                                    </div>


                                    <div
                                        style={{
                                            marginBottom:
                                                "20px",
                                        }}
                                    >
                                        <div
                                            style={{
                                                color:
                                                    "#a1a1aa",
                                                fontSize:
                                                    "13px",
                                                marginBottom:
                                                    "7px",
                                            }}
                                        >
                                            Size
                                        </div>

                                        <div>
                                            W:{" "}
                                            {selectedInfo.width.toFixed(
                                                2
                                            )}
                                            <br />
                                            H:{" "}
                                            {selectedInfo.height.toFixed(
                                                2
                                            )}
                                            <br />
                                            D:{" "}
                                            {selectedInfo.depth.toFixed(
                                                2
                                            )}
                                        </div>
                                    </div>
                                </>
                            )}


                            <button
                                onClick={
                                    handleDeleteItem
                                }
                                disabled={
                                    saving
                                }
                                style={{
                                    width:
                                        "100%",
                                    padding:
                                        "12px",
                                    border:
                                        "none",
                                    borderRadius:
                                        "8px",
                                    background:
                                        "#dc2626",
                                    color:
                                        "#fff",
                                    cursor:
                                        "pointer",
                                }}
                            >
                                Delete Item
                            </button>
                        </>
                    )}
                </div>
            </div>


            {/* Footer */}

            <div
                style={{
                    marginTop:
                        "20px",
                    color:
                        "#52525b",
                    fontSize:
                        "13px",
                }}
            >
                {loading
                    ? "Loading store layout..."
                    : `${items.length} layout item(s)`}
            </div>
        </div>
    );
}


