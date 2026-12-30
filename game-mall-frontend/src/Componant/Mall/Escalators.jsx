import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { ESCALATOR, ESCALATORS, UPPER_Y } from "./mallPlan";

const RUN = ESCALATOR.topX - ESCALATOR.footX;
const RISE = UPPER_Y;
const SLOPE = Math.hypot(RUN, RISE);
const ANGLE = -Math.atan2(RISE, RUN);
const STEPS = 26;
const WIDTH = ESCALATOR.width;

function EscalatorSteps() {
    const meshRef = useRef();
    const dummy = useMemo(() => new THREE.Object3D(), []);

    useEffect(() => {
        if (!meshRef.current) return;
        const stepRise = RISE / STEPS;
        for (let i = 0; i < STEPS; i++) {
            // the middle of each tread lies on the line the avatar rides along
            dummy.position.set(0, (i + 0.5) * stepRise - 0.15, ((i + 0.5) * RUN) / STEPS);
            dummy.updateMatrix();
            meshRef.current.setMatrixAt(i, dummy.matrix);
        }
        meshRef.current.instanceMatrix.needsUpdate = true;
        meshRef.current.computeBoundingSphere();
    }, [dummy]);

    return (
        <instancedMesh ref={meshRef} args={[null, null, STEPS]}>
            <boxGeometry args={[WIDTH - 0.1, 0.3, RUN / STEPS + 0.02]} />
            <meshStandardMaterial color="#9aa3b0" metalness={0.5} roughness={0.35} />
        </instancedMesh>
    );
}

/** Local axes: the foot is at the origin and the stairs climb towards +z. */
function Escalator({ position, rotation }) {
    const posts = Array.from({ length: 6 }, (_, i) => -SLOPE / 2 + (i * SLOPE) / 5);

    return (
        <group position={position} rotation={[0, rotation, 0]}>
            <EscalatorSteps />

            {/* everything that lies along the slope */}
            <group position={[0, RISE / 2, RUN / 2]} rotation={[ANGLE, 0, 0]}>
                <mesh position={[0, -0.5, 0]}>
                    <boxGeometry args={[WIDTH + 0.3, 0.5, SLOPE]} />
                    <meshStandardMaterial color="#252b36" metalness={0.6} roughness={0.35} />
                </mesh>

                {[-1, 1].map((side) => {
                    const x = side * (WIDTH / 2 + 0.06);
                    return (
                        <group key={side}>
                            <mesh position={[x, -0.05, 0]}>
                                <boxGeometry args={[0.18, 0.5, SLOPE]} />
                                <meshStandardMaterial color="#525c6c" metalness={0.6} roughness={0.3} />
                            </mesh>
                            <mesh position={[x, 0.6, 0]}>
                                <boxGeometry args={[0.05, 0.85, SLOPE]} />
                                <meshStandardMaterial
                                    color="#8fd0f5"
                                    transparent
                                    opacity={0.42}
                                    roughness={0.08}
                                    metalness={0.2}
                                    depthWrite={false}
                                />
                            </mesh>
                            {posts.map((z) => (
                                <mesh key={z} position={[x, 0.6, z]}>
                                    <boxGeometry args={[0.07, 0.85, 0.07]} />
                                    <meshStandardMaterial color="#c3cad4" metalness={0.6} roughness={0.3} />
                                </mesh>
                            ))}
                            <mesh position={[x, 1.06, 0]}>
                                <boxGeometry args={[0.16, 0.1, SLOPE + 0.3]} />
                                <meshStandardMaterial color="#171b25" metalness={0.5} roughness={0.4} />
                            </mesh>
                            <mesh position={[side * (WIDTH / 2 + 0.17), 0.12, 0]}>
                                <boxGeometry args={[0.05, 0.06, SLOPE]} />
                                <meshStandardMaterial color="#7c3cff" emissive="#7c3cff" emissiveIntensity={2} />
                            </mesh>
                        </group>
                    );
                })}
            </group>

            {/* landings, flush with the floors */}
            <mesh position={[0, 0, -0.85]}>
                <boxGeometry args={[WIDTH + 0.3, 0.06, 1.7]} />
                <meshStandardMaterial color="#8d96a3" metalness={0.4} roughness={0.5} />
            </mesh>
            <mesh position={[0, RISE + 0.01, RUN + 0.8]}>
                <boxGeometry args={[WIDTH + 0.3, 0.06, 1.7]} />
                <meshStandardMaterial color="#8d96a3" metalness={0.4} roughness={0.5} />
            </mesh>
        </group>
    );
}

export default function Escalators() {
    return (
        <group>
            {ESCALATORS.map((esc) => (
                <Escalator
                    key={esc.id}
                    position={[esc.side * ESCALATOR.footX, 0, 0]}
                    rotation={(esc.side * Math.PI) / 2}
                />
            ))}
        </group>
    );
}
