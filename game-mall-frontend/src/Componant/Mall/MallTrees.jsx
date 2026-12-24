import { Instances, Instance } from "@react-three/drei";
import { TREES } from "./mallPlan";

// leaves of one tree of size 1: [x, y, z, radius]
const LEAVES = [
    [0, 3.35, 0, 1.0],
    [0.62, 2.85, 0.25, 0.72],
    [-0.6, 2.9, -0.2, 0.75],
    [0.1, 2.75, -0.62, 0.66],
    [-0.12, 2.8, 0.62, 0.68],
];
const GREENS = ["#3f8f4f", "#4fa35c", "#378046"];

/** One instance per tree; planter parts follow the planter's radius, the rest the tree's size. */
function Part({ children, y, planter = false }) {
    return (
        <Instances limit={TREES.length} range={TREES.length} frustumCulled={false}>
            {children}
            {TREES.map((t, i) => (
                <Instance
                    key={i}
                    position={[t.x, t.y + (planter ? y : y * t.size), t.z]}
                    scale={planter ? [t.r, 1, t.r] : t.size}
                />
            ))}
        </Instances>
    );
}

export default function MallTrees() {
    const leaves = TREES.length * LEAVES.length;

    return (
        <group>
            <Part y={0.35} planter>
                <cylinderGeometry args={[1, 0.85, 0.7, 24]} />
                <meshStandardMaterial color="#596273" roughness={0.55} />
            </Part>
            <Part y={0.7} planter>
                <cylinderGeometry args={[1.03, 1.03, 0.05, 24]} />
                <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={1.4} />
            </Part>
            <Part y={0.72} planter>
                <cylinderGeometry args={[0.88, 0.88, 0.06, 24]} />
                <meshStandardMaterial color="#3a2a1d" roughness={1} />
            </Part>
            <Part y={1.7}>
                <cylinderGeometry args={[0.09, 0.15, 2.1, 10]} />
                <meshStandardMaterial color="#6b4e33" roughness={0.9} />
            </Part>
            <Instances limit={leaves} range={leaves} frustumCulled={false}>
                <icosahedronGeometry args={[1, 2]} />
                <meshStandardMaterial roughness={0.85} />
                {TREES.flatMap((t, i) =>
                    LEAVES.map(([x, y, z, r], j) => (
                        <Instance
                            key={`${i}-${j}`}
                            position={[t.x + x * t.size, t.y + y * t.size, t.z + z * t.size]}
                            scale={r * t.size}
                            color={GREENS[(i + j) % GREENS.length]}
                        />
                    ))
                )}
            </Instances>
        </group>
    );
}
