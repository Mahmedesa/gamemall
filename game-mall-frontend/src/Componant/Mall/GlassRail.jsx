import { useMemo } from "react";
import { Instances, Instance } from "@react-three/drei";

const H = 1.1;

/** A glass rail along straight pieces: [{ x, z, length, angle }], standing on height y. */
export default function GlassRail({ pieces, y = 0 }) {
    const posts = useMemo(
        () => pieces.map((p) => ({
            x: p.x - (Math.cos(p.angle) * p.length) / 2,
            z: p.z + (Math.sin(p.angle) * p.length) / 2,
        })),
        [pieces]
    );
    if (!pieces.length) return null;

    // the pieces have different lengths: one unit box, scaled
    const bars = (key, height, thick, at, material) => (
        <Instances key={key} limit={pieces.length} range={pieces.length} frustumCulled={false}>
            <boxGeometry args={[1, height, thick]} />
            {material}
            {pieces.map((p, i) => (
                <Instance key={i} position={[p.x, at, p.z]} rotation={[0, p.angle, 0]} scale={[p.length, 1, 1]} />
            ))}
        </Instances>
    );

    return (
        <group position={[0, y, 0]}>
            {bars("glass", H - 0.12, 0.05, H / 2, (
                <meshStandardMaterial color="#8fd0f5" transparent opacity={0.42} roughness={0.08} metalness={0.2} depthWrite={false} />
            ))}
            {bars("top", 0.09, 0.12, H, <meshStandardMaterial color="#3d4654" metalness={0.6} roughness={0.3} />)}
            {bars("base", 0.12, 0.14, 0.06, <meshStandardMaterial color="#3d4654" metalness={0.6} roughness={0.3} />)}
            {bars("led", 0.03, 0.04, H + 0.06, <meshStandardMaterial color="#a855f7" emissive="#a855f7" emissiveIntensity={2} />)}
            <Instances limit={posts.length} range={posts.length} frustumCulled={false}>
                <boxGeometry args={[0.08, H, 0.08]} />
                <meshStandardMaterial color="#3d4654" metalness={0.6} roughness={0.3} />
                {posts.map((p, i) => <Instance key={i} position={[p.x, H / 2, p.z]} />)}
            </Instances>
        </group>
    );
}
