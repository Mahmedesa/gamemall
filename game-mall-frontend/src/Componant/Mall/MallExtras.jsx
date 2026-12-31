import { useMemo, useRef } from "react";
import { Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { GATE, WC } from "./mallPlan";
import { t } from "../../i18n";

// the camera goes through thin things instead of jumping closer to the avatar
const noHit = () => null;

/* --------------------------------- toilets --------------------------------- */

const DOOR = { width: 1.9, height: 3 };

/** The usual sign for men (trousers) or women (skirt), made of three shapes. */
function Person({ woman }) {
    const skirt = useMemo(() => {
        const s = new THREE.Shape();
        s.moveTo(0, 0.34);
        s.lineTo(0.3, -0.3);
        s.lineTo(-0.3, -0.3);
        s.closePath();
        return s;
    }, []);
    const white = <meshBasicMaterial color="#ffffff" />;
    return (
        <group>
            <mesh position={[0, 0.5, 0]}><circleGeometry args={[0.13, 24]} />{white}</mesh>
            {woman
                ? <mesh><shapeGeometry args={[skirt]} />{white}</mesh>
                : <mesh position={[0, 0.02, 0]}><planeGeometry args={[0.38, 0.64]} />{white}</mesh>}
            {[-0.09, 0.09].map((x) => (
                <mesh key={x} position={[x, -0.48, 0]}><planeGeometry args={[0.12, 0.42]} />{white}</mesh>
            ))}
        </group>
    );
}

export function Toilets() {
    const { width, height, depth } = WC;
    const front = depth / 2;
    return (
        <group position={WC.position} rotation={[0, WC.rotation, 0]}>
            <mesh position={[0, height / 2, 0]}>
                <boxGeometry args={[width, height, depth]} />
                <meshStandardMaterial color="#d9e6ea" roughness={0.5} />
            </mesh>
            {/* tiles up to the height of the doors */}
            <mesh position={[0, DOOR.height / 2, front + 0.02]}>
                <planeGeometry args={[width - 0.3, DOOR.height]} />
                <meshStandardMaterial color="#5fa8b8" roughness={0.35} />
            </mesh>
            {[1, 2].map((i) => (
                <mesh key={i} position={[0, i, front + 0.03]}>
                    <planeGeometry args={[width - 0.3, 0.03]} />
                    <meshStandardMaterial color="#d9e6ea" />
                </mesh>
            ))}
            {[[-2.4, false, "#1d4ed8", t("رجال")], [2.4, true, "#be185d", t("سيدات")]].map(([x, woman, color, label]) => (
                <group key={x} position={[x, 0, front]}>
                    <mesh position={[0, DOOR.height / 2, 0.05]}>
                        <boxGeometry args={[DOOR.width + 0.24, DOOR.height + 0.12, 0.1]} />
                        <meshStandardMaterial color="#e5e7eb" metalness={0.4} roughness={0.35} />
                    </mesh>
                    <mesh position={[0, DOOR.height / 2, 0.09]}>
                        <boxGeometry args={[DOOR.width, DOOR.height, 0.08]} />
                        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.35} roughness={0.4} />
                    </mesh>
                    <mesh position={[woman ? -0.75 : 0.75, 1.35, 0.17]}>
                        <boxGeometry args={[0.07, 0.4, 0.07]} />
                        <meshStandardMaterial color="#f8fafc" metalness={0.7} roughness={0.25} />
                    </mesh>
                    <group position={[0, 1.95, 0.14]}><Person woman={woman} /></group>
                    <Text position={[0, 0.85, 0.14]} fontSize={0.34} color="#ffffff" anchorX="center" anchorY="middle">{label}</Text>
                </group>
            ))}
            {/* a pillar between the two doors */}
            <mesh position={[0, 1.55, front + 0.05]}>
                <boxGeometry args={[0.3, 3.1, 0.1]} />
                <meshStandardMaterial color="#e5e7eb" roughness={0.4} />
            </mesh>
            <mesh position={[0, 3.95, front + 0.1]}>
                <boxGeometry args={[4.4, 1.2, 0.2]} />
                <meshStandardMaterial color="#0e7490" emissive="#0891b2" emissiveIntensity={0.7} />
            </mesh>
            <Text position={[0, 4.12, front + 0.22]} fontSize={0.72} color="#ffffff" anchorX="center" anchorY="middle">WC</Text>
            <Text position={[0, 3.58, front + 0.22]} fontSize={0.27} color="#ffffff" anchorX="center" anchorY="middle">{t("دورات المياه")}</Text>
        </group>
    );
}

/* ------------------------------ security gate ------------------------------ */

const BLUE = new THREE.Color("#38bdf8");
const GREEN = new THREE.Color("#22c55e");

export function SecurityGate({ avatarMeshRef, others = [] }) {
    const lamp = useMemo(() => new THREE.MeshStandardMaterial({ color: "#38bdf8", emissive: "#38bdf8", emissiveIntensity: 2.5 }), []);
    const beam = useRef(null);
    const span = GATE.posts[3] + GATE.hx;

    useFrame(({ clock, camera }) => {
        const near = (p) => p && Math.abs(p.x) < 5.8 && Math.abs(p.z - GATE.z) < 1.8 && p.y < 3;
        const busy = near(avatarMeshRef.current?.position) || others.some((o) => near(o));
        const target = busy ? GREEN : BLUE;
        lamp.color.lerp(target, 0.12);
        lamp.emissive.copy(lamp.color);
        // a scan line going slowly up and down
        if (beam.current) {
            beam.current.position.y = 1.25 + Math.sin(clock.elapsedTime * 1.2) * 0.95;
            // right in front of the camera it is a bar across the picture
            beam.current.visible = !(Math.abs(camera.position.z - GATE.z) < 3 && Math.abs(camera.position.x) < 5.8);
        }
    });

    return (
        <group position={[0, 0, GATE.z]}>
            {GATE.posts.map((x) => (
                <group key={x} position={[x, 0, 0]}>
                    <mesh position={[0, GATE.height / 2, 0]} raycast={noHit}>
                        <boxGeometry args={[GATE.hx * 2, GATE.height, GATE.hz * 2]} />
                        <meshStandardMaterial color="#dfe4ec" metalness={0.35} roughness={0.35} />
                    </mesh>
                    {[-1, 1].map((s) => (
                        <mesh key={s} position={[0, GATE.height / 2, s * (GATE.hz + 0.01)]} material={lamp} raycast={noHit}>
                            <boxGeometry args={[0.09, GATE.height - 0.3, 0.03]} />
                        </mesh>
                    ))}
                </group>
            ))}
            <group ref={beam}>
                {[-3.3, 0, 3.3].map((x) => (
                    <mesh key={x} position={[x, 0, 0]} raycast={noHit}>
                        <boxGeometry args={[3, 0.02, 0.02]} />
                        <meshBasicMaterial color="#7dd3fc" transparent opacity={0.55} depthWrite={false} />
                    </mesh>
                ))}
            </group>
            <mesh position={[0, GATE.height + 0.2, 0]} raycast={noHit}>
                <boxGeometry args={[span * 2, 0.4, GATE.hz * 2]} />
                <meshStandardMaterial color="#1f2937" metalness={0.5} roughness={0.35} />
            </mesh>
            {[-1, 1].map((s) => (
                <group key={s} position={[0, GATE.height + 0.2, s * (GATE.hz + 0.01)]} rotation={[0, s > 0 ? 0 : Math.PI, 0]}>
                    <mesh position={[0, -0.17, 0]} material={lamp} raycast={noHit}><boxGeometry args={[span * 2, 0.05, 0.02]} /></mesh>
                    <Text position={[0, 0.03, 0.02]} fontSize={0.27} color="#ffffff" anchorX="center" anchorY="middle">{t("بوابة الأمان")}</Text>
                </group>
            ))}
            {/* closed on both sides of the gate */}
            {[-1, 1].map((s) => (
                <mesh key={s} position={[s * (span + 0.65), 0.75, 0]} raycast={noHit}>
                    <boxGeometry args={[1.3, 1.5, 0.06]} />
                    <meshStandardMaterial color="#8fd0f5" transparent opacity={0.4} depthWrite={false} />
                </mesh>
            ))}
        </group>
    );
}
