import { Text, useTexture } from "@react-three/drei";
import SafeTexture from "./SafeTexture";
import { mallMaterials } from "./MallMaterials";




/*
|--------------------------------------------------------------------------
| تحسين الأداء والديناميكية:
|--------------------------------------------------------------------------
| تم إضافة دعم storeStatus و storeName لتغيير ألوان إضاءة الـ LED
| والنصوص ديناميكيًا حسب حالة المحل (متاح / محجوز / غير نشط).
|--------------------------------------------------------------------------
*/

// دالة لتحديد الألوان والإضاءة بناءً على حالة المحل
const getStatusTheme = (status) => {
    switch (status) {
        case "AVAILABLE":
            return {
                statusColor: "#10b981", // أخضر للمتاح
                signLed: "#10b981",
                doorLed: "#34d399",
                opacity: 0.15,
            };
        case "OCCUPIED":
            return {
                statusColor: "#3b82f6", // أزرق للمشغول / المحجوز
                signLed: "#7c3cff",
                doorLed: "#8ddcff",
                opacity: 0.25,
            };
        case "INACTIVE":
        default:
            return {
                statusColor: "#6b7280", // رمادي لغير النشط
                signLed: "#4b5563",
                doorLed: "#6b7280",
                opacity: 0.05,
            };
    }
};

export default function Store3D({
    id,
    storeName,
    shopLogo,
    storeStatus = "AVAILABLE",
    storeRating = { average_rating: 0, reviews_count: 0 },
    position = [0, 0, 0],
    rotation = 0,
    width = 6,
    depth = 10,
    height = 5.5,
}) {
    const theme = getStatusTheme(storeStatus);
    const displayName = storeName || id; // استخدام اسم المحل إن وجد، وإلا رمز المحل
    const averageRating = Number(storeRating?.average_rating) || 0;
const reviewsCount = Number(storeRating?.reviews_count) || 0;
    const signWidth = Math.min(width * 0.8, 7);
    const entranceWidth = Math.min(width * 0.32, 2.4);

    function StoreLogo({ url, position, width = 0.8, height = 0.45 }) {
    const texture = useTexture(url);

    return (
        <mesh position={position}>
            <planeGeometry args={[width, height]} />
            <meshBasicMaterial
                map={texture}
                transparent
                toneMapped={false}
            />
        </mesh>
    );
}

    return (
        <group position={position} rotation={[0, rotation, 0]}>

            {/* STORE BODY */}
            <mesh position={[0, height / 2, 0]} material={mallMaterials.storeBody}>
                <boxGeometry args={[width, height, depth]} />
            </mesh>

            {/* GLASS FRONT */}
            <mesh position={[0, height / 2, depth / 2 + 0.03]} material={mallMaterials.storeGlass}>
                <boxGeometry args={[width * 0.82, height * 0.78, 0.08]} />
            </mesh>

            {/* Interior light panel */}
            <mesh position={[0, height * 0.58, depth / 2 - 0.08]}>
                <boxGeometry args={[width * 0.68, height * 0.55, 0.05]} />
                <meshStandardMaterial
                    color={theme.doorLed}
                    emissive={theme.doorLed}
                    emissiveIntensity={0.8}
                    transparent
                    opacity={theme.opacity}
                />
            </mesh>

            {/* ENTRANCE */}
            <mesh position={[0, height * 0.39, depth / 2 + 0.09]} material={mallMaterials.darkMetal}>
                <boxGeometry args={[entranceWidth, height * 0.78, 0.1]} />
            </mesh>

            {/* DOOR LED */}
            <mesh position={[-entranceWidth / 2 - 0.05, height * 0.39, depth / 2 + 0.16]}>
                <boxGeometry args={[0.06, height * 0.72, 0.06]} />
                <meshStandardMaterial color={theme.doorLed} emissive={theme.doorLed} emissiveIntensity={2.5} />
            </mesh>

            <mesh position={[entranceWidth / 2 + 0.05, height * 0.39, depth / 2 + 0.16]}>
                <boxGeometry args={[0.06, height * 0.72, 0.06]} />
                <meshStandardMaterial color={theme.doorLed} emissive={theme.doorLed} emissiveIntensity={2.5} />
            </mesh>

            {/* STORE SIGN BODY */}
            <mesh position={[0, height * 0.9, depth / 2 + 0.12]} material={mallMaterials.storeFrame}>
                <boxGeometry args={[signWidth, 0.65, 0.15]} />
            </mesh>

            {/* TOP LED */}
            <mesh position={[0, height * 0.9 + 0.36, depth / 2 + 0.2]}>
                <boxGeometry args={[signWidth + 0.08, 0.08, 0.08]} />
                <meshStandardMaterial color={theme.signLed} emissive={theme.signLed} emissiveIntensity={4} />
            </mesh>

            {/* STORE NAME / NEON */}
           {/* Store Logo */}
{shopLogo && (
    <SafeTexture resetKey={shopLogo}>
    <StoreLogo
        url={shopLogo}
        position={[-signWidth * 0.25, height * 0.9, depth / 2 + 0.23]}
        width={0.8}
        height={0.5}
    />
    </SafeTexture>
)}

{/* Store Name */}
<Text
    position={[signWidth * 0.16, height * 0.9, depth / 2 + 0.23]}
    fontSize={0.3}
    maxWidth={signWidth * 0.55}
    color="#ffffff"
    anchorX="center"
    anchorY="middle"
    outlineWidth={0.02}
    outlineColor={theme.statusColor}
>
    {displayName}
</Text>

            {/* STORE RATING */}
{storeRating.reviews_count > 0 && (
    <Text
        position={[0, height * 0.9 - 0.48, depth / 2 + 0.23]}
        fontSize={0.2}
        color="#FFD700"
        anchorX="center"
        anchorY="middle"
    >
        {`★ ${Number(storeRating.average_rating).toFixed(1)} (${storeRating.reviews_count})`}
    </Text>
)}

            {/* BOTTOM LED */}
            <mesh position={[0, 0.18, depth / 2 + 0.17]}>
                <boxGeometry args={[width * 0.76, 0.08, 0.08]} />
                <meshStandardMaterial color={theme.doorLed} emissive={theme.doorLed} emissiveIntensity={3} />
            </mesh>

            {/* SIDE LED ACCENTS */}
            <mesh position={[-(width * 0.41), height * 0.5, depth / 2 + 0.15]}>
                <boxGeometry args={[0.06, height * 0.68, 0.06]} />
                <meshStandardMaterial color={theme.signLed} emissive={theme.signLed} emissiveIntensity={2} />
            </mesh>

            <mesh position={[width * 0.41, height * 0.5, depth / 2 + 0.15]}>
                <boxGeometry args={[0.06, height * 0.68, 0.06]} />
                <meshStandardMaterial color={theme.signLed} emissive={theme.signLed} emissiveIntensity={2} />
            </mesh>

            {/* STORE FLOOR */}
            <mesh position={[0, 0.05, 0]} material={mallMaterials.storeBase}>
                <boxGeometry args={[width + 0.15, 0.1, depth + 0.15]} />
            </mesh>

        </group>
    );
}