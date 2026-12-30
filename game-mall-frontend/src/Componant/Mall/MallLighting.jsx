import { useEffect, useMemo, useState, useRef } from "react";
import { useThree, useFrame } from "@react-three/fiber";
import * as THREE from "three";

function getSkySettings(hour) {
    const keyframes = [
        { time: 0, sky: "#080d20", fog: "#080d20", ambient: "#8b9bc9", intensity: 0.35 },
        { time: 5, sky: "#252c55", fog: "#252c55", ambient: "#b0a0d0", intensity: 0.6 },
        { time: 7, sky: "#f4a46b", fog: "#e9a77e", ambient: "#ffe0b5", intensity: 1.1 },
        { time: 10, sky: "#75c9f5", fog: "#a9dff5", ambient: "#ffffff", intensity: 1.5 },
{ time: 14, sky: "#4da9e8", fog: "#91cbea", ambient: "#ffffff", intensity: 1.6 },
{ time: 16, sky: "#75c9f5", fog: "#a9dff5", ambient: "#ffffff", intensity: 1.6 },
{ time: 17, sky: "#f5a06b", fog: "#d98c83", ambient: "#ffd0a0", intensity: 1.1 },
        { time: 19, sky: "#34345e", fog: "#34345e", ambient: "#b0a0d0", intensity: 0.65 },
        { time: 21, sky: "#10172f", fog: "#10172f", ambient: "#9aa8d8", intensity: 0.4 },
        { time: 24, sky: "#080d20", fog: "#080d20", ambient: "#8b9bc9", intensity: 0.35 },
    ];

    let index = keyframes.findIndex((item) => item.time > hour);

    if (index === -1) index = keyframes.length - 1;

    const from = keyframes[index - 1];
    const to = keyframes[index];

    const factor = THREE.MathUtils.clamp(
        (hour - from.time) / (to.time - from.time),
        0,
        1
    );

    return {
        sky: new THREE.Color(from.sky).lerp(new THREE.Color(to.sky), factor),
        fog: new THREE.Color(from.fog).lerp(new THREE.Color(to.fog), factor),
        ambient: new THREE.Color(from.ambient).lerp(new THREE.Color(to.ambient), factor),
        intensity: THREE.MathUtils.lerp(from.intensity, to.intensity, factor),
    };
}



function SunAndMoon({ hour }) {
    const sunAngle = ((hour - 6) / 24) * Math.PI * 2;

    const x = Math.cos(sunAngle) * 65;
    const y = 15 + Math.sin(sunAngle) * 45;

    const sunPosition = [x, y, -35];
    const moonPosition = [
        -x,
        15 + Math.abs(Math.sin(sunAngle)) * 40,
        -35
    ];

    const isDay = hour >= 6 && hour < 18;

    // إنشاء خامة الهالة الضوئية
    const glowTexture = useMemo(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 128;
        canvas.height = 128;

        const ctx = canvas.getContext("2d");

        const gradient = ctx.createRadialGradient(
            64, 64, 2,
            64, 64, 64
        );

        gradient.addColorStop(0, "rgba(255,255,255,1)");
        gradient.addColorStop(0.15, "rgba(255,255,255,0.8)");
        gradient.addColorStop(0.4, "rgba(255,255,255,0.25)");
        gradient.addColorStop(1, "rgba(255,255,255,0)");

        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 128, 128);

        return new THREE.CanvasTexture(canvas);
    }, []);

    return (
        <group>
            {/* SUN */}
            {isDay && (
                <group position={sunPosition}>
                    {/* Sun Glow */}
                    <sprite scale={[30, 30, 1]}>
                        <spriteMaterial
                            map={glowTexture}
                            color="#ffb347"
                            transparent
                            opacity={0.75}
                            blending={THREE.AdditiveBlending}
                            depthWrite={false}
                            toneMapped={false}
                        />
                    </sprite>

                    {/* Sun Core */}
                    <mesh>
                        <sphereGeometry args={[5, 32, 32]} />
                        <meshBasicMaterial
                            color="#fff2b0"
                            toneMapped={false}
                        />
                    </mesh>
                </group>
            )}

            {/* MOON */}
            {!isDay && (
                <group position={moonPosition}>
                    {/* Moon Glow */}
                    <sprite scale={[22, 22, 1]}>
                        <spriteMaterial
                            map={glowTexture}
                            color="#9ebfff"
                            transparent
                            opacity={0.55}
                            blending={THREE.AdditiveBlending}
                            depthWrite={false}
                            toneMapped={false}
                        />
                    </sprite>

                    {/* Moon Core */}
                    <mesh>
                        <sphereGeometry args={[3.5, 32, 32]} />
                        <meshBasicMaterial
                            color="#f0f4ff"
                            toneMapped={false}
                        />
                    </mesh>
                </group>
            )}
        </group>
    );
}

function NightStars({ hour }) {
    const starsRef = useRef();
    const materialRef = useRef();

    const starCount = 500;

    const positions = useMemo(() => {
        const points = [];

        for (let i = 0; i < starCount; i++) {
            const theta = Math.random() * Math.PI * 2;
            const radius = 100 + Math.random() * 60;
            const height = 35 + Math.random() * 75;

            points.push(
                Math.cos(theta) * radius,
                height,
                Math.sin(theta) * radius
            );
        }

        return new Float32Array(points);
    }, []);

    const starTexture = useMemo(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 64;
        canvas.height = 64;

        const ctx = canvas.getContext("2d");

        const gradient = ctx.createRadialGradient(
            32, 32, 0,
            32, 32, 32
        );

        gradient.addColorStop(0, "rgba(255,255,255,1)");
        gradient.addColorStop(0.2, "rgba(255,255,255,0.9)");
        gradient.addColorStop(0.5, "rgba(255,255,255,0.25)");
        gradient.addColorStop(1, "rgba(255,255,255,0)");

        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 64, 64);

        return new THREE.CanvasTexture(canvas);
    }, []);

    const nightOpacity =
        hour >= 18
            ? THREE.MathUtils.smoothstep(hour, 18, 20)
            : hour < 6
                ? 1 - THREE.MathUtils.smoothstep(hour, 4, 6)
                : 0;

    useFrame(({ clock }) => {
        if (!materialRef.current) return;

        const twinkle =
            0.85 + Math.sin(clock.elapsedTime * 1.5) * 0.15;

        materialRef.current.opacity = nightOpacity * twinkle;
    });

    return (
        <points ref={starsRef}>
            <bufferGeometry>
                <bufferAttribute
                    attach="attributes-position"
                    count={starCount}
                    array={positions}
                    itemSize={3}
                />
            </bufferGeometry>

            <pointsMaterial
                ref={materialRef}
                map={starTexture}
                color="#ffffff"
                size={2}
                transparent
                opacity={nightOpacity}
                sizeAttenuation
                depthWrite={false}
                blending={THREE.AdditiveBlending}
            />
        </points>
    );
}


// The lights used to be mounted twice; one set at twice the strength looks the same at half the cost.
const STRENGTH = 2;

export default function MallLighting() {
    const { scene } = useThree();

    const [hour, setHour] = useState(() => {
        const now = new Date();
        return now.getHours() + now.getMinutes() / 60;
    });

    const skySettings = useMemo(() => getSkySettings(hour), [hour]);

    useEffect(() => {
        const timer = setInterval(() => {
            const now = new Date();
            setHour(now.getHours() + now.getMinutes() / 60);
        }, 10000);

        return () => clearInterval(timer);
    }, []);

    useEffect(() => {
        scene.background = skySettings.sky.clone();

        if (scene.fog) {
            scene.fog.color.copy(skySettings.fog);
        } else {
            scene.fog = new THREE.Fog(skySettings.fog, 100, 190);
        }

        return () => {
            scene.fog = null;
        };
    }, [scene, skySettings]);


    
return (
    <group>
        <SunAndMoon hour={hour} />
        <NightStars hour={hour} />
        {/* General Ambient Light */}
        <ambientLight
            intensity={skySettings.intensity * STRENGTH}
            color={skySettings.ambient}
        />

        {/* Sky and Ground Light */}
        <hemisphereLight
            skyColor={skySettings.sky}
            groundColor="#201035"
            intensity={(0.8 + skySettings.intensity * 0.35) * STRENGTH}
        />

        {/* Dynamic Sun Light */}
        <directionalLight
            position={[
                Math.cos((hour / 24) * Math.PI * 2) * 60,
                Math.max(8, Math.sin((hour / 24) * Math.PI * 2) * 45),
                20
            ]}
            intensity={skySettings.intensity * 1.3 * STRENGTH}
            color={skySettings.ambient}
        />

        {/* 1. Entrance Lighting */}
        <pointLight
            position={[0, 8, -45]}
            intensity={30 * STRENGTH}
            distance={80}
            decay={2}
            color="#8ddcff"
        />

        {/* 2. Central Atrium & Fountain Glow */}
        <pointLight
            position={[0, 6, 0]}
            intensity={25 * STRENGTH}
            distance={50}
            decay={2}
            color="#38bdf8"
        />

        {/* 3. Left Wing Light */}
        <pointLight
            position={[-30, 8, 0]}
            intensity={22 * STRENGTH}
            distance={60}
            decay={2}
            color="#8ddcff"
        />

        {/* 4. Right Wing Light */}
        <pointLight
            position={[30, 8, 0]}
            intensity={22 * STRENGTH}
            distance={60}
            decay={2}
            color="#8ddcff"
        />

        {/* 5. Back Mall Ambient Light */}
        <pointLight
            position={[0, 8, 40]}
            intensity={20 * STRENGTH}
            distance={60}
            decay={2}
            color="#a855f7"
        />
    </group>
);
}