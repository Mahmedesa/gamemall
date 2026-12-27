
import { Suspense, useMemo, useState } from "react";
import { Text, useGLTF } from "@react-three/drei";
import { useLoader } from "@react-three/fiber";
import SafeTexture from "./SafeTexture";
import * as THREE from "three";
import { locale, t } from "../../i18n";

// تنسيق السعر
function formatPrice(value) {
    const number = Number(value);

    if (!Number.isFinite(number)) return "0";

    return number.toLocaleString(locale(), {
        maximumFractionDigits: 2,
    });
}

// تحميل صورة المنتج وتحويلها إلى Texture
function ProductTexture({ imageUrl }) {
    const [hasError, setHasError] = useState(false);

    const fallbackImage =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

    const texture = useLoader(
        THREE.TextureLoader,
        hasError || !imageUrl ? fallbackImage : imageUrl,
        undefined,
        () => setHasError(true)
    );

    useMemo(() => {
        if (texture) {
            texture.colorSpace = THREE.SRGBColorSpace;
        }

        return texture;
    }, [texture]);

    if (hasError) {
        return <meshBasicMaterial color="#444444" />;
    }

    return <meshBasicMaterial map={texture} toneMapped={false} />;
}

function ProductModel({ modelUrl }) {
    const { scene } = useGLTF(modelUrl);

    const model = useMemo(() => {
        const clonedScene = scene.clone(true);

        const box = new THREE.Box3().setFromObject(clonedScene);
        const size = box.getSize(new THREE.Vector3());
        const maxDimension = Math.max(size.x, size.y, size.z);

        if (maxDimension > 0) {
            clonedScene.scale.multiplyScalar(0.55 / maxDimension);
        }

        const centeredBox = new THREE.Box3().setFromObject(clonedScene);
        const center = centeredBox.getCenter(new THREE.Vector3());

        clonedScene.position.x -= center.x;
        clonedScene.position.y -= centeredBox.min.y;
        clonedScene.position.z -= center.z;

        return clonedScene;
    }, [scene]);

    return (
        <primitive
            object={model}
            position={[0, -0.05, 0]}
        />
    );
}

export default function ProductDisplay({
    position = [0, 0, 0],
    rotation = [0, 0, 0],
    scale = 1,
    color = "#7c3cff",
    imageUrl = null,
    modelUrl = null,
    name = "Product",
    price = null,
    product = null,
    onSelect = null,
}) {
    const bodyMaterial = useMemo(
        () =>
            new THREE.MeshStandardMaterial({
                color,
                metalness: 0.25,
                roughness: 0.4,
            }),
        [color]
    );

    const finalPrice = Number(
        product?.final_price ?? price
    );

    const originalPrice = Number(
        product?.original_price ??
        product?.selling_price ??
        price
    );

    const hasDiscount =
        product?.has_discount === true ||
        (
            Number.isFinite(originalPrice) &&
            Number.isFinite(finalPrice) &&
            originalPrice > finalPrice
        );

    const validFinalPrice = Number.isFinite(finalPrice)
        ? finalPrice
        : null;

    const validOriginalPrice = Number.isFinite(originalPrice)
        ? originalPrice
        : null;

    const handleSelect = (event) => {
        event.stopPropagation();
        onSelect?.(product);
    };

    const handlePointerOver = (event) => {
        event.stopPropagation();
        document.body.style.cursor = "pointer";
    };

    const handlePointerOut = () => {
        document.body.style.cursor = "auto";
    };

    return (
        <group
            position={position}
            rotation={rotation}
            scale={scale}
            onClick={handleSelect}
            onPointerOver={handlePointerOver}
            onPointerOut={handlePointerOut}
        >
            {/* قاعدة عرض المنتج */}
            <mesh position={[0, 0, 0]}>
                <boxGeometry args={[0.65, 0.7, 0.4]} />
                <primitive object={bodyMaterial} attach="material" />
            </mesh>

            {/* موديل 3D أو صورة المنتج */}
            {modelUrl ? (
                <SafeTexture resetKey={modelUrl || imageUrl}>
                    <group position={[0, 0.36, 0]}>
                        <ProductModel modelUrl={modelUrl} />
                    </group>
                </SafeTexture>
            ) : imageUrl ? (
                <SafeTexture resetKey={modelUrl || imageUrl}>
                    <mesh position={[0, 0.02, 0.206]}>
                        <planeGeometry args={[0.56, 0.52]} />
                        <ProductTexture imageUrl={imageUrl} />
                    </mesh>
                </SafeTexture>
            ) : null}

            {/* اسم المنتج */}
            <Text
                position={[0, -0.43, 0.22]}
                fontSize={0.09}
                maxWidth={0.9}
                color="#ffffff"
                anchorX="center"
                anchorY="middle"
                outlineWidth={0.004}
                outlineColor="#11131c"
            >
                {t(name)}
            </Text>

            {/* الأسعار */}
            {validFinalPrice !== null && (
                <>
                    {hasDiscount ? (
                        <>
                            {/* السعر الأصلي */}
                            <Text
                                position={[0, -0.535, 0.225]}
                                fontSize={0.055}
                                color="#a1a1aa"
                                anchorX="center"
                                anchorY="middle"
                                outlineWidth={0.002}
                                outlineColor="#11131c"
                            >
                                {t("{0} EGP", formatPrice(validOriginalPrice))}
                            </Text>

                            {/* خط شطب السعر الأصلي */}
                            <mesh position={[0, -0.535, 0.23]}>
                                <boxGeometry args={[0.29, 0.008, 0.004]} />
                                <meshBasicMaterial
                                    color="#ef4444"
                                    depthTest={false}
                                />
                            </mesh>

                            {/* السعر بعد الخصم */}
                            <Text
                                position={[0, -0.65, 0.225]}
                                fontSize={0.075}
                                color="#4ade80"
                                anchorX="center"
                                anchorY="middle"
                                outlineWidth={0.003}
                                outlineColor="#11131c"
                            >
                                {t("{0} EGP", formatPrice(validFinalPrice))}
                            </Text>
                        </>
                    ) : (
                        <Text
                            position={[0, -0.56, 0.225]}
                            fontSize={0.075}
                            color="#c4b5fd"
                            anchorX="center"
                            anchorY="middle"
                            outlineWidth={0.003}
                            outlineColor="#11131c"
                        >
                            {t("{0} EGP", formatPrice(validFinalPrice))}
                        </Text>
                    )}
                </>
            )}
        </group>
    );
}
