
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import { signLed } from "./signLights";
import SafeTexture from "./SafeTexture";
import * as THREE from "three";
import api from "../../Api/axios";
import { SERVER_ROOT } from "../../Api/serverBase";

// أبعاد الحلقة
const RADIUS_X = 21.3;
const RADIUS_Z = 15.3;

const SCREEN_BOTTOM = 6.1;
const SCREEN_TOP = 7.5;

// فتحات السلالم الكهربائية
const STAIR_GAP = 0.30;

// تحديث المزامنة مع السيرفر
const SYNC_INTERVAL = 500;

// رابط ملفات الإعلانات
const getAdvertisementUrl = (mediaPath) => {
    return `${SERVER_ROOT}/${mediaPath}`;
};

function createRingGeometry() {
    const positions = [];
    const uvs = [];
    const indices = [];

    const segments = 240;

    for (let i = 0; i < segments; i++) {
        const a1 = (i / segments) * Math.PI * 2;
        const a2 = ((i + 1) / segments) * Math.PI * 2;
        const middle = (a1 + a2) / 2;

        const nearRightStairs =
            Math.abs(Math.atan2(Math.sin(middle), Math.cos(middle))) <
            STAIR_GAP;

        const nearLeftStairs =
            Math.abs(
                Math.atan2(
                    Math.sin(middle - Math.PI),
                    Math.cos(middle - Math.PI)
                )
            ) < STAIR_GAP;

        if (nearRightStairs || nearLeftStairs) continue;

        const x1 = RADIUS_X * Math.cos(a1);
        const z1 = RADIUS_Z * Math.sin(a1);

        const x2 = RADIUS_X * Math.cos(a2);
        const z2 = RADIUS_Z * Math.sin(a2);

        const vertexStart = positions.length / 3;

        positions.push(
            x1, SCREEN_BOTTOM, z1,
            x2, SCREEN_BOTTOM, z2,
            x1, SCREEN_TOP, z1,
            x2, SCREEN_TOP, z2
        );

        const u1 = (i / segments) * 12;
        const u2 = ((i + 1) / segments) * 12;

        uvs.push(
            u1, 0,
            u2, 0,
            u1, 1,
            u2, 1
        );

        indices.push(
            vertexStart, vertexStart + 2, vertexStart + 1,
            vertexStart + 2, vertexStart + 3, vertexStart + 1
        );
    }

    const geometry = new THREE.BufferGeometry();

    geometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(positions, 3)
    );

    geometry.setAttribute(
        "uv",
        new THREE.Float32BufferAttribute(uvs, 2)
    );

    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    return geometry;
}

// جسم الحلقة المشترك للصورة والفيديو

function AdvertisementRingMesh({ texture }) {
    const geometry = useMemo(() => createRingGeometry(), []);

    useEffect(() => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
        texture.anisotropy = 8;
        texture.needsUpdate = true;
    }, [texture]);

    useEffect(() => {
        return () => geometry.dispose();
    }, [geometry]);

    // the ring moves slowly, one picture in 24 seconds; the entrance screens stand still
    const moving = useMemo(() => {
        const copy = texture.clone();
        copy.colorSpace = THREE.SRGBColorSpace;
        copy.wrapS = THREE.RepeatWrapping;
        if (!copy.isVideoTexture) copy.needsUpdate = true;
        return copy;
    }, [texture]);
    useEffect(() => () => moving.dispose(), [moving]);
    useFrame(({ clock }) => {
        moving.offset.x = (clock.elapsedTime / 24) % 1;
    });

    return (
        <>
            {/* إطار مضيء لشاشتي المدخل */}
            {[-9.5, 9.5].flatMap((x) => [
                [x, 4.98, 3.74, 0.1],
                [x, 0.02, 3.74, 0.1],
                [x - 1.82, 2.5, 0.1, 5.06],
                [x + 1.82, 2.5, 0.1, 5.06],
            ].map(([bx, by, w, h]) => (
                <mesh key={`${bx}|${by}`} position={[bx, by, -44]} material={signLed("#a855f7", 3, x < 0 ? 0 : 1)}>
                    <boxGeometry args={[w, h, 0.1]} />
                </mesh>
            )))}

            {/* حلقة الإعلانات حول النافورة */}
            <mesh geometry={geometry}>
                <meshBasicMaterial
                    map={moving}
                    side={THREE.DoubleSide}
                    toneMapped={false}
                />
            </mesh>

            {/* شاشة المدخل الشمال */}
<mesh
    position={[-9.5, 2.5, -44]}
    rotation={[0, 0, 0]}
>
    <planeGeometry args={[3.5, 4.8]} />
    <meshBasicMaterial
        map={texture}
        side={THREE.DoubleSide}
        toneMapped={false}
    />
</mesh>

{/* شاشة المدخل اليمين */}
<mesh
    position={[9.5, 2.5, -44]}
    rotation={[0, 0, 0]}
>
    <planeGeometry args={[3.5, 4.8]} />
    <meshBasicMaterial
        map={texture}
        side={THREE.DoubleSide}
        toneMapped={false}
    />
</mesh>
        </>
    );
}


// عرض إعلان الصورة
function ImageAdvertisement({ advertisement }) {
    const imageUrl = getAdvertisementUrl(advertisement.media_path);

    const texture = useLoader(THREE.TextureLoader, imageUrl);

    return <AdvertisementRingMesh texture={texture} />;
}

// عرض إعلان الفيديو
function VideoAdvertisement({ advertisement, position }) {
    const [videoTexture, setVideoTexture] = useState(null);
    const videoRef = useRef(null);

    const videoUrl = getAdvertisementUrl(advertisement.media_path);

    useEffect(() => {
        const video = document.createElement("video");

        videoRef.current = video;

        video.src = videoUrl;
        video.crossOrigin = "anonymous";
        video.loop = true;
        video.muted = true;
        video.playsInline = true;
        video.autoplay = true;
        video.preload = "auto";

        const texture = new THREE.VideoTexture(video);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = false;

        setVideoTexture(texture);

        const handleLoadedMetadata = () => {
            const duration = video.duration;

            if (Number.isFinite(duration) && duration > 0) {
                video.currentTime = Math.min(position, duration - 0.05);
            }

            video.play().catch((error) => {
                console.warn("Advertisement video autoplay:", error);
            });
        };

        video.addEventListener("loadedmetadata", handleLoadedMetadata);

        video.load();

        return () => {
            video.removeEventListener(
                "loadedmetadata",
                handleLoadedMetadata
            );

            video.pause();
            video.removeAttribute("src");
            video.load();

            texture.dispose();
            videoRef.current = null;
        };
    }, [videoUrl]);

    // تصحيح موضع الفيديو حسب توقيت السيرفر
    useEffect(() => {
        const video = videoRef.current;

        if (!video || video.readyState < 1) return;

        if (
            Number.isFinite(video.duration) &&
            video.duration > 0
        ) {
            const targetPosition = Math.min(
                position,
                video.duration - 0.05
            );

            const difference = Math.abs(
                video.currentTime - targetPosition
            );

            // نصحح التوقيت فقط لو الفرق ملحوظ
            if (difference > 0.75) {
                video.currentTime = targetPosition;
            }
        }

        if (video.paused) {
            video.play().catch(() => {});
        }
    }, [position]);

    if (!videoTexture) return null;

    return <AdvertisementRingMesh texture={videoTexture} />;
}

export default function MallAdvertisements() {
    const [playback, setPlayback] = useState(null);

    useEffect(() => {
        let mounted = true;
        let requestInProgress = false;

        const fetchPlayback = async () => {
            if (requestInProgress) return;

            requestInProgress = true;

            try {
                const response = await api.get(
                    "/api/mall/advertisements/playback"
                );

                if (mounted && response.data?.success) {
                    setPlayback(response.data.data);
                }
            } catch (error) {
                console.error(
                    "Mall advertisement playback error:",
                    error.response?.data || error.message
                );
            } finally {
                requestInProgress = false;
            }
        };

        fetchPlayback();

        const interval = setInterval(
            fetchPlayback,
            SYNC_INTERVAL
        );

        return () => {
            mounted = false;
            clearInterval(interval);
        };
    }, []);

    const advertisement = playback?.advertisement;

    if (!advertisement) return null;

    const position = Number(playback.position || 0);

    if (advertisement.media_type === "IMAGE") {
        return (
            <SafeTexture key={advertisement.advertisement_id}>
                <ImageAdvertisement advertisement={advertisement} />
            </SafeTexture>
        );
    }

    if (advertisement.media_type === "VIDEO") {
        return (
            <VideoAdvertisement
                key={advertisement.advertisement_id}
                advertisement={advertisement}
                position={position}
            />
        );
    }

    return null;
}
