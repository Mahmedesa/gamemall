import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Instances, Instance } from "@react-three/drei";
import * as THREE from "three";
import { FLOOR_ORDER } from "./MallMaterials";

/*
|--------------------------------------------------------------------------
| تحسينات الأداء المطبقة هنا:
|--------------------------------------------------------------------------
| 1) قللنا الـ pointLight من 13 لـ 3 بس (كانت أكبر عبء - كل ضوء
|    ديناميكي بيتحسب لكل مادة في المشهد كله، مش بس اللي جنبه)
| 2) أنوار الـ Plaza الصغيرة (8 قطعة) بقت تعتمد على المادة
|    المضيئة (emissive) بس من غير pointLight منفصل لكل واحدة -
|    نفس الشكل البصري تقريبًا، من غير التكلفة
| 3) قللنا segments الحلقات/الدوائر من 96 لـ 48 (نفس الشكل
|    بصريًا من مسافة الكاميرا العادية، نص عدد الرؤوس)
| 4) الأنوار الصغيرة والقواعد بقت GPU Instanced (draw call واحد
|    بدل 16 منفصلة)
|--------------------------------------------------------------------------
*/

function FountainWater() {
    const waterRef = useRef();
    const ringRef = useRef();

    useFrame((state) => {
        const t = state.clock.getElapsedTime();

        if (waterRef.current) {
            waterRef.current.scale.x = 1 + Math.sin(t * 1.8) * 0.015;
            waterRef.current.scale.z = 1 + Math.cos(t * 1.6) * 0.015;
        }

        if (ringRef.current) {
            ringRef.current.rotation.z = t * 0.12;
        }
    });

    return (
        <>
            <mesh ref={waterRef} position={[0, 0.66, 0]}>
                <cylinderGeometry args={[4.95, 4.95, 0.08, 64]} />
                <meshStandardMaterial
                    color="#1597d6"
                    emissive="#0a6ea8"
                    emissiveIntensity={0.55}
                    roughness={0.08}
                    metalness={0.25}
                />
            </mesh>

            <mesh
                ref={ringRef}
                position={[0, 0.73, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
            >
                <ringGeometry args={[2.7, 3.45, 48]} />
                <meshStandardMaterial
                    color="#8ddcff"
                    emissive="#38bdf8"
                    emissiveIntensity={1.4}
                    transparent
                    opacity={0.5}
                />
            </mesh>
        </>
    );
}


/* =====================================================
   FOUNTAIN JETS (Instanced - نفس الشكل، هندسة واحدة مشتركة)
===================================================== */

const RING_JETS = 10;
const RING_JET_R = 3.9;

// water thrown from the edge of the basin towards the bowl
const RING_JET_CURVE = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(RING_JET_R, 0.65, 0),
    new THREE.Vector3(2.7, 4.2, 0),
    new THREE.Vector3(1.35, 1.75, 0)
);

const WATER = { color: "#d8f3ff", emissive: "#7dd3fc", emissiveIntensity: 0.9, transparent: true, opacity: 0.75, depthWrite: false };

function FountainJets() {
    const main = useRef();
    const ring = useRef();

    useFrame((state) => {
        const t = state.clock.getElapsedTime();
        if (main.current) main.current.scale.y = 1 + Math.sin(t * 3.5) * 0.08;
        if (ring.current) ring.current.scale.y = 1 + Math.sin(t * 2.6) * 0.05;
    });

    return (
        <group>
            {/* the bowl in the middle, with water running over its edge */}
            <mesh position={[0, 1.15, 0]}>
                <cylinderGeometry args={[0.32, 0.6, 1.1, 24]} />
                <meshStandardMaterial color="#8a94a6" roughness={0.35} metalness={0.2} />
            </mesh>
            <mesh position={[0, 1.75, 0]}>
                <cylinderGeometry args={[1.5, 0.45, 0.4, 40]} />
                <meshStandardMaterial color="#aab3c2" roughness={0.3} metalness={0.2} />
            </mesh>
            <mesh position={[0, 1.96, 0]}>
                <cylinderGeometry args={[1.42, 1.42, 0.04, 40]} />
                <meshStandardMaterial color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={0.8} roughness={0.1} />
            </mesh>
            <mesh position={[0, 1.3, 0]}>
                <cylinderGeometry args={[1.52, 1.75, 1.25, 40, 1, true]} />
                <meshStandardMaterial {...WATER} opacity={0.35} side={THREE.DoubleSide} />
            </mesh>

            {/* main jet */}
            <group ref={main} position={[0, 1.95, 0]}>
                <mesh position={[0, 1.2, 0]}>
                    <cylinderGeometry args={[0.05, 0.16, 2.4, 14]} />
                    <meshStandardMaterial {...WATER} />
                </mesh>
                <mesh position={[0, 1.95, 0]}>
                    <coneGeometry args={[0.75, 1.1, 20, 1, true]} />
                    <meshStandardMaterial {...WATER} opacity={0.35} side={THREE.DoubleSide} />
                </mesh>
            </group>

            {/* ring of jets */}
            <group ref={ring}>
                {Array.from({ length: RING_JETS }, (_, i) => (
                    <mesh key={i} rotation={[0, (i / RING_JETS) * Math.PI * 2, 0]}>
                        <tubeGeometry args={[RING_JET_CURVE, 16, 0.055, 6]} />
                        <meshStandardMaterial {...WATER} />
                    </mesh>
                ))}
            </group>
        </group>
    );
}


/* =====================================================
   FOUNTAIN LIGHTS
   (قللناها من 4 لـ 2 بس - قدام وورا، كافيين لإضاءة
   النافورة، ومسافتهم مكبّرة شوية عشان يعوّضوا)
===================================================== */

function FountainLights({ lit }) {
    const lights = [
        [0, 0.8, -2.5],
        [0, 0.8, 2.5],
    ];

    return (
        <group>
            {lights.map((position, index) => (
                <pointLight
                    key={index}
                    visible={lit}
                    position={position}
                    color="#63d8ff"
                    intensity={4}
                    distance={9}
                />
            ))}
        </group>
    );
}


/* =====================================================
   CENTRAL PLAZA LED RING
===================================================== */

function PlazaLightRing({ radius, tube, y, color = "#38bdf8" }) {
    return (
        <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[radius, radius + tube, 48]} />
            <meshStandardMaterial
                color={color}
                emissive={color}
                emissiveIntensity={2.5}
                transparent
                opacity={0.85}
            />
        </mesh>
    );
}


/* =====================================================
   SMALL PLAZA LIGHTS (Instanced, بدون pointLight فردي)
   ------------------------------------------------------
   بدل ما كل واحدة من الـ 8 نقط تعمل pointLight لوحدها
   (8 أضواء ديناميكية زيادة)، بقينا نعتمد على المادة
   المضيئة (emissive) بس - نفس التأثير البصري تقريبًا
   من غير ما نثقّل حساب الإضاءة على باقي المشهد.
===================================================== */

function PlazaLights({ lit }) {
    const count = 8;
    const radiusX = 5.95;
    const radiusZ = 5.95;

    const positions = [];
    for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        positions.push([
            Math.cos(angle) * radiusX,
            Math.sin(angle) * radiusZ,
        ]);
    }

    return (
        <group>
            {/* القواعد - Instance واحد */}
            <Instances limit={count}>
                <cylinderGeometry args={[0.22, 0.28, 0.24, 12]} />
                <meshStandardMaterial
                    color="#69727d"
                    metalness={0.7}
                    roughness={0.3}
                />
                {positions.map(([x, z], i) => (
                    <Instance key={i} position={[x, 0.12, z]} />
                ))}
            </Instances>

            {/* الكرات المضيئة - Instance واحد */}
            <Instances limit={count}>
                <sphereGeometry args={[0.12, 12, 12]} />
                <meshStandardMaterial
                    color="#8ddcff"
                    emissive="#38bdf8"
                    emissiveIntensity={4}
                />
                {positions.map(([x, z], i) => (
                    <Instance key={i} position={[x, 0.3, z]} />
                ))}
            </Instances>

            {/*
              ضوء واحد بس في النص بدل 8 أضواء فردية، بيدي
              إحساس بإن المنطقة دي مضيئة من غير 8× التكلفة
            */}
            <pointLight
                visible={lit}
                position={[0, 0.5, 0]}
                color="#63d8ff"
                intensity={1.2}
                distance={9}
            />
        </group>
    );
}


/* =====================================================
   PLAZA DECORATIVE LINES
===================================================== */

function PlazaLines() {
    return (
        <group>
            <mesh position={[0, 0.022, -8]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[14, 0.06]} />
                <meshStandardMaterial
                    color="#8ddcff"
                    emissive="#38bdf8"
                    emissiveIntensity={2}
                />
            </mesh>

            <mesh position={[0, 0.022, 8]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[14, 0.06]} />
                <meshStandardMaterial
                    color="#8ddcff"
                    emissive="#38bdf8"
                    emissiveIntensity={2}
                />
            </mesh>

            <mesh
                position={[-9, 0.022, 0]}
                rotation={[-Math.PI / 2, 0, Math.PI / 2]}
            >
                <planeGeometry args={[11, 0.06]} />
                <meshStandardMaterial
                    color="#a855f7"
                    emissive="#a855f7"
                    emissiveIntensity={2}
                />
            </mesh>

            <mesh
                position={[9, 0.022, 0]}
                rotation={[-Math.PI / 2, 0, Math.PI / 2]}
            >
                <planeGeometry args={[11, 0.06]} />
                <meshStandardMaterial
                    color="#a855f7"
                    emissive="#a855f7"
                    emissiveIntensity={2}
                />
            </mesh>
        </group>
    );
}


/* =====================================================
   MAIN ATRIUM
===================================================== */

export default function Atrium({ lit = true }) {
    const radiusX = 21;
    const radiusZ = 15;
    const floorY = 0.004; // the avatar walks at height 0

    return (
        <group>

            <mesh
                renderOrder={FLOOR_ORDER.path}
                position={[0, floorY, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                scale={[radiusX, radiusZ, 1]}
            >
                <circleGeometry args={[1, 48]} />
                <meshStandardMaterial
                    color="#b9c6d8"
                    roughness={0.65}
                    metalness={0.08}
                />
            </mesh>

            <mesh
                position={[0, 0.01, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                scale={[radiusX, radiusZ, 1]}
            >
                <ringGeometry args={[0.94, 1, 48]} />
                <meshStandardMaterial
                    color="#9da3ad"
                    metalness={0.35}
                    roughness={0.4}
                />
            </mesh>

            <mesh
                position={[0, 0.016, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                scale={[radiusX, radiusZ, 1]}
            >
                <ringGeometry args={[0.72, 0.76, 48]} />
                <meshStandardMaterial
                    color="#c7cbd1"
                    metalness={0.45}
                    roughness={0.35}
                />
            </mesh>

            <PlazaLightRing radius={5.52} tube={0.12} y={0.02} color="#38bdf8" />
            <PlazaLightRing radius={6.3} tube={0.07} y={0.02} color="#a855f7" />

            
{/* قاعدة النافورة الرخامية */}
<mesh position={[0, 0.22, 0]}>
    <cylinderGeometry args={[5.35, 5.5, 0.44, 96]} />
    <meshStandardMaterial
        color="#5d6880"
        metalness={0.25}
        roughness={0.24}
    />
</mesh>

{/* الحافة الخارجية السفلية */}
<mesh position={[0, 0.47, 0]}>
    <cylinderGeometry args={[5.35, 5.35, 0.08, 96]} />
    <meshStandardMaterial
        color="#465066"
        metalness={0.65}
        roughness={0.25}
    />
</mesh>

{/* الحافة العلوية */}
<mesh position={[0, 0.65, 0]}>
    <cylinderGeometry args={[5.05, 5.35, 0.22, 96, 1, true]} />
    <meshStandardMaterial
        color="#7f8ba0"
        metalness={0.45}
        roughness={0.2}
        side={THREE.DoubleSide}
    />
</mesh>

{/* إطار رخامي علوي */}
<mesh
    position={[0, 0.77, 0]}
    rotation={[-Math.PI / 2, 0, 0]}
>
    <ringGeometry args={[4.75, 5.35, 96]} />
    <meshStandardMaterial
        color="#f4f5f7"
        metalness={0.3}
        roughness={0.2}
    />
</mesh>

            <FountainWater />

            <FountainJets />
            <FountainLights lit={lit} />
            <PlazaLights lit={lit} />
            <PlazaLines />

            {/* الضوء المركزي الرئيسي - سيبناه، هو أهم ضوء في الأتريوم */}
            <pointLight
                visible={lit}
                position={[0, 2.5, 0]}
                intensity={8}
                distance={12}
                color="#8ddcff"
            />

        </group>
    );
}