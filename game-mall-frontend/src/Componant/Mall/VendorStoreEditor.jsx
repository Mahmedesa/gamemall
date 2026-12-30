import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";import { Canvas } from "@react-three/fiber";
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
import { locale, pick, t } from "../../i18n";



const ITEM_TYPES = [
    {
        type: "shelf",
        get label() { return t("Shelf"); },
    },
    {
        type: "counter",
        get label() { return t("Counter"); },
    },
    {
        type: "display",
        get label() { return t("Display"); },
    },
    {
        type: "table",
        get label() { return t("Table"); },
    },
    {
        type: "wall_display",
        get label() { return t("Wall Display"); },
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


function parseLocalDate(dateString) {
    if (!dateString) return null;

    const [year, month, day] = dateString
        .slice(0, 10)
        .split("-")
        .map(Number);

    if (!year || !month || !day) return null;

    return {
        year,
        month,
        day,
        timestamp: Date.UTC(year, month - 1, day),
    };
}

function getRentalTimeInfo(endDate) {
    const end = parseLocalDate(endDate);

    if (!end) {
        return {
            label: t("End date not specified"),
            color: "#fbbf24",
            remainingDays: null,
        };
    }

    const now = new Date();

    const todayTimestamp = Date.UTC(
        now.getFullYear(),
        now.getMonth(),
        now.getDate()
    );

    const difference = Math.round(
        (end.timestamp - todayTimestamp) / 86400000
    );

    if (difference > 0) {
        return {
            label: t("Days remaining: {0}", difference),
            color: difference <= 30 ? "#fbbf24" : "#86efac",
            remainingDays: difference,
        };
    }

    if (difference === 0) {
        return {
            label: t("Contract ends today"),
            color: "#fbbf24",
            remainingDays: 0,
        };
    }

    const daysAfterEnd = Math.abs(difference);
    const graceRemaining = 3 - daysAfterEnd;

    if (graceRemaining > 0) {
        return {
            label: t("Grace period, days remaining: {0}", graceRemaining),
            color: "#fb923c",
            remainingDays: graceRemaining,
        };
    }

    if (graceRemaining === 0) {
        return {
            label: t("Last day of grace period"),
            color: "#fb923c",
            remainingDays: 0,
        };
    }

    return {
        label: t("Grace period ended"),
        color: "#f87171",
        remainingDays: 0,
    };
}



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
    pick(product?.product_name_ar, product?.product_name_en) ||
    t("Product");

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

    // Rental Information
const [rentalInfo, setRentalInfo] = useState(null);
const [rentalLoading, setRentalLoading] = useState(false);
const [rentalError, setRentalError] = useState("");
const [adSubscription, setAdSubscription] = useState(null);
const [adPopupVisible, setAdPopupVisible] = useState(false);
const hasActiveAdSubscription =
    adSubscription?.subscription?.subscription_status === "ACTIVE";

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
const [renewalLoading, setRenewalLoading] = useState(false);
const navigate = useNavigate();


const handleRenewRental = async () => {
    if (!rentalInfo || renewalLoading) return;

    if (rentalInfo.rental_status !== "ACTIVE") {
        setRentalError(t("Only active rental contracts can be renewed."));
        return;
    }

    try {
        setRenewalLoading(true);
        setRentalError("");

        const response = await api.post(
            "/api/vendor/rentals/paymob/start",
            {
                rental_id: Number(rentalInfo.rental_id),
            }
        );

        const checkoutUrl =
            response?.data?.data?.checkout_url ||
            response?.data?.checkout_url;

        if (!checkoutUrl) {
            throw new Error(t("Paymob checkout URL was not returned."));
        }

        window.location.href = checkoutUrl;

    } catch (err) {
        console.error("Rental renewal failed:", err);

        setRentalError(
            err?.response?.data?.message ||
            err?.message ||
            t("Failed to start rental renewal.")
        );
    } finally {
        setRenewalLoading(false);
    }
};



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
                    t("Failed to load store layout")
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
            t("Failed to load store reviews")
        );
    } finally {
        setReviewsLoading(false);
    }
};

const loadRentalInfo = async () => {
    if (!storeId) return;

    try {
        setRentalLoading(true);
        setRentalError("");
        setAdPopupVisible(false);
        setAdSubscription(null);

        const response = await api.get("/api/vendor/rentals");
        const rentals = response?.data?.data;

        if (!Array.isArray(rentals)) {
            throw new Error(t("Invalid rentals response"));
        }

        const currentRental = rentals.find(
            (rental) =>
                Number(rental.store_id) === Number(storeId)
        );

        console.log("All rentals:", rentals);
        console.log(
            "CURRENT RENTAL FULL:",
            JSON.stringify(currentRental, null, 2)
        );
        console.log("Can renew:", currentRental?.can_renew);

        setRentalInfo(currentRental || null);

        // Check advertisement subscription for this rental.
        if (
            currentRental?.rental_id &&
            currentRental?.rental_status === "ACTIVE"
        ) {
            const adResponse = await api.get(
                "/api/vendor/rentals/advertisement/status",
                {
                    params: {
                        rental_id: currentRental.rental_id
                    }
                }
            );

            const adData = adResponse?.data?.data;
            console.log("ADVERTISEMENT STATUS API:", adResponse.data);
            console.log("ADVERTISEMENT SUBSCRIPTION:", adData?.subscription);

            setAdSubscription(adData || null);

            const hasActiveSubscription =
    adData?.has_subscription === true ||
    adData?.has_subscription === 1 ||
    adData?.has_subscription === "1" ||
    adData?.subscription_status === "ACTIVE";

if (!hasActiveSubscription) {
    const key = `gamemall_ad_popup_${currentRental.rental_id}`;
    const dismissed = localStorage.getItem(key);

    if (dismissed !== "permanent") {
        const snoozeUntil = Number(dismissed || 0);

        if (!dismissed || Date.now() >= snoozeUntil) {
            setAdPopupVisible(true);
        }
    }
}
        }

    } catch (err) {
        console.error(
            "Failed to load rental information:",
            err
        );

        setRentalError(
            err?.response?.data?.message ||
            err?.message ||
            t("Failed to load rental information")
        );
    } finally {
        setRentalLoading(false);
    }
};

const handleAdSubscribe = () => {
    if (!rentalInfo?.rental_id || !storeId) {
        setRentalError(t("بيانات عقد الإيجار أو المحل غير متاحة."));
        return;
    }

    setAdPopupVisible(false);

    navigate(
        `/vendor/store/${storeId}/advertisement?rental_id=${rentalInfo.rental_id}`
    );
};
const handleAdDismiss = () => {
    if (!rentalInfo?.rental_id) return;

    const key = `gamemall_ad_popup_${rentalInfo.rental_id}`;

    localStorage.setItem(key, "permanent");
    setAdPopupVisible(false);
};

const handleAdLater = () => {
    if (!rentalInfo?.rental_id) return;

    const key = `gamemall_ad_popup_${rentalInfo.rental_id}`;

    const oneHourLater = Date.now() + (60 * 60 * 1000);

    localStorage.setItem(key, String(oneHourLater));
    setAdPopupVisible(false);
};


useEffect(() => {
    loadRentalInfo();
}, [storeId]);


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
  throw new Error(t("لم يرجع السيرفر ID صالحًا للعنصر الجديد"));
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
                    t("Failed to create layout item")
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
                t("هل أنت متأكد من حذف هذا العنصر؟")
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
                    t("Failed to delete layout item")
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
            t("Failed to save layout item")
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
            t("Failed to save product position")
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
        setError(t("المنتج ده موجود بالفعل داخل المحل."));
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
            t("Failed to place product")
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
            t("Failed to load store music")
        );
    } finally {
        setMusicLoading(false);
    }
};

const handleUploadMusic = async (e) => {
    e.preventDefault();

    if (!musicFile || musicSaving) {
        setMusicError(t("اختار ملف MP3 الأول."));
        return;
    }

    const extension = musicFile.name
        .split(".")
        .pop()
        .toLowerCase();

    if (extension !== "mp3") {
        setMusicError(t("المسموح به ملفات MP3 فقط."));
        return;
    }

    if (musicFile.size > 20 * 1024 * 1024) {
        setMusicError(t("حجم الملف يجب ألا يتجاوز 20MB."));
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
        setMusicSuccess(t("تم رفع الأغنية بنجاح."));

        const fileInput = document.getElementById("storeMusicFile");

        if (fileInput) {
            fileInput.value = "";
        }

        await loadMusicTracks();

    } catch (err) {
        console.error("Music upload failed:", err);

        setMusicError(
            err?.response?.data?.message ||
            t("حدث خطأ أثناء رفع الأغنية.")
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

        setMusicSuccess(t("تم تحديث الأغنية."));
        await loadMusicTracks();

    } catch (err) {
        console.error("Music update failed:", err);

        setMusicError(
            err?.response?.data?.message ||
            t("فشل تحديث الأغنية.")
        );
    } finally {
        setMusicSaving(false);
    }
};

const handleDeleteMusic = async (trackId) => {
    const confirmed = window.confirm(
        t("هل أنت متأكد من حذف الأغنية؟")
    );

    if (!confirmed) return;

    try {
        setMusicSaving(true);
        setMusicError("");
        setMusicSuccess("");

        await api.post("/api/audio/delete", {
            track_id: trackId,
        });

        setMusicSuccess(t("تم حذف الأغنية."));
        await loadMusicTracks();

    } catch (err) {
        console.error("Music delete failed:", err);

        setMusicError(
            err?.response?.data?.message ||
            t("فشل حذف الأغنية.")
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
            {t("Store Editor")}
        </h1>

        <p
            style={{
                marginTop: "8px",
                marginBottom: 0,
                color: "#9ca3af",
            }}
        >{t("Store ID: {0}", storeId)}</p>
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
            {t("إدارة المنتجات")}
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
    {t("إدارة الطلبات")}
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
            {t("لوحة تحكم البائع")}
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
            {loading ? t("Loading...") : t("Refresh")}
        </button>
        
{hasActiveAdSubscription && (
    <button
        type="button"
        onClick={() =>
            navigate(
                `/vendor/store/${storeId}/advertisement/add?subscription_id=${adSubscription.subscription.subscription_id}`
            )
        }
        style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "10px",
            padding: "11px 20px",
            border: "1px solid rgba(192, 132, 252, 0.6)",
            borderRadius: "10px",
            background: "linear-gradient(135deg, #9333ea, #6d28d9)",
            color: "#ffffff",
            fontSize: "14px",
            fontWeight: "700",
            letterSpacing: "0.2px",
            cursor: "pointer",
            boxShadow: "0 4px 18px rgba(124, 60, 255, 0.3)",
            transition: "all 0.2s ease",
        }}
        onMouseEnter={(e) => {
            e.currentTarget.style.background =
                "linear-gradient(135deg, #a855f7, #7c3aed)";
            e.currentTarget.style.transform = "translateY(-2px)";
            e.currentTarget.style.boxShadow =
                "0 7px 22px rgba(124, 60, 255, 0.45)";
        }}
        onMouseLeave={(e) => {
            e.currentTarget.style.background =
                "linear-gradient(135deg, #9333ea, #6d28d9)";
            e.currentTarget.style.transform = "translateY(0)";
            e.currentTarget.style.boxShadow =
                "0 4px 18px rgba(124, 60, 255, 0.3)";
        }}
    >
        <span style={{ fontSize: "18px" }}>📢</span>
        <span>{t("إضافة إعلان جديد")}</span>
        <span
            style={{
                background: "rgba(255,255,255,0.18)",
                borderRadius: "6px",
                padding: "3px 7px",
                fontSize: "10px",
            }}
        >
            {t("ACTIVE")}
        </span>
    </button>
)}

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

    {/* =====================================================
    Rental Information
===================================================== */}

<div
    style={{
        background: "#11111d",
        border: "1px solid #34344a",
        borderRadius: "12px",
        padding: "22px",
        marginBottom: "25px",
    }}
>
    {rentalInfo?.can_renew === true && (
    <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "12px",
        marginTop: "20px",
    }}>
        <span style={{
            color: "#9ca3af",
            fontSize: "12px",
        }}>
            {t("Your rental renewal period is now open.")}
        </span>

        <button
            type="button"
            onClick={handleRenewRental}
            disabled={renewalLoading || rentalLoading}
            style={{
                padding: "11px 18px",
                border: "1px solid #4b3b69",
                borderRadius: "8px",
                background: "#30204d",
                color: "#c4b5fd",
                opacity: renewalLoading ? 0.55 : 1,
                cursor: renewalLoading ? "not-allowed" : "pointer",
            }}
        >
            {renewalLoading
                ? t("Redirecting to Paymob...")
                : t("Request Rental Renewal")}
        </button>
    </div>
)}

    {rentalError && (
        <div style={{
            padding: "12px",
            background: "#3b1111",
            border: "1px solid #ef4444",
            borderRadius: "8px",
            color: "#fca5a5",
        }}>
            {rentalError}
        </div>
    )}

    {rentalLoading && !rentalInfo ? (
        <p style={{ color: "#9ca3af" }}>
            {t("Loading rental information...")}
        </p>
    ) : !rentalInfo ? (
        <div style={{
            padding: "25px",
            textAlign: "center",
            background: "#1a1929",
            borderRadius: "8px",
            color: "#9ca3af",
        }}>
            {t("No rental contract found for this store.")}
        </div>
    ) : (
        <>
            {(() => {
                const timeInfo = getRentalTimeInfo(
                    rentalInfo.end_date
                );

                const status = String(
                    rentalInfo.rental_status || ""
                ).toUpperCase();

                const statusColors = {
                    ACTIVE: "#86efac",
                    APPROVED: "#93c5fd",
                    PENDING: "#fbbf24",
                    SUSPENDED: "#fb923c",
                    CANCELLED: "#f87171",
                    EXPIRED: "#f87171",
                };

                const details = [
                    {
                        label: t("Rental ID"),
                        value: rentalInfo.rental_id,
                    },
                    {
                        label: t("Store ID"),
                        value: rentalInfo.store_id,
                    },
                    {
                        label: t("Monthly Rent"),
                        value: Number(
                            rentalInfo.monthly_rent
                        ).toLocaleString(locale()),
                    },
                   {
    label: t("Currency"),
    value:
        // rentalInfo.currency_type_name ||
        rentalInfo.currency_abbre ||
        "—",
},
                    {
                        label: t("Billing Cycle"),
                        value: t(rentalInfo.billing_cycle),
                    },
                    {
                        label: t("Start Date"),
                        // before the first payment there is no lease yet
                        value: (rentalInfo.end_date && rentalInfo.start_date) || t("Starts on the payment date"),
                    },
                    {
                        label: t("End Date"),
                        value: rentalInfo.end_date || t("Not specified"),
                    },
                ];

                return (
                    <>
                        <div style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "10px",
                            marginBottom: "20px",
                            flexWrap: "wrap",
                        }}>
                            <span style={{ color: "#9ca3af" }}>
                                {t("Contract Status:")}
                            </span>

                            <strong style={{
                                color: statusColors[status] || "#d1d5db",
                                background: "#20202c",
                                padding: "7px 13px",
                                borderRadius: "7px",
                            }}>
                                {t(status || "UNKNOWN")}
                            </strong>
                        </div>

                        <div style={{
                            display: "grid",
                            gridTemplateColumns:
                                "repeat(auto-fit, minmax(170px, 1fr))",
                            gap: "12px",
                        }}>
                            {details.map((item) => (
                                <div
                                    key={item.label}
                                    style={{
                                        background: "#1a1929",
                                        border: "1px solid #29283a",
                                        borderRadius: "9px",
                                        padding: "15px",
                                    }}
                                >
                                    <div style={{
                                        color: "#9ca3af",
                                        fontSize: "12px",
                                        marginBottom: "8px",
                                    }}>
                                        {item.label}
                                    </div>

                                    <strong style={{
                                        color: "#fff",
                                        fontSize: "15px",
                                        overflowWrap: "anywhere",
                                    }}>
                                        {item.value}
                                    </strong>
                                </div>
                            ))}
                        </div>

                        <div style={{
                            marginTop: "18px",
                            padding: "16px",
                            borderRadius: "9px",
                            background: "#20202c",
                            border: `1px solid ${timeInfo.color}`,
                        }}>
                            <div style={{
                                color: "#9ca3af",
                                fontSize: "13px",
                                marginBottom: "7px",
                            }}>
                                {t("Contract Duration")}
                            </div>

                            <strong style={{
                                color: timeInfo.color,
                                fontSize: "16px",
                            }}>
                                {timeInfo.label}
                            </strong>

                            {!rentalInfo.end_date && (
                                <p style={{
                                    color: "#9ca3af",
                                    fontSize: "12px",
                                    margin: "8px 0 0",
                                    lineHeight: 1.6,
                                }}>
                                    {t("The lease starts on the day the rent is paid. Each payment covers one month.")}
                                </p>
                            )}
                        </div>

                        {/* <div style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            flexWrap: "wrap",
                            gap: "12px",
                            marginTop: "20px",
                        }}>
                            <span style={{
                                color: "#9ca3af",
                                fontSize: "12px",
                            }}>
                                Renew your rental securely through Paymob.
                            </span>

                            <button
    type="button"
    onClick={handleRenewRental}
    disabled={
        rentalInfo?.rental_status?.toUpperCase() !== "ACTIVE" ||
        renewalLoading ||
        rentalLoading
    }
    title={
        rentalInfo?.rental_status?.toUpperCase() !== "ACTIVE"
            ? "Only active rental contracts can be renewed"
            : "Renew your rental through Paymob"
    }
    style={{
        padding: "11px 18px",
        border: "1px solid #4b3b69",
        borderRadius: "8px",
        background: "#30204d",
        color: "#c4b5fd",
        opacity:
            rentalInfo?.rental_status?.toUpperCase() !== "ACTIVE" ||
            renewalLoading
                ? 0.55
                : 1,
        cursor:
            rentalInfo?.rental_status?.toUpperCase() !== "ACTIVE" ||
            renewalLoading
                ? "not-allowed"
                : "pointer",
    }}
>
    {renewalLoading
        ? "Redirecting to Paymob..."
        : "Request Rental Renewal"}
</button>
                        </div> */}
                    </>
                );
            })()}
        </>
    )}
</div>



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
                {t("Store Reviews")}
            </h2>

            <p
                style={{
                    color: "#9ca3af",
                    margin: "6px 0 0",
                    fontSize: "13px",
                }}
            >
                {t("Customer feedback and store rating")}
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
            {reviewsLoading ? t("Loading...") : t("Refresh Reviews")}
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
            {t("Loading store reviews...")}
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
                    >{t("{0} customer reviews", storeRating.reviews_count)}</p>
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
                    {t("Customer Feedback")}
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
                        {t("No reviews yet for this store.")}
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
                                            t("Verified Customer")}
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
                                            ).toLocaleDateString(locale())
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
                                        t("No written feedback.")}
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
                {t("Store Music")}
            </h2>

            <p style={{
                color: "#9ca3af",
                margin: "6px 0 0",
                fontSize: "13px",
            }}>
                {t("Manage the music playlist for this store")}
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
            {musicLoading ? t("Loading...") : t("Refresh Playlist")}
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
            {t("Upload New Song")}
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
                    {t("Song Title")}
                </label>

                <input
                    type="text"
                    value={musicTitle}
                    onChange={(e) => setMusicTitle(e.target.value)}
                    placeholder={t("Enter song title")}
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
                    {t("Playlist Order")}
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
                {t("MP3 File (Max 20MB)")}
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
            {musicSaving ? t("Uploading...") : t("+ Upload Song")}
        </button>
    </form>

    {/* Playlist */}
    <h3 style={{ marginBottom: "14px" }}>{t("Store Playlist ({0})", musicTracks.length)}</h3>

    {musicLoading && musicTracks.length === 0 ? (
        <p style={{ color: "#9ca3af" }}>
            {t("Loading playlist...")}
        </p>
    ) : musicTracks.length === 0 ? (
        <div style={{
            padding: "25px",
            textAlign: "center",
            background: "#1a1929",
            borderRadius: "8px",
            color: "#9ca3af",
        }}>
            {t("No songs uploaded for this store yet.")}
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
                                {track.title || t("Song {0}", index + 1)}
                            </strong>

                            <span style={{
                                color: "#9ca3af",
                                fontSize: "12px",
                            }}>{t("Order: {0} · ID: {1}", track.sort_order, track.track_id)}</span>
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
                            {Number(track.is_active) === 1 ? t("Active") : t("Disabled")}
                        </button>

                        <button
                            type="button"
                            disabled={musicSaving}
                            onClick={() => {
                                const title = window.prompt(
                                    t("Enter song title:"),
                                    track.title || ""
                                );

                                if (title === null || !title.trim()) return;

                                const order = window.prompt(
                                    t("Enter playlist order:"),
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
                            {t("Edit")}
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
                            {t("Delete")}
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
                        {t("Add Item")}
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
                                    textAlign: "start",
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
  <h4>{t("Place Product")}</h4>

  <select
    value={selectedProductId}
    onChange={(e) => setSelectedProductId(e.target.value)}
    style={{ width: "100%", padding: 8, marginBottom: 10 }}
  >
    <option value="">{t("Select a product")}</option>
    {products.map((product) => (
      <option
        key={product.product_id}
        value={product.product_id}
      >
        {pick(product.product_name_ar, product.product_name_en) ||
          t("Product {0}", product.product_id)}
      </option>
    ))}
  </select>

  <button
    onClick={handleAddProductPlacement}
    disabled={!selectedProductId || saving}
    style={{ width: "100%", padding: 10, cursor: "pointer" }}
  >
    {t("Place Product")}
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
                            {t("Transform")}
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
                            {t("Move")}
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
                            {t("Rotate")}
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
                        {t("Properties")}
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
                            {t("اختر عنصر من المحل لعرض خصائصه والتحكم فيه.")}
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
                                    {t("Type")}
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
                                            {t("Position")}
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
                                            {t("Rotation")}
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
                                            {t("Size")}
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
                                {t("Delete Item")}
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
                    ? t("Loading store layout...")
                    : t("Items in the store: {0}", items.length)}
            </div>

{/* Advertisement Subscription Popup */}
{adPopupVisible && (    <div
        style={{
            position: "fixed",
            bottom: "20px",
            left: "50%",
            transform: "translateX(-50%)",
            width: "calc(100% - 40px)",
            maxWidth: "650px",
            zIndex: 99999,
            background: "linear-gradient(135deg, #211438, #11111d)",
            border: "1px solid #7c3cff",
            borderRadius: "14px",
            padding: "22px",
            boxShadow: "0 10px 40px rgba(0,0,0,.65)",
            boxSizing: "border-box",
        }}
    >
        <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            flexWrap: "wrap",
            gap: "15px",
        }}>
            <div style={{ flex: 1 }}>
                <h3 style={{
                    margin: "0 0 10px",
                    color: "#d8b4fe",
                    fontSize: "19px",
                }}>
                    {t("🚀 زوّد ظهور محلك في XCity Mall!")}
                </h3>

                <p style={{
                    margin: 0,
                    color: "#d1d5db",
                    fontSize: "14px",
                    lineHeight: 1.7,
                }}>
                    {t("اشترك في باقة الإعلانات وخلي محلك يظهر لعدد أكبر من الزوار والعملاء داخل المول.")}
                </p>
            </div>
        </div>

        <div style={{
            display: "flex",
            gap: "10px",
            flexWrap: "wrap",
            marginTop: "20px",
        }}>
            <button
                type="button"
                onClick={handleAdSubscribe}
                style={{
                    flex: 1,
                    minWidth: "110px",
                    padding: "12px",
                    border: "none",
                    borderRadius: "8px",
                    background: "#7c3cff",
                    color: "#fff",
                    fontWeight: "bold",
                    cursor: "pointer",
                }}
            >
                {t("اشتراك")}
            </button>

            <button
                type="button"
                onClick={handleAdDismiss}
                style={{
                    flex: 1,
                    minWidth: "110px",
                    padding: "12px",
                    border: "1px solid #ef4444",
                    borderRadius: "8px",
                    background: "#3b1111",
                    color: "#fca5a5",
                    cursor: "pointer",
                }}
            >
                {t("إلغاء")}
            </button>

            <button
                type="button"
                onClick={handleAdLater}
                style={{
                    flex: 1,
                    minWidth: "110px",
                    padding: "12px",
                    border: "1px solid #52525b",
                    borderRadius: "8px",
                    background: "#272736",
                    color: "#e5e7eb",
                    cursor: "pointer",
                }}
            >
                {t("ليس الآن")}
            </button>
        </div>
    </div>
)}

        </div>
    );
}


