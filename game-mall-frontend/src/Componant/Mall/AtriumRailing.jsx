import GlassRail from "./GlassRail";
import { ATRIUM_RAILING, ESCALATOR, UPPER_Y, arcPieces } from "./mallPlan";

// the rail around the opening of the second floor; open only where the escalators arrive
const GAP = Math.asin((ESCALATOR.width / 2 + 0.25) / ATRIUM_RAILING.z);

const PIECES = [
    ...arcPieces(ATRIUM_RAILING.x, ATRIUM_RAILING.z, GAP, Math.PI - GAP, 32),
    ...arcPieces(ATRIUM_RAILING.x, ATRIUM_RAILING.z, Math.PI + GAP, 2 * Math.PI - GAP, 32),
];

export default function AtriumRailing() {
    return <GlassRail pieces={PIECES} y={UPPER_Y} />;
}
