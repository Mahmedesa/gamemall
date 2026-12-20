
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

function createCloudTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 256;

    const ctx = canvas.getContext("2d");

    const puffs = [
        [65, 145, 75, 0.32],
        [115, 115, 90, 0.38],
        [185, 125, 100, 0.42],
        [250, 105, 90, 0.38],
        [320, 125, 105, 0.40],
        [395, 140, 85, 0.34],
        [455, 120, 65, 0.28],
        [150, 175, 95, 0.24],
        [275, 175, 105, 0.26],
        [370, 175, 85, 0.22],
    ];

    puffs.forEach(([x, y, radius, opacity]) => {
        const gradient = ctx.createRadialGradient(
            x, y, radius * 0.05,
            x, y, radius
        );

        gradient.addColorStop(0, `rgba(255,255,255,${opacity})`);
        gradient.addColorStop(0.35, `rgba(255,255,255,${opacity * 0.8})`);
        gradient.addColorStop(0.7, `rgba(255,255,255,${opacity * 0.3})`);
        gradient.addColorStop(1, "rgba(255,255,255,0)");

        ctx.fillStyle = gradient;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    });

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    return texture;
}

function getCloudTint(hour) {
    const colors = [
        { hour: 0, color: "#7184b5" },
        { hour: 5, color: "#a4a9c7" },
        { hour: 7, color: "#ffd0a6" },
        { hour: 10, color: "#ffffff" },
        { hour: 16, color: "#ffffff" },
        { hour: 18, color: "#ffc19a" },
        { hour: 20, color: "#8994c2" },
        { hour: 24, color: "#7184b5" },
    ];

    for (let i = 0; i < colors.length - 1; i++) {
        const current = colors[i];
        const next = colors[i + 1];

        if (hour >= current.hour && hour <= next.hour) {
            const progress =
                (hour - current.hour) /
                (next.hour - current.hour);

            return new THREE.Color(current.color).lerp(
                new THREE.Color(next.color),
                progress
            );
        }
    }

    return new THREE.Color("#7184b5");
}


function getCloudOpacity(hour) {
    // زيادة بسيطة في الإضاءة وقت الشروق والغروب
    if ((hour >= 6 && hour <= 8) || (hour >= 16.5 && hour <= 19)) {
        return 1.15;
    }

    // إضاءة النهار
    if (hour >= 9 && hour < 16.5) {
        return 1;
    }

    // إضاءة الليل
    return 0.75;
}

export default function RealisticClouds() {
    const cloudsRef = useRef([]);
    const [hour, setHour] = useState(() => {
        const now = new Date();
        return now.getHours() + now.getMinutes() / 60;
    });

    const texture = useMemo(() => createCloudTexture(), []);

    const cloudColor = useMemo(
        () => getCloudTint(hour),
        [hour]
    );
    
    const cloudBrightness = getCloudOpacity(hour);

    useEffect(() => {
        const updateTime = () => {
            const now = new Date();
            setHour(now.getHours() + now.getMinutes() / 60);
        };

        const interval = setInterval(updateTime, 10000);

        return () => clearInterval(interval);
    }, []);

    useFrame((state, delta) => {
    const time = state.clock.elapsedTime;

    cloudsRef.current.forEach((cloud, index) => {
        if (!cloud) return;

        const speeds = [0.8, 0.45, -0.3, 0.6];
        const speed = speeds[index];

        cloud.position.x += delta * speed;

        // حركة جانبية هادئة
        cloud.position.y +=
            Math.sin(time * 0.25 + index * 2) * delta * 0.25;

        // إعادة السحابة عند خروجها من المشهد
        if (cloud.position.x > 150) {
            cloud.position.x = -150;
        } else if (cloud.position.x < -150) {
            cloud.position.x = 150;
        }
    });
});

    return (
    <>
        <group ref={(el) => (cloudsRef.current[0] = el)}>
            <sprite position={[-50, 72, -85]} scale={[65, 28, 1]}>
                <spriteMaterial map={texture} color={cloudColor} transparent opacity={0.75* cloudBrightness} depthWrite={false} />
            </sprite>
        </group>

        <group ref={(el) => (cloudsRef.current[1] = el)}>
            <sprite position={[25, 85, -105]} scale={[85, 32, 1]}>
                <spriteMaterial map={texture} color={cloudColor} transparent opacity={0.6* cloudBrightness} depthWrite={false} />
            </sprite>
        </group>

        <group ref={(el) => (cloudsRef.current[2] = el)}>
            <sprite position={[-20, 78, 90]} scale={[75, 26, 1]}>
                <spriteMaterial map={texture} color={cloudColor} transparent opacity={0.5* cloudBrightness} depthWrite={false} />
            </sprite>
        </group>

        <group ref={(el) => (cloudsRef.current[3] = el)}>
            <sprite position={[75, 95, 35]} scale={[70, 25, 1]}>
                <spriteMaterial map={texture} color={cloudColor} transparent opacity={0.55* cloudBrightness} depthWrite={false} />
            </sprite>
        </group>
    </>
);
}
