import * as THREE from "three";

/*
 * Clothes worn over each other, the same rules and numbers as the app's WornLayers.cs / Wardrobe.cs.
 *
 * Every piece is cut close to the same body, so a shirt and the trousers under it lie in the same
 * place and show through each other in patches. The part that another piece hides is drawn in a
 * little, and left out where it can't be seen: the waist of trousers under a shirt, the end of a
 * shirt (or of the upper part of a dress) inside a skirt, and the socks inside long trousers.
 *
 * The loaded files are shared between avatars and never changed; changed copies are kept per file.
 */

const RAMP = 0.03;
const WAIST_ROOM = 0.006;
const COLLAR = 0.22; // so far below the neck joint skin can show in a collar
const TRUNK = 0.25; // further from the middle are the sleeves: leave them alone

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (k) => k * k * (3 - 2 * k);

const isSkirt = (mesh) => mesh.name.endsWith("_skirt");
const wholeOf = (mesh) => (mesh.userData.xcWhole ??= mesh.geometry);

const metric = new WeakMap(); // loaded geometry -> { geometry in metres, back }

/**
 * The clothes the server builds are packed: their points are small whole numbers, and the way back
 * to metres is hidden in the skeleton. All rules here are in metres, so unpack them first.
 * bodyInverses: the body's own bone inverses by bone name.
 */
export function toMetres(mesh, bodyInverses) {
    const { bones, boneInverses } = mesh.skeleton;
    const at = bones.findIndex((b) => bodyInverses.has(b.name));
    if (at < 0) return;
    const packed = mesh.geometry;
    let done = metric.get(packed);
    if (!done) {
        const way = bodyInverses.get(bones[at].name).clone().invert().multiply(boneInverses[at]);
        const one = way.elements.every((x, i) => Math.abs(x - (i % 5 === 0 ? 1 : 0)) < 1e-3);
        done = { geometry: packed, back: null };
        if (!one) {
            const g = withTriangles(packed, packed.index);
            const p = new THREE.Vector3();
            const pos = packed.attributes.position;
            const own = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
            for (let i = 0; i < pos.count; i++) own.setXYZ(i, ...p.fromBufferAttribute(pos, i).applyMatrix4(way));
            g.setAttribute("position", own);
            const turnOnly = way.clone().setPosition(0, 0, 0);
            if (packed.morphAttributes.position) {
                g.morphAttributes.position = packed.morphAttributes.position.map((move) => {
                    const m = new THREE.BufferAttribute(new Float32Array(move.count * 3), 3);
                    for (let i = 0; i < move.count; i++) m.setXYZ(i, ...p.fromBufferAttribute(move, i).applyMatrix4(turnOnly));
                    return m;
                });
            }
            done = { geometry: g, back: way.invert() };
        }
        metric.set(packed, done);
    }
    if (!done.back) return;
    mesh.geometry = done.geometry;
    mesh.skeleton.boneInverses = boneInverses.map((m) => m.clone().multiply(done.back));
}

const boxes = new WeakMap();
/** Size in the pose the clothes were made in, without the body shapes. */
function boxOf(geometry) {
    let box = boxes.get(geometry);
    if (!box) boxes.set(geometry, (box = new THREE.Box3().setFromBufferAttribute(geometry.attributes.position)));
    return box;
}

/** A geometry that shares everything with another one, except the triangles. */
function withTriangles(geometry, index) {
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(geometry.attributes)) g.setAttribute(name, a);
    g.morphAttributes = { ...geometry.morphAttributes };
    g.morphTargetsRelative = geometry.morphTargetsRelative;
    g.setIndex(index);
    return g;
}

const trianglesOf = (geometry) =>
    geometry.index ? Array.from(geometry.index.array) : Array.from({ length: geometry.attributes.position.count }, (_, i) => i);

/** Points that share a place get one direction, or the seams open (or show as a line). */
function sharedNormals(pos, normals) {
    const sum = new Map();
    const keys = [];
    const n = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
        const key = `${pos.getX(i)},${pos.getY(i)},${pos.getZ(i)}`;
        keys.push(key);
        n.fromBufferAttribute(normals, i);
        const s = sum.get(key);
        if (s) s.add(n);
        else sum.set(key, n.clone());
    }
    for (const s of sum.values()) s.normalize();
    return keys.map((k) => sum.get(k));
}

const boneIndex = (mesh, name) => mesh.skeleton.bones.findIndex((b) => b.name.endsWith(name));
const jointAt = (mesh, i) => new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i].clone().invert());

/** Half width, back and front of the clothes at one height, without the sleeves; `shape`: with that body shape. */
function ringAt(tops, height, shape) {
    const ring = [0, Infinity, -Infinity];
    for (const m of tops) {
        const whole = wholeOf(m);
        const pos = whole.attributes.position;
        const move = shape && whole.morphAttributes.position?.[m.morphTargetDictionary?.[shape]];
        for (let i = 0; i < pos.count; i++) {
            if (Math.abs(pos.getX(i)) > TRUNK || Math.abs(pos.getY(i) - height) > 0.025) continue;
            const z = pos.getZ(i) + (move ? move.getZ(i) : 0);
            ring[0] = Math.max(ring[0], Math.abs(pos.getX(i) + (move ? move.getX(i) : 0)));
            ring[1] = Math.min(ring[1], z);
            ring[2] = Math.max(ring[2], z);
        }
    }
    return ring[0] > 0.05 ? ring : null;
}

/**
 * The skirt's own body shapes are much smaller than those of the shirt, so a belly came out through
 * it. It goes out as far as the shirt does at the same height, and hangs down from there.
 */
function followShapes(mesh, g, tops, top, mid) {
    const rows = [];
    for (let y = top; ringAt(tops, y); y -= 0.03) rows.push(y);
    const names = Object.entries(mesh.morphTargetDictionary || {});
    if (!rows.length || !names.length || !g.morphAttributes.position) return;
    const v = g.attributes.position;
    const half = new Map();
    for (let i = 0; i < v.count; i++) {
        const row = Math.round(v.getY(i) * 100);
        half.set(row, Math.max(half.get(row) || 0.05, Math.abs(v.getX(i))));
    }
    const moves = [...g.morphAttributes.position];
    for (const [name, at] of names) {
        if (!tops.some((m) => name in (m.morphTargetDictionary || {}))) continue;
        const out = [-Infinity, Infinity, -Infinity];
        const byRow = rows.map((y) => {
            const a = ringAt(tops, y);
            const b = ringAt(tops, y, name);
            out[0] = Math.max(out[0], b[0] - a[0]);
            out[1] = Math.min(out[1], b[1] - a[1]);
            out[2] = Math.max(out[2], b[2] - a[2]);
            return [...out];
        });
        const move = new THREE.BufferAttribute(new Float32Array(v.count * 3), 3);
        for (let i = 0; i < v.count; i++) {
            const y = v.getY(i);
            const [w, back, front] = byRow[Math.min(byRow.length - 1, Math.max(0, Math.round((top - y) / 0.03)))];
            const side = Math.min(1, Math.max(-1, (v.getZ(i) - mid) / 0.1));
            move.setXYZ(i, (v.getX(i) / half.get(Math.round(y * 100))) * w, 0, side < 0 ? -side * back : side * front);
        }
        moves[at] = move;
    }
    g.morphAttributes.position = moves;
}

/**
 * The plain skirts (also the lower part of the dress, abaya and galabeya) are a cone: the waist
 * stands 7 cm off the back, the hem is twice as wide as deep and hardly follows the legs. Here the
 * waist lies on the body, the hem is narrower and deeper, it falls in soft folds, and each side
 * goes along with its own leg.
 * tops: what is worn inside the waist, when that is known.
 */
function letFall(mesh, g, tops) {
    const v = g.attributes.position;
    const b = new THREE.Box3().setFromBufferAttribute(v);
    const top = b.max.y;
    const length = b.max.y - b.min.y;
    if (length < 0.2) return;
    const hipY = top - 0.2;
    const hemX = (b.max.x - b.min.x) / 2;
    const mid = (b.max.z + b.min.z) / 2;
    let hipX = 0;
    const wide = new Map(); // half width of each ring of points, by height in cm
    for (let i = 0; i < v.count; i++) {
        const x = Math.abs(v.getX(i));
        const y = v.getY(i);
        if (Math.abs(y - hipY) < 0.05) hipX = Math.max(hipX, x);
        const row = Math.round(y * 100);
        wide.set(row, Math.max(wide.get(row) || 0, x));
    }
    if (hipX < 0.05) return;
    let ring = [0, Infinity, -Infinity]; // the same three numbers of the skirt's own waist
    for (let i = 0; i < v.count; i++) {
        if (top - v.getY(i) > 0.02) continue;
        ring = [Math.max(ring[0], Math.abs(v.getX(i))), Math.min(ring[1], v.getZ(i)), Math.max(ring[2], v.getZ(i))];
    }
    const waistOf = ringAt(tops, top);
    const known = waistOf && ring[0] > 0.05;
    const inward = known ? Math.min(1, (waistOf[0] + WAIST_ROOM) / ring[0]) : 1;
    const back = known ? waistOf[1] - WAIST_ROOM - ring[1] : 0.045;
    const front = known ? waistOf[2] + WAIST_ROOM - ring[2] : 0.028;
    const wantX = Math.min(hemX, hipX * lerp(1.3, 1.5, clamp01((length - 0.6) / 0.4)));

    const left = boneIndex(mesh, "LeftUpLeg");
    const right = boneIndex(mesh, "RightUpLeg");
    const hips = boneIndex(mesh, "Hips");
    const sway = left >= 0 && right >= 0 && hips >= 0;
    const minus = sway && jointAt(mesh, left).x < 0;
    const skinIndex = new Uint16Array(v.count * 4);
    const skinWeight = new Float32Array(v.count * 4);

    for (let i = 0; i < v.count; i++) {
        let x = v.getX(i);
        const y = v.getY(i);
        let z = v.getZ(i);
        const down = clamp01((hipY - y) / Math.max(0.05, length - 0.2));
        // the waist lies on the body: in at the back, out over the belly
        const near = 1 - smooth(clamp01((top - y) / 0.2));
        const side = Math.min(1, Math.max(-1, (z - mid) / 0.1));
        z += near * (side < 0 ? -side * back : side * front);
        x *= lerp(1, inward, near);
        const turn = Math.atan2(x, z - mid);
        const has = wide.get(Math.round(y * 100));
        if (down > 0 && has > 0.05) x *= lerp(hipX, wantX, down) / has;
        z = mid + (z - mid) * lerp(1, 1.3, down);
        const fold = Math.cos(turn * 8) * 0.013 * down;
        x += Math.sin(turn) * fold;
        z += Math.cos(turn) * fold;
        if (sway) {
            // the front and back middle go with both legs, each side with its own
            const follow = 0.75 * down;
            let l = 0.5 + 0.35 * Math.sign(x) * clamp01(Math.abs(x) / (wantX * 0.8));
            if (minus) l = 1 - l;
            skinIndex.set([hips, left, right, 0], i * 4);
            skinWeight.set([1 - follow, follow * l, follow * (1 - l), 0], i * 4);
        }
        v.setXYZ(i, x, y, z);
    }
    followShapes(mesh, g, tops, top, mid);
    if (sway) {
        g.setAttribute("skinIndex", new THREE.BufferAttribute(skinIndex, 4));
        g.setAttribute("skinWeight", new THREE.BufferAttribute(skinWeight, 4));
    }
    g.deleteAttribute("normal");
    g.computeVertexNormals();
    sharedNormals(v, g.attributes.normal).forEach((n, i) => g.attributes.normal.setXYZ(i, n.x, n.y, n.z));
}

const fitted = new WeakMap(); // loaded geometry -> { what to do: changed copy }

/**
 * Heights in metres: leave out what lies completely above / below; draw in by `depth` from the
 * height `from` on, upwards (trousers) or downwards (a shirt inside a skirt).
 */
function fitMesh(mesh, { above = Infinity, below = -Infinity, from = 0, depth = 0, up = false, skirt = false, tops = [] }) {
    const whole = wholeOf(mesh);
    const box = boxOf(whole);
    const drawsIn = depth > 0 && (up ? from < box.max.y : from > box.min.y);
    if (!skirt && above >= box.max.y && below <= box.min.y && !drawsIn) {
        mesh.geometry = whole;
        return;
    }
    let copies = fitted.get(whole);
    if (!copies) fitted.set(whole, (copies = new Map()));
    const key = [above, below, from, depth, up, skirt, ...tops.map((m) => wholeOf(m).uuid)].join("|");
    let g = copies.get(key);
    if (!g) {
        const pos = whole.attributes.position;
        const t = trianglesOf(whole);
        const keep = [];
        for (let i = 0; i < t.length; i += 3) {
            const y = [pos.getY(t[i]), pos.getY(t[i + 1]), pos.getY(t[i + 2])];
            if (Math.min(...y) > above) continue;
            if (Math.max(...y) < below && Math.abs(pos.getX(t[i])) < TRUNK) continue;
            keep.push(t[i], t[i + 1], t[i + 2]);
        }
        g = withTriangles(whole, keep);
        const own = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
        for (let i = 0; i < pos.count; i++) own.setXYZ(i, pos.getX(i), pos.getY(i), pos.getZ(i));
        g.setAttribute("position", own);
        if (drawsIn) {
            sharedNormals(pos, whole.attributes.normal).forEach((n, i) => {
                const y = pos.getY(i);
                const k = clamp01((up ? y - from : from - y) / RAMP) * depth;
                if (k > 0 && Math.abs(pos.getX(i)) <= TRUNK) {
                    own.setXYZ(i, pos.getX(i) - n.x * k, y - n.y * k, pos.getZ(i) - n.z * k);
                }
            });
        }
        if (skirt) letFall(mesh, g, tops);
        copies.set(key, g);
    }
    mesh.geometry = g;
}

/** Clothes win the depth test where they touch the skin, and the outer piece where two touch. */
function setRank(meshes, factor, units) {
    for (const mesh of meshes) {
        for (const m of [mesh.material].flat()) {
            m.polygonOffset = true;
            m.polygonOffsetFactor = factor;
            m.polygonOffsetUnits = units;
        }
    }
}

const spanned = new WeakMap(); // loaded geometry -> with a straight lower back

/**
 * The shirts are cut from the body itself, so at the back the hem went into the groove between the
 * buttocks. Cloth goes straight across from one side to the other: also with every body shape.
 */
function spanBack(whole) {
    if (spanned.has(whole)) return spanned.get(whole);
    spanned.set(whole, whole);
    const pos = whole.attributes.position;
    const hem = boxOf(whole).min.y;
    const rows = [];
    const rowOf = (y) => Math.round((y - hem) / 0.01);
    for (let i = 0; i < pos.count; i++) {
        const at = rowOf(pos.getY(i));
        if (at > 24 || Math.abs(pos.getX(i)) > TRUNK) continue;
        for (let k = Math.max(0, at - 1); k <= at + 1; k++) (rows[k] ??= []).push(i);
    }
    const outer = rows.map((points) => {
        const z = points.map((i) => pos.getZ(i));
        const mid = (Math.min(...z) + Math.max(...z)) / 2;
        const far = points.filter((i) => Math.abs(pos.getX(i)) < 0.14).reduce((a, i) => (a < 0 || pos.getZ(i) < pos.getZ(a) ? i : a), -1);
        if (far < 0) return null;
        const x = Math.abs(pos.getX(far));
        const beside = points.filter((i) => pos.getZ(i) < mid && Math.abs(Math.abs(pos.getX(i)) - x) < 0.015);
        return { mid, x, z: pos.getZ(far), beside };
    });
    const own = pos.clone();
    const straight = new Set();
    const normal = whole.attributes.normal.clone();
    const moves = (whole.morphAttributes.position || []).map((m) => m.clone());
    const outerMoves = moves.map((m) => outer.map((o) => o && {
        z: Math.min(...o.beside.map((i) => m.getZ(i))),
        x: o.beside.reduce((a, i) => a + m.getX(i) * Math.sign(pos.getX(i)), 0) / o.beside.length,
    }));
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const o = outer[rowOf(y)];
        if (!o || pos.getZ(i) > o.mid || Math.abs(x) >= o.x) continue;
        const k = 1 - smooth(clamp01((y - hem - 0.14) / 0.09));
        if (k <= 0) continue;
        own.setZ(i, lerp(pos.getZ(i), o.z, 0.9 * k)); // not all the way: the fold inside stays behind the cloth
        if (k > 0.5) straight.add(i);
        moves.forEach((m, s) => {
            const far = outerMoves[s][rowOf(y)];
            m.setZ(i, lerp(m.getZ(i), Math.min(m.getZ(i), far.z), k));
            m.setX(i, lerp(m.getX(i), (x / o.x) * far.x, k)); // evenly between the two sides
        });
        const n = new THREE.Vector3(lerp(normal.getX(i), 0, k), normal.getY(i), lerp(normal.getZ(i), -1, k)).normalize();
        normal.setXYZ(i, n.x, n.y, n.z);
    }
    // the fold's own walls now lie flat between the cloth: leave out those that turned round
    const t = trianglesOf(whole);
    const keep = [];
    for (let i = 0; i < t.length; i += 3) {
        const [p, q, s] = [t[i], t[i + 1], t[i + 2]];
        const front = (own.getX(q) - own.getX(p)) * (own.getY(s) - own.getY(p)) - (own.getX(s) - own.getX(p)) * (own.getY(q) - own.getY(p));
        if (front > 0 && straight.has(p) && straight.has(q) && straight.has(s)) continue;
        keep.push(p, q, s);
    }
    const g = withTriangles(whole, keep);
    g.setAttribute("position", own);
    g.setAttribute("normal", normal);
    if (moves.length) g.morphAttributes.position = moves;
    spanned.set(whole, g);
    spanned.set(g, g);
    return g;
}

const lowest = (meshes) => Math.min(Infinity, ...meshes.map((m) => boxOf(wholeOf(m)).min.y));

/** worn: [{ kind, meshes }] for everything on one avatar; skin: its skin meshes. */
export function layerClothes(worn, skin) {
    const of = (kind) => worn.filter((w) => w.kind === kind).flatMap((w) => w.meshes);
    const bottoms = of("bottom");
    const full = of("full");
    const longs = [...bottoms, ...full];
    const tops = [...of("top"), ...full.filter((m) => !isSkirt(m))];
    for (const m of tops) m.userData.xcWhole = spanBack(wholeOf(m));
    const hem = lowest(tops);
    const leg = lowest(longs);
    const waist = Math.max(-Infinity, ...longs.filter(isSkirt).map((m) => boxOf(wholeOf(m)).max.y));

    const outer = waist > -Infinity ? longs.filter(isSkirt) : tops;
    setRank(of("shoes"), -0.5, -2);
    setRank([...longs, ...tops].filter((m) => !outer.includes(m)), -1, -8);
    setRank([...outer, ...of("acc")], -4, -40);

    for (const m of longs) {
        if (isSkirt(m)) fitMesh(m, { skirt: true, tops });
        else if (bottoms.includes(m)) {
            fitMesh(m, hem < Infinity ? { above: hem + 0.07, from: hem - 0.015, depth: 0.012, up: true } : {});
        }
    }
    for (const m of tops) fitMesh(m, waist > -Infinity ? { below: waist - 0.12, from: waist, depth: 0.022 } : {});
    // in a long step the knee came out through the skirt
    // and tight trousers let the skin and the sock through round the ankle: draw them in a little
    const ankle = { from: leg - 0.01, depth: 0.012, up: true };
    for (const m of skin) {
        if (m.userData.xcRegion === "Leg") fitMesh(m, leg < Infinity ? { above: leg + 0.05, ...ankle } : {});
        // Shop clothes keep the torso's skin for the collar. Lower down nobody sees it, but it came
        // out of the shirt's front and, below the shirt, out of the trousers at the back.
        else if (m.userData.xcRegion === "Torso") {
            fitMesh(m, hem < Infinity ? { below: jointAt(m, boneIndex(m, "Neck")).y - COLLAR } : {});
        }
    }
    // shorts and skirts end high: the whole sock stays
    for (const m of of("shoes")) fitMesh(m, leg < 0.3 ? { above: leg + 0.03, ...(bottoms.length ? ankle : {}) } : {}); // a suit ends inside the shoe
}

// ------------------------------------------------------------------ skin

const NECK_RADIUS = 0.115;
const NECK_BELOW = 0.07;
const skinParts = new WeakMap(); // loaded geometry -> its parts

/** Splits triangles by a test on their three corners. */
function split(geometry, triangles, inside) {
    const pos = geometry.attributes.position;
    const yes = [];
    const no = [];
    for (let i = 0; i < triangles.length; i += 3) {
        const t = triangles.slice(i, i + 3);
        (inside(t.map((k) => new THREE.Vector3().fromBufferAttribute(pos, k))) ? yes : no).push(...t);
    }
    return [yes, no];
}

const nearJoints = (mesh, names, radius) => {
    const at = mesh.skeleton.bones.flatMap((b, i) => (names.includes(b.name.replace(/^mixamorig:?/, "")) ? [jointAt(mesh, i)] : []));
    return ([a, b, c]) => {
        const middle = a.clone().add(b).add(c).divideScalar(3);
        return at.some((p) => p.distanceTo(middle) < radius);
    };
};

/**
 * Collars, cuffs and open armholes end a little before the skin that stays visible begins, and one
 * could look through the avatar there. So the skin round the neck and the wrists always stays, and
 * the skin round the armpits is a part of its own, for clothes without sleeves.
 * Returns the extra meshes; the region of a mesh is in userData.xcRegion.
 */
export function splitSkin(mesh) {
    const region = (mesh.material?.name || "").replace(/^XC_Skin/, "");
    if (region === mesh.material?.name) return [];
    mesh.userData.xcRegion = region;
    if (region !== "Torso" && region !== "ForeArm") return [];

    const whole = mesh.geometry;
    let parts = skinParts.get(whole);
    if (!parts) {
        const all = trianglesOf(whole);
        if (region === "ForeArm") {
            const [wrist, rest] = split(whole, all, nearJoints(mesh, ["LeftHand", "RightHand"], 0.075));
            parts = { rest, extra: { Wrist: wrist } };
        } else {
            const neck = jointAt(mesh, boneIndex(mesh, "Neck"));
            const [collar, below] = split(whole, all, (tri) =>
                tri.every((p) => p.distanceTo(neck) <= NECK_RADIUS && p.y >= neck.y - NECK_BELOW)
            );
            const [armholes, rest] = split(whole, below, nearJoints(mesh, ["LeftArm", "RightArm"], 0.13));
            parts = { rest, extra: { Neck: collar, Armholes: armholes } };
        }
        parts.rest = withTriangles(whole, parts.rest);
        for (const name of Object.keys(parts.extra)) parts.extra[name] = withTriangles(whole, parts.extra[name]);
        skinParts.set(whole, parts);
    }
    mesh.geometry = parts.rest;
    return Object.entries(parts.extra).map(([name, geometry]) => {
        const part = new THREE.SkinnedMesh(geometry, mesh.material);
        part.name = `${mesh.name}_${name}`;
        part.position.copy(mesh.position);
        part.quaternion.copy(mesh.quaternion);
        part.scale.copy(mesh.scale);
        part.bind(mesh.skeleton, mesh.bindMatrix);
        part.morphTargetDictionary = { ...mesh.morphTargetDictionary };
        part.userData.xcRegion = name;
        return part;
    });
}
