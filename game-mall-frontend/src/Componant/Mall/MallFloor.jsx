import { useMemo } from "react";
import { FLOOR_ORDER, mallMaterials } from "./MallMaterials";
import { ENTRANCE_HALF_WIDTH, GROUND_WALK_R } from "./mallPlan";

/*
 * The avatar walks at height 0, so every layer lies within a few centimetres of it.
 * They are drawn after everything else, top layer first: the lights are worked out per pixel,
 * and a hidden pixel then costs nothing (renderOrder, see FLOOR_ORDER).
 * Dark = not a walking area, light = walking area, sand = the path past the shops.
 */
const FLAT = [-Math.PI / 2, 0, 0];

function MallFloor() {
    const tiles = useMemo(() => {
        const result = [];
        const r = GROUND_WALK_R;
        for (let t = -45; t <= 45; t += 5) {
            const length = 2 * Math.sqrt(r * r - t * t);
            result.push(
                <mesh key={`v${t}`} position={[t, -0.013, 0]} rotation={FLAT} renderOrder={FLOOR_ORDER.tiles} material={mallMaterials.floorTile}>
                    <planeGeometry args={[0.04, length]} />
                </mesh>,
                <mesh key={`h${t}`} position={[0, -0.013, t]} rotation={FLAT} renderOrder={FLOOR_ORDER.tiles} material={mallMaterials.floorTile}>
                    <planeGeometry args={[length, 0.04]} />
                </mesh>
            );
        }
        return result;
    }, []);

    const entranceLength = 14;

    return (
        <group>
            {/* outside the walking area */}
            <mesh position={[0, -0.04, 0]} rotation={FLAT} renderOrder={FLOOR_ORDER.closed} material={mallMaterials.floorClosed}>
                <planeGeometry args={[135, 120]} />
            </mesh>

            {/* walking area */}
            <mesh position={[0, -0.02, 0]} rotation={FLAT} renderOrder={FLOOR_ORDER.walk} material={mallMaterials.floor}>
                <circleGeometry args={[GROUND_WALK_R + 0.4, 96]} />
            </mesh>
            <mesh position={[0, -0.018, -44 - entranceLength / 2]} rotation={FLAT} renderOrder={FLOOR_ORDER.walk} material={mallMaterials.floor}>
                <planeGeometry args={[(ENTRANCE_HALF_WIDTH + 0.4) * 2, entranceLength]} />
            </mesh>
            {tiles}

            {/* the path past the shops, and from the doors to the centre */}
            <mesh position={[0, -0.006, 0]} rotation={FLAT} renderOrder={FLOOR_ORDER.path} material={mallMaterials.path}>
                <ringGeometry args={[35.5, 43.5, 96]} />
            </mesh>
            <mesh position={[0, -0.005, -35.5]} rotation={FLAT} renderOrder={FLOOR_ORDER.path} material={mallMaterials.path}>
                <planeGeometry args={[5, 41]} />
            </mesh>

            {/* its lit edge */}
            <mesh position={[0, 0.002, 0]} rotation={FLAT} renderOrder={FLOOR_ORDER.edge} material={mallMaterials.pathEdge}>
                <ringGeometry args={[43.5, 43.62, 96]} />
            </mesh>
            <mesh position={[0, 0.002, 0]} rotation={FLAT} renderOrder={FLOOR_ORDER.edge} material={mallMaterials.pathEdge}>
                <ringGeometry args={[35.38, 35.5, 96]} />
            </mesh>
        </group>
    );
}

export default MallFloor;
