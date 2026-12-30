import { useMemo } from "react";
import GlassRail from "./GlassRail";
import { CORES, ENTRANCE_HALF_WIDTH, GROUND_WALK_R, UPPER_WALK_R, UPPER_Y, WC, arcPieces, openArcs } from "./mallPlan";

const ENTRANCE = { position: [0, 0, -50], width: (ENTRANCE_HALF_WIDTH + 0.5) * 2 };

const rail = (r, blocks) =>
    openArcs(r, blocks).flatMap(([a, b]) => arcPieces(r, r, a, b, Math.max(1, Math.round(((b - a) * r) / 2.6))));

/** Glass rails where the walking floor ends and no shop closes it. */
export default function WalkEdges({ groundStores, secondStores }) {
    const ground = useMemo(
        () => (groundStores.length ? rail(GROUND_WALK_R + 0.5, [...groundStores, ENTRANCE, WC]) : []),
        [groundStores]
    );
    const upper = useMemo(
        () => (secondStores.length ? rail(UPPER_WALK_R + 0.5, [...secondStores, ...CORES]) : []),
        [secondStores]
    );

    return (
        <>
            <GlassRail pieces={ground} />
            <GlassRail pieces={upper} y={UPPER_Y} />
        </>
    );
}
