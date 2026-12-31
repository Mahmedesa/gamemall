import { useEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { cleaners, moveCleaners } from "./cleanerRoute";
import { drawnPlayers } from "./OtherPlayers";

const URL = { male: "/Models/mall/cleaner_male.glb", female: "/Models/mall/cleaner_female.glb" };
const noHit = () => null; // the camera goes through instead of jumping closer to the avatar
const HEARD = 7;          // metres
const LOUD = 0.035;       // under the mall's own sound

/** The quiet hum of a machine, made here (no sound file). */
function startHum() {
    const ctx = new AudioContext();
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(ctx.destination);

    const low = ctx.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 420;
    low.connect(out);

    for (const [hz, level] of [[92, 0.5], [184, 0.25]]) {
        const tone = ctx.createOscillator();
        const gain = ctx.createGain();
        tone.type = "triangle";
        tone.frequency.value = hz;
        gain.gain.value = level;
        tone.connect(gain).connect(low);
        tone.start();
    }

    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    const brush = ctx.createBufferSource();
    brush.buffer = noise;
    brush.loop = true;
    brush.connect(low);
    brush.start();
    return { ctx, out };
}

export default function Cleaners({ avatarMeshRef, soundOn }) {
    const male = useGLTF(URL.male).scene;
    const female = useGLTF(URL.female).scene;
    const hum = useRef(null);

    // every machine is its own copy, all with the same shapes and picture
    const copies = useMemo(() => cleaners.map((c) => {
        const scene = (c.model === "male" ? male : female).clone(true);
        const brushes = [];
        scene.traverse((o) => {
            o.raycast = noHit;
            if (o.name.startsWith("Brush")) brushes.push(o);
        });
        return { scene, brushes };
    }), [male, female]);

    useEffect(() => () => { hum.current?.ctx.close(); hum.current = null; }, []);

    useFrame((_, delta) => {
        const me = avatarMeshRef.current?.position;
        moveCleaners(Date.now() / 1000, delta, me ? [me, ...drawnPlayers.values()] : [...drawnPlayers.values()]);

        let nearest = Infinity;
        cleaners.forEach((c, i) => {
            const { scene, brushes } = copies[i];
            scene.position.set(c.x, c.y, c.z);
            scene.rotation.y = c.heading;
            brushes.forEach((b, k) => { b.rotation.y += (k ? 5 : -5) * Math.min(1, c.v / 0.5) * delta; });
            if (me && Math.abs(me.y - c.y) < 1.5) nearest = Math.min(nearest, Math.hypot(me.x - c.x, me.z - c.z));
        });

        const level = soundOn ? LOUD * Math.max(0, 1 - nearest / HEARD) : 0;
        // before the first click a browser gives no sound
        if (!hum.current && level > 0 && navigator.userActivation?.hasBeenActive) hum.current = startHum();
        if (hum.current) hum.current.out.gain.setTargetAtTime(level, hum.current.ctx.currentTime, 0.3);
    });

    return copies.map(({ scene }, i) => <primitive key={i} object={scene} />);
}

useGLTF.preload(URL.male);
useGLTF.preload(URL.female);
