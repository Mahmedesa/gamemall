import { Component, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Billboard, Text } from "@react-three/drei";

import XCityAvatarModel from "../../avatar/XCityAvatarModel";
import useAvatarAssets from "../../avatar/useAvatarAssets";
import { API_ROOT } from "../../Api/serverBase";

/*
|--------------------------------------------------------------------------
| Other customers in the mall (web and the mobile app see each other)
|--------------------------------------------------------------------------
| Every ~0.8 s (when I moved, or every 3 s anyway) I post my position to
| POST /api/mall/presence and get back everyone else in the same place
| (the mall, or the same store). Their avatar look is fetched once per
| profile version from /api/mall/presence/avatars.
|--------------------------------------------------------------------------
*/

const SEND_MS = 800;
const HEARTBEAT_MS = 3000;

async function api(path, token, options = {}) {
    const res = await fetch(`${API_ROOT}${path}`, {
        ...options,
        headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) throw new Error(json?.message || `HTTP ${res.status}`);
    return json.data;
}

/** Sends my position and returns the other players (with their avatar look when known). */
export function useMallPresence({ token, enabled, avatarRef, scene }) {
    const [players, setPlayers] = useState([]);
    const looks = useRef({}); // id -> { v, profile }
    const [, setLooksVersion] = useState(0);

    useEffect(() => {
        if (!token || !enabled) {
            setPlayers([]);
            return undefined;
        }

        let alive = true;
        let busy = false;
        let lastSent = 0;
        let last = null;

        const tick = async () => {
            if (!alive || busy || document.hidden) return;
            const obj = avatarRef.current;
            if (!obj) return;

            const now = Date.now();
            const p = obj.position;
            const rot = obj.rotation?.y || 0;
            const moved = !last || Math.hypot(p.x - last.x, p.z - last.z) > 0.05 || Math.abs(rot - last.rot) > 0.05 || last.scene !== scene;
            if (!moved && now - lastSent < HEARTBEAT_MS) return;

            const speed = last ? Math.hypot(p.x - last.x, p.z - last.z) / Math.max((now - lastSent) / 1000, 0.1) : 0;
            busy = true;
            try {
                const data = await api("/api/mall/presence", token, {
                    method: "POST",
                    body: JSON.stringify({
                        scene,
                        x: +p.x.toFixed(2),
                        y: +p.y.toFixed(2),
                        z: +p.z.toFixed(2),
                        rot_y: +rot.toFixed(3),
                        state: speed > 8 ? "run" : speed > 0.3 ? "walk" : "idle",
                        client: "web",
                    }),
                });
                lastSent = now;
                last = { x: p.x, z: p.z, rot, scene };
                if (!alive) return;

                const list = data?.players || [];
                setPlayers(list);

                // fetch the look of players we have not seen at this profile version
                const need = list.filter((pl) => looks.current[pl.id]?.v !== pl.v).map((pl) => pl.id);
                if (need.length) {
                    const docs = await api(`/api/mall/presence/avatars?ids=${need.join(",")}`, token);
                    for (const pl of list) {
                        if (need.includes(pl.id)) looks.current[pl.id] = { v: pl.v, profile: docs?.[pl.id] || null };
                    }
                    if (alive) setLooksVersion((n) => n + 1);
                }
            } catch (e) {
                // a failed tick is retried on the next one
            } finally {
                busy = false;
            }
        };

        const timer = setInterval(tick, SEND_MS);
        tick();

        const leave = () => {
            fetch(`${API_ROOT}/api/mall/presence`, {
                method: "POST",
                keepalive: true,
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ leave: true }),
            }).catch(() => {});
        };
        window.addEventListener("pagehide", leave);

        return () => {
            alive = false;
            clearInterval(timer);
            window.removeEventListener("pagehide", leave);
            leave();
        };
    }, [token, enabled, scene, avatarRef]);

    return players.map((pl) => ({ ...pl, profile: looks.current[pl.id]?.profile || null }));
}

class Skip extends Component {
    state = { failed: false };
    static getDerivedStateFromError() {
        return { failed: true };
    }
    componentDidCatch(e) {
        console.warn("Other player skipped:", e?.message || e);
    }
    render() {
        return this.state.failed ? null : this.props.children;
    }
}

const DEFAULT_LOOK = { bodyType: "male", schema: 1 };

function RemoteBody({ profile, isMovingRef }) {
    const look = profile || DEFAULT_LOOK;
    const { status, assets, measure } = useAvatarAssets(look.bodyType);
    if (status !== "ready") return null;
    return <XCityAvatarModel profile={look} assets={assets} measure={measure} isMovingRef={isMovingRef} />;
}

function RemotePlayer({ player }) {
    const group = useRef();
    const target = useRef({ x: player.x, y: player.y, z: player.z, rot: player.rot_y });
    const isMovingRef = useRef(false);

    target.current = { x: player.x, y: player.y, z: player.z, rot: player.rot_y };
    isMovingRef.current = player.state !== "idle";

    useFrame((_, dt) => {
        const g = group.current;
        if (!g) return;
        const t = target.current;
        const k = 1 - Math.exp(-dt * 8); // smooth toward the last reported spot
        if (Math.hypot(t.x - g.position.x, t.z - g.position.z) > 15) {
            g.position.set(t.x, t.y, t.z); // jumped (escalator, store door): no slide across the mall
        } else {
            g.position.x += (t.x - g.position.x) * k;
            g.position.y += (t.y - g.position.y) * k;
            g.position.z += (t.z - g.position.z) * k;
        }
        let d = t.rot - g.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        g.rotation.y += d * k;
    });

    return (
        <group ref={group} position={[player.x, player.y, player.z]} rotation={[0, player.rot_y, 0]}>
            <Skip>
                <Suspense fallback={null}>
                    <RemoteBody profile={player.profile} isMovingRef={isMovingRef} />
                </Suspense>
            </Skip>
            <Billboard position={[0, 2.15, 0]}>
                <Text fontSize={0.22} color="#ffffff" outlineWidth={0.02} outlineColor="#1e1b4b" anchorY="bottom">
                    {player.name || "Customer"}
                    {player.client === "app" ? " (app)" : ""}
                </Text>
            </Billboard>
        </group>
    );
}

/** Draws the other players inside the 3D scene. */
export default function OtherPlayers({ players }) {
    const list = useMemo(() => players || [], [players]);
    return (
        <>
            {list.map((pl) => (
                <RemotePlayer key={pl.id} player={pl} />
            ))}
        </>
    );
}
