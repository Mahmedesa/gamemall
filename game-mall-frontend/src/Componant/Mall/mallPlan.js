/*
 * One plan of the mall: what the 3D parts draw and where the avatar may walk both
 * come from here, so nothing visible can be walked through and nothing invisible blocks.
 *
 * The Android app uses the same shop places, stairs, trees and speed (web and app
 * customers see each other): change both together. x = right, z = back, the main entrance is at -z. Metres.
 */

export const UPPER_Y = 5.5;              // walking height of the second floor
export const AVATAR_R = 0.45;

export const WALK_SPEED = 2.2;           // no running
export const RIDE_SPEED = 2.2;           // along the escalator
export const RUN_SPEED = 4.4;            // app visitors can run
export const RUN_ABOVE = 3;              // faster than this is running
export const PEOPLE_GAP = 0.8;           // between the middles of two avatars

// how far the walking floor reaches from the centre
export const GROUND_WALK_R = 48.3;
export const UPPER_WALK_R = 45.2;

// the walk from the main doors to the centre
export const ENTRANCE_HALF_WIDTH = 5.8;
const ENTRANCE_MIN_Z = -56.8;            // the glass doors are at -58

export const INSIDE_DOOR = [0, 0, -51];
/** Is this the way out of the mall (just inside the main doors)? */
export const atMainDoor = ([x, y, z]) => y < 3 && Math.abs(x) <= ENTRANCE_HALF_WIDTH && z < -55.5;

export const ATRIUM_HOLE = { x: 21, z: 15 };    // opening in the second floor
export const ATRIUM_RAILING = { x: 22, z: 16 };
export const FOUNTAIN_R = 6.2;           // the basin and the small lights around it

/* ------------------------------ escalators ------------------------------ */

// going up leads away from the fountain, so the customer arrives facing the shops
export const ESCALATOR = { footX: 12, topX: 21, width: 2.5 };

const escalatorPath = (side) => [
    [side * 10.8, 0, 0],
    [side * ESCALATOR.footX, 0, 0],
    [side * ESCALATOR.topX, UPPER_Y, 0],
    [side * 23, UPPER_Y, 0],
];

export const ESCALATORS = [-1, 1].map((side) => {
    const path = escalatorPath(side);
    return {
        id: side < 0 ? "left" : "right",
        side,
        path,
        groundPos: path[0],
        secondPos: path[path.length - 1],
    };
});

/**
 * How far behind somebody on the stairs the camera may be: not back over the upper floor,
 * whose edge would then cover them. `dir` = from the head to the camera, length 1.
 * The app has the same (CameraFollow.cs, OnStairs).
 */
export function stairsDistance([x, y, z], dir) {
    if (y < 0.5 || y > UPPER_Y - 0.3) return Infinity;
    const a = ATRIUM_HOLE.x - 0.4, b = ATRIUM_HOLE.z - 0.4;
    const A = (dir.x / a) ** 2 + (dir.z / b) ** 2;
    const B = (x * dir.x) / (a * a) + (z * dir.z) / (b * b);
    const C = (x / a) ** 2 + (z / b) ** 2 - 1;
    if (A < 1e-6) return Infinity;
    return Math.max(2.2, C >= 0 ? 0 : (-B + Math.sqrt(B * B - A * C)) / A);
}

/* -------------------------------- shops --------------------------------- */

const GROUND_RING_TURN = (3.446 * Math.PI) / 180;

/**
 * Where a shop stands, from its stored position. The stored ground ring is turned by
 * 3.446 degrees; the stored upper shops hang above their floor and look past the centre.
 */
export function shopPlacement([x, y, z]) {
    if (y >= 3) {
        return { position: [x, UPPER_Y, z], rotation: Math.atan2(-x, -z) };
    }
    const radius = Math.hypot(x, z);
    const angle = Math.atan2(x, z) + GROUND_RING_TURN;
    const px = radius * Math.sin(angle);
    const pz = radius * Math.cos(angle);
    return { position: [px, y, pz], rotation: Math.atan2(-px, -pz) };
}

/** A world point in the shop's own axes (+z is out of its door), as three.js turns the shop. */
export function worldToStoreLocal(point, store) {
    const dx = point[0] - store.position[0];
    const dz = point[2] - store.position[2];
    const cos = Math.cos(store.rotation || 0);
    const sin = Math.sin(store.rotation || 0);
    return { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
}

// this close to a shop's door the customer is offered to enter (shops differ in depth,
// so the distance to their centre says nothing)
export const DOOR_RANGE = 3.5;

export function doorDistance(point, store) {
    const local = worldToStoreLocal(point, store);
    return Math.hypot(local.x, local.z - store.depth / 2);
}

/* ------------------------------ furniture ------------------------------- */

export const COLUMNS = [
    [-20, -38], [20, -38],
    [-35, -20], [35, -20],
    [-35, 18], [35, 18],
    [-20, 38], [20, 38],
];

export const BENCHES = [
    { x: -12, z: -18, rotation: Math.PI / 2 },
    { x: 12, z: -18, rotation: -Math.PI / 2 },
    { x: -12, z: 18, rotation: Math.PI / 2 },
    { x: 12, z: 18, rotation: -Math.PI / 2 },
];

// size 1 = about 4 m. The tall ones stand under the open atrium.
const mirrored = (list, more) => list.flatMap(([x, z]) => [{ x, z, ...more }, { x: -x, z, ...more }]);

export const TREES = [
    ...mirrored([[8, -9.5], [8, 9.5]], { y: 0, size: 1.4, r: 0.9 }),
    ...mirrored([[6.5, -37], [6.5, -31], [6.5, -25], [18, -18], [18, 18]], { y: 0, size: 1.05, r: 0.9 }),
    ...mirrored([[30, -14], [30, 14], [14, -27], [14, 27]], { y: UPPER_Y, size: 0.9, r: 0.7 }),
];

// lift + stairs blocks, in the gaps of the upper shop ring
export const CORES = [-1, 1].map((side) => {
    const x = side * 32;
    const z = 43;
    return {
        id: side < 0 ? "CORE-L" : "CORE-R",
        position: [x, UPPER_Y, z],
        rotation: Math.atan2(-x, -z),
        width: 6,
        depth: 6,
    };
});

// toilets, in the open part of the ground ring; nobody walks in
const WC_ANGLE = (122 * Math.PI) / 180;
export const WC = {
    position: [52.4 * Math.sin(WC_ANGLE), 0, 52.4 * Math.cos(WC_ANGLE)],
    rotation: WC_ANGLE + Math.PI,
    width: 10,
    depth: 7,
    height: 4.7,
};

// the security gate inside the main doors: only its posts stop the avatar
export const GATE = { z: -53.2, posts: [-4.95, -1.65, 1.65, 4.95], hx: 0.15, hz: 0.25, height: 3.5 };

const AD_SCREENS = [-9.5, 9.5].map((x) => ({ x, z: -44, hx: 1.75, hz: 0.1 }));

/* ------------------------------- walking -------------------------------- */

const inEllipse = (x, z, e, pad = 0) => (x / (e.x + pad)) ** 2 + (z / (e.z + pad)) ** 2 < 1;

const inBox = (point, box) => {
    const l = worldToStoreLocal(point, box);
    return Math.abs(l.x) < box.width / 2 + AVATAR_R && Math.abs(l.z) < box.depth / 2 + AVATAR_R;
};

/** May the avatar stand here in the mall (outside the shops)? */
export function isWalkable(point, stores) {
    const [x, y, z] = point;
    const upper = y >= 3;
    const r = Math.hypot(x, z);

    if (upper) {
        if (r > UPPER_WALK_R) return false;
        if (inEllipse(x, z, ATRIUM_RAILING, AVATAR_R)) return false;
        if (CORES.some((core) => inBox(point, core))) return false;
    } else {
        const inEntrance = Math.abs(x) <= ENTRANCE_HALF_WIDTH && z < 0 && z >= ENTRANCE_MIN_Z;
        if (r > GROUND_WALK_R && !inEntrance) return false;
        if (r < FOUNTAIN_R + AVATAR_R) return false;

        const ax = Math.abs(x);
        if (
            ax > ESCALATOR.footX - 0.2 &&
            ax < 16.8 &&  // beyond this there is room to walk under it
            Math.abs(z) < ESCALATOR.width / 2 + 0.2 + AVATAR_R
        ) return false;

        if (COLUMNS.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 0.6 + AVATAR_R)) return false;
        // benches are 3.2 x 0.8 and stand turned by 90 degrees
        if (BENCHES.some((b) => Math.abs(x - b.x) < 0.55 + AVATAR_R && Math.abs(z - b.z) < 1.6 + AVATAR_R)) return false;
        if (GATE.posts.some((gx) => Math.abs(x - gx) < GATE.hx + AVATAR_R && Math.abs(z - GATE.z) < GATE.hz + AVATAR_R)) return false;
        if (inBox(point, WC)) return false;
        if (AD_SCREENS.some((s) => Math.abs(x - s.x) < s.hx + AVATAR_R && Math.abs(z - s.z) < s.hz + AVATAR_R)) return false;
    }

    for (const tree of TREES) {
        if ((tree.y >= 3) === upper && Math.hypot(x - tree.x, z - tree.z) < tree.r + AVATAR_R) return false;
    }

    return !stores.some((store) => (store.position[1] >= 3) === upper && inBox(point, store));
}

/** The closest place to `point` where `free` says yes; the point itself when there is none near. */
export function nearestFree(point, free, reach = 8) {
    if (free(point)) return point;
    const [x, y, z] = point;
    for (let r = 0.25; r <= reach; r += 0.25) {
        for (let i = 0; i < 24; i += 1) {
            const a = (i / 24) * Math.PI * 2;
            const next = [x + r * Math.sin(a), y, z + r * Math.cos(a)];
            if (free(next)) return next;
        }
    }
    return point;
}

/**
 * The open stretches of a ring of radius r that no shop (or door) closes, as
 * [from, to] angles (atan2(z, x)). A glass rail stands there.
 */
export function openArcs(r, blocks, minLength = 2.4) {
    if (!blocks.length) return [];
    const TWO_PI = Math.PI * 2;
    const spans = blocks
        .map((b) => {
            const mid = (Math.atan2(b.position[2], b.position[0]) + TWO_PI) % TWO_PI;
            const half = Math.asin(Math.min(1, b.width / 2 / r));
            return [mid - half, mid + half];
        })
        .sort((a, b) => a[0] - b[0]);

    const arcs = [];
    let end = spans[0][1];
    for (const [from, to] of [...spans.slice(1), [spans[0][0] + TWO_PI, spans[0][1] + TWO_PI]]) {
        if ((from - end) * r > minLength) arcs.push([end, from]);
        end = Math.max(end, to);
    }
    return arcs;
}

/** Straight pieces along an ellipse from angle a to b (for GlassRail). */
export function arcPieces(rx, rz, a, b, count) {
    return Array.from({ length: count }, (_, i) => {
        const a1 = a + ((b - a) * i) / count;
        const a2 = a + ((b - a) * (i + 1)) / count;
        const x1 = rx * Math.cos(a1), z1 = rz * Math.sin(a1);
        const x2 = rx * Math.cos(a2), z2 = rz * Math.sin(a2);
        return {
            x: (x1 + x2) / 2,
            z: (z1 + z2) / 2,
            length: Math.hypot(x2 - x1, z2 - z1),
            angle: Math.atan2(-(z2 - z1), x2 - x1),
        };
    });
}
