import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

/*
 * The lights of the shop and advert signs go on and off slowly, once in 5 seconds (never
 * faster: flashing can harm people). The names and pictures stay as they are, so they can
 * always be read. Only glowing material, no real lights: their number must not change.
 * The app has the same (MallExtras.cs, numbers in handoff\\round3_shared_2026-12-31.md).
 */
const SECONDS = 5;
const RUN_SECONDS = 7;
const cache = new Map();

/** One material for all signs of this colour, strength and group (0, 1, 2). */
export function signLed(color, strength, group) {
    const key = `${color}|${strength}|${group}`;
    if (!cache.has(key)) {
        const material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: strength });
        cache.set(key, { material, strength, group });
    }
    return cache.get(key).material;
}

const glow = (seconds, group) => 0.12 + 0.88 * (0.5 + 0.5 * Math.sin(2 * Math.PI * (seconds / SECONDS + group / 3)));

/** Runs the lights, and a small light along the top of every shop sign. */
export default function SignLights({ stores }) {
    const runners = useRef(null);
    const box = useMemo(() => new THREE.BoxGeometry(0.55, 0.09, 0.09), []);
    const white = useMemo(() => new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false }), []);
    const places = useMemo(
        () => stores.map((s) => {
            const height = s.height || 5.5;
            return {
                at: new THREE.Vector3(...s.position),
                turn: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.rotation || 0),
                reach: Math.min((s.width || 6) * 0.8, 7) / 2 - 0.25,
                y: height * 0.9 + 0.36,
                z: (s.depth || 10) / 2 + 0.21,
                late: (Number(s.storeId) || 0) * 0.37,
            };
        }),
        [stores]
    );
    useEffect(() => () => { box.dispose(); white.dispose(); }, [box, white]);
    const tmp = useMemo(() => ({ m: new THREE.Matrix4(), p: new THREE.Vector3(), one: new THREE.Vector3(1, 1, 1) }), []);

    useFrame(({ clock }) => {
        const now = clock.elapsedTime;
        for (const { material, strength, group } of cache.values()) material.emissiveIntensity = strength * glow(now, group);
        const mesh = runners.current;
        if (!mesh) return;
        places.forEach((s, i) => {
            const x = s.reach * Math.sin(2 * Math.PI * (now / RUN_SECONDS + s.late));
            tmp.p.set(x, s.y, s.z).applyQuaternion(s.turn).add(s.at);
            mesh.setMatrixAt(i, tmp.m.compose(tmp.p, s.turn, tmp.one));
        });
        mesh.instanceMatrix.needsUpdate = true;
    });

    if (!places.length) return null;
    return <instancedMesh key={places.length} ref={runners} args={[box, white, places.length]} frustumCulled={false} raycast={() => null} />;
}
