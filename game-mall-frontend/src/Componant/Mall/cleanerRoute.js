import { AVATAR_R, UPPER_Y } from "./mallPlan";

/*
 * Cleaners on ride-on machines: where they are and how they mind the visitors.
 *
 * The clock alone says where each one should be, so everybody sees them in the same
 * place without asking the server. A machine that had to wait for somebody drives a
 * little faster afterwards until it is back in time.
 * The Android app has the same rules (MallCleaners.cs): change both together.
 */

export const CLEANER_SPEED = 0.9; // metres per second
const CATCH_UP = 1.6;             // at most this much faster
const LOOK = 7;                   // sees people this far ahead
const STOP = 2.4;                 // and stops this close to them
const PASS = 1.4;                 // goes at most this far to the side of its line
const CLEAR = 1.15;               // sideways, between the middle of the machine and a person

// Two free circles: between the trees and the columns below, on the path past the shops above.
const RINGS = { ground: { r: 34.5, y: 0, dir: 1 }, upper: { r: 37, y: UPPER_Y, dir: -1 } };
const MACHINES = [
    { ring: "ground", at: 0, model: "male" },
    { ring: "upper", at: 0.1, model: "female" },
    { ring: "ground", at: 1 / 3, model: "female" },
    { ring: "ground", at: 2 / 3, model: "male" },
    { ring: "upper", at: 0.6, model: "male" },
];

const TWO_PI = Math.PI * 2;
const near0 = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export const cleaners = MACHINES.map((m) => ({
    ...m, ...RINGS[m.ring], lag: 0, side: 0, v: CLEANER_SPEED, x: 0, z: 0, angle: 0, heading: 0,
}));

function place(c, seconds) {
    c.angle = near0(TWO_PI * ((c.at + (c.dir * ((seconds * CLEANER_SPEED) % (TWO_PI * c.r) - c.lag)) / (TWO_PI * c.r)) % 1));
    const r = c.r + c.side;
    c.x = r * Math.sin(c.angle);
    c.z = r * Math.cos(c.angle);
    c.heading = c.angle + (c.dir * Math.PI) / 2;
}

/** One picture further. `people` = everybody in the mall: [{x, y, z}]. */
export function moveCleaners(seconds, delta, people) {
    const dt = Math.min(delta, 0.1);

    for (const c of cleaners) {
        let next = null; // the first one ahead
        let stop = false;

        const mind = (x, z, machine) => {
            const along = near0(Math.atan2(x, z) - c.angle) * c.dir * c.r;
            const off = Math.hypot(x, z) - c.r;
            if (along < -0.5 || along > LOOK || Math.abs(off) > PASS + CLEAR + 0.6) return;
            if (along < STOP + (machine ? 1.5 : 0) && Math.abs(off - c.side) < CLEAR) stop = true;
            if (!machine && (!next || along < next.along)) next = { along, off };
        };
        for (const p of people) if (p && Math.abs(p.y - c.y) < 1.5) mind(p.x, p.z, false);
        for (const o of cleaners) if (o !== c && o.ring === c.ring) mind(o.x, o.z, true);

        let want = 0;
        if (next && Math.abs(next.off) < CLEAR + 0.4) want = next.off >= 0 ? next.off - CLEAR - 0.4 : next.off + CLEAR + 0.4;
        want = Math.max(-PASS, Math.min(PASS, want));

        const speed = stop ? 0 : Math.min(CLEANER_SPEED * CATCH_UP, CLEANER_SPEED + Math.max(0, c.lag) * 0.3);
        c.v += Math.max(-3 * dt, Math.min(0.8 * dt, speed - c.v));
        c.lag = Math.max(0, c.lag + (CLEANER_SPEED - c.v) * dt);
        c.side += Math.max(-0.45 * c.v * dt, Math.min(0.45 * c.v * dt, want - c.side));
        place(c, seconds);
    }
}

// a machine is longer than wide
const HALF = 0.5, WIDE = 0.45 + AVATAR_R;
function distance(c, x, z) {
    const dx = x - c.x, dz = z - c.z, s = Math.sin(c.heading), k = Math.cos(c.heading);
    const along = dx * s + dz * k, across = dx * k - dz * s;
    return Math.hypot(Math.max(0, Math.abs(along) - HALF), across);
}

/** Would the step from -> to push into a machine? Walking away is always allowed. */
export const bumpsIntoCleaner = (from, [x, y, z]) => cleaners.some((c) => {
    if (Math.abs(c.y - y) > 1.5) return false;
    const next = distance(c, x, z);
    return next < WIDE && next < distance(c, from.x, from.z);
});

moveCleaners(Date.now() / 1000, 0, []);
