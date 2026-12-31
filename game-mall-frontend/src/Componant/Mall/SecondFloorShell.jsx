import * as THREE from "three";
import { useMemo } from "react";
import { useTexture } from "@react-three/drei";
import { FLOOR_ORDER, mallMaterials } from "./MallMaterials";
import { ATRIUM_HOLE, UPPER_WALK_R, UPPER_Y } from "./mallPlan";

const FLAT = [-Math.PI / 2, 0, 0];
const OUTER = { x: 67.5, z: 60 };
const THICKNESS = 0.15; // the ground shops are 5.5 m high: their sign lights stay below the slab

function withAtriumHole(shape) {
    const hole = new THREE.Path();
    hole.absellipse(0, 0, ATRIUM_HOLE.x, ATRIUM_HOLE.z, 0, Math.PI * 2, true, 0);
    shape.holes.push(hole);
    return shape;
}

const TILE = 9; // metres of ceiling in the picture (the app: MallBootstrap.cs)

/** The upper floor seen from below: panels with soft lights and a light edge round the opening. No real lamps. */
function Underside({ shape }) {
    const panels = useTexture("/Models/mall/upper-underside.png", (map) => {
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.repeat.set(1 / TILE, 1 / TILE);
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 8;
    });
    const edge = useMemo(() => {
        const s = new THREE.Shape().absellipse(0, 0, ATRIUM_HOLE.x + 0.9, ATRIUM_HOLE.z + 0.9, 0, Math.PI * 2, false, 0);
        return withAtriumHole(s);
    }, []);
    const y = UPPER_Y - THICKNESS;

    return (
        <group rotation={[Math.PI / 2, 0, 0]} position={[0, y - 0.01, 0]}>
            <mesh>
                <shapeGeometry args={[shape, 96]} />
                <meshBasicMaterial map={panels} />
            </mesh>
            <mesh position={[0, 0, 0.02]}>
                <shapeGeometry args={[edge, 96]} />
                <meshBasicMaterial color="#e9edf4" />
            </mesh>
        </group>
    );
}

export default function SecondFloorShell() {
    const slab = useMemo(
        () => withAtriumHole(new THREE.Shape().absellipse(0, 0, OUTER.x, OUTER.z, 0, Math.PI * 2, false, 0)),
        []
    );
    const walk = useMemo(
        () => withAtriumHole(new THREE.Shape().absellipse(0, 0, UPPER_WALK_R + 0.4, UPPER_WALK_R + 0.4, 0, Math.PI * 2, false, 0)),
        []
    );

    return (
        <group>
            {/* the slab; its top is just under the walking height */}
            <mesh position={[0, UPPER_Y - THICKNESS, 0]} rotation={FLAT} renderOrder={FLOOR_ORDER.closed} material={mallMaterials.floorClosed}>
                <extrudeGeometry args={[slab, { depth: THICKNESS - 0.005, bevelEnabled: false, curveSegments: 96 }]} />
            </mesh>

            <Underside shape={slab} />

            {/* walking area */}
            <mesh position={[0, UPPER_Y + 0.005, 0]} rotation={FLAT} renderOrder={FLOOR_ORDER.walk} material={mallMaterials.floor}>
                <shapeGeometry args={[walk, 96]} />
            </mesh>

            {/* the path past the shops */}
            <mesh position={[0, UPPER_Y + 0.013, 0]} rotation={FLAT} renderOrder={FLOOR_ORDER.path} material={mallMaterials.path}>
                <ringGeometry args={[31, 38.5, 96]} />
            </mesh>
            <mesh position={[0, UPPER_Y + 0.02, 0]} rotation={FLAT} renderOrder={FLOOR_ORDER.edge} material={mallMaterials.pathEdge}>
                <ringGeometry args={[38.5, 38.62, 96]} />
            </mesh>
            <mesh position={[0, UPPER_Y + 0.02, 0]} rotation={FLAT} renderOrder={FLOOR_ORDER.edge} material={mallMaterials.pathEdge}>
                <ringGeometry args={[30.88, 31, 96]} />
            </mesh>

            {/* outer accent, on the edge of the slab */}
            <mesh position={[0, UPPER_Y + 0.03, 0]} rotation={FLAT} scale={[OUTER.x, OUTER.z, 1]}>
                <ringGeometry args={[0.988, 0.995, 128]} />
                <meshStandardMaterial color="#7c3cff" emissive="#7c3cff" emissiveIntensity={1.8} transparent opacity={0.7} />
            </mesh>

            <pointLight position={[0, UPPER_Y - 0.2, 0]} color="#38bdf8" intensity={2} distance={18} />
        </group>
    );
}
