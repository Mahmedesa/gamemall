import { Component, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Billboard, Text } from "@react-three/drei";

import XCityAvatarModel from "../../avatar/XCityAvatarModel";
import useAvatarAssets from "../../avatar/useAvatarAssets";
import { API_ROOT } from "../../Api/serverBase";
import { bumpsIntoCleaner } from "./cleanerRoute";
import { PEOPLE_GAP, RUN_ABOVE, RUN_SPEED, WALK_SPEED } from "./mallPlan";
import { t } from "../../i18n";

/*
|--------------------------------------------------------------------------
| Other customers in the mall (web and the mobile app see each other)
|--------------------------------------------------------------------------
| Every ~0.8 s (when I moved, or every 3 s anyway) I post my position to
| POST /api/mall/presence and get back everyone else in the same place
| (the mall, or the same store). Their avatar look is fetched once per
| profile version from /api/mall/presence/avatars.
|
| My account may be open on a second device (the phone app). The one moved last leads;
| the server sends its place back as "me" and this page follows it (followRef).
|--------------------------------------------------------------------------
*/

const SEND_MS = 800;
const HEARTBEAT_MS = 1500;
const VIEW_STEP = 0.052; // 3 degrees

const newDeviceId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");

// where the others are drawn right now (id -> position), so nobody walks through them
export const drawnPlayers = new Map();

/** Would the step from -> to push into another visitor or a cleaning machine? Walking apart is always allowed. */
export function bumpsIntoPlayer(from, to) {
    for (const p of drawnPlayers.values()) {
        if (Math.abs(p.y - to[1]) > 1.5) continue;
        const next = Math.hypot(p.x - to[0], p.z - to[2]);
        if (next < PEOPLE_GAP && next < Math.hypot(p.x - from.x, p.z - from.z)) return true;
    }
    return bumpsIntoCleaner(from, to);
}

export const isPlayerAt = ([x, y, z]) => bumpsIntoPlayer({ x: Infinity, z: Infinity }, [x, y, z]);

/**
 * Somebody already stands where this visit (or shop) begins: the place one step aside.
 * null when the spot is free, or nothing beside it is. The app has the same (PlayerPlace.cs, StandBeside).
 */
export function besideOthers([x, y, z], turn, others, canStand) {
    const taken = (px, pz) => others.some((o) => Math.abs(o.y - y) <= 1.5 && Math.hypot(o.x - px, o.z - pz) < PEOPLE_GAP);
    if (!taken(x, z)) return null;

    for (let r = 1; r <= 3; r += 0.5) {
        for (const side of [90, -90, 60, -60, 120, -120, 180, 0]) {
            const a = turn + (side * Math.PI) / 180;
            const at = (d) => [x + d * Math.sin(a), y, z + d * Math.cos(a)];
            const [px, , pz] = at(r);
            if (taken(px, pz)) continue;

            let open = true; // nothing between here and there
            for (let d = 0.25; open && d <= r; d += 0.25) open = canStand(at(d));
            if (open) return at(r);
        }
    }
    return null;
}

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

/**
 * Sends my position and returns the other players (with their avatar look when known).
 *
 * avatarRef.current.userData.drivenAt: when the customer last moved the avatar on this page.
 * followRef: set to the leading device's place while another device leads, else null.
 * canStand(point): can an avatar stand there?
 * canFollow: false while a window is open or the avatar walks in; onScene(me): the leader
 * is in another place (a shop, or back in the mall).
 */
export function useMallPresence({ token, enabled, avatarRef, scene, followRef, canFollow, canStand, getView, onScene }) {
    const latest = useRef({});
    latest.current = { scene, canFollow, canStand, getView, onScene };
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
        let inputSentAt = 0;
        let following = false;
        let metIn = null; // the place where the others were first seen
        const device = newDeviceId();

        const tick = async () => {
            if (!alive || busy || document.hidden) return;
            const obj = avatarRef.current;
            if (!obj) return;

            const { scene } = latest.current;
            const now = Date.now();
            const started = performance.now();
            const input = (obj.userData.drivenAt || 0) > inputSentAt;
            const view = latest.current.getView?.() ?? null;
            const p = obj.position;
            const rot = obj.rotation?.y || 0;
            const moved = !last || Math.hypot(p.x - last.x, p.z - last.z) > 0.05 || Math.abs(rot - last.rot) > 0.05 || last.scene !== scene ||
                (view !== null && Math.abs(view - (last.view ?? 9)) > VIEW_STEP);
            if (!moved && !input && !following && now - lastSent < HEARTBEAT_MS) return;

            const speed = last ? Math.hypot(p.x - last.x, p.z - last.z) / Math.max((now - lastSent) / 1000, 0.1) : 0;
            busy = true;
            try {
                const data = await api("/api/mall/presence", token, {
                    method: "POST",
                    signal: AbortSignal.timeout(8000), // a request that hangs must not stop the updates
                    body: JSON.stringify({
                        scene,
                        x: +p.x.toFixed(2),
                        y: +p.y.toFixed(2),
                        z: +p.z.toFixed(2),
                        rot_y: +rot.toFixed(3),
                        state: speed > RUN_ABOVE ? "run" : speed > 0.3 ? "walk" : "idle",
                        client: "web",
                        device,
                        input,
                        view: view === null ? null : +view.toFixed(3),
                    }),
                });
                lastSent = now;
                last = { x: p.x, z: p.z, rot, scene, view };
                inputSentAt = Math.max(inputSentAt, started);
                if (!alive) return;

                const me = data?.me;
                following = !!me && !me.mine;
                // an answer from before the customer's last step is out of date
                if (!following || !latest.current.canFollow || (obj.userData.drivenAt || 0) > started) {
                    followRef.current = null;
                } else {
                    if (me.scene !== latest.current.scene) latest.current.onScene(me);
                    followRef.current = me;
                }

                const list = data?.players || [];
                if (metIn !== scene && scene === latest.current.scene && latest.current.canFollow) {
                    metIn = scene;
                    // the last device stays the leader until this one moves, also when it was closed long ago:
                    // where it stands still, at this very place, it does not count
                    const led = following && (me.state !== "idle" || Math.hypot(me.x - p.x, me.z - p.z) > 0.5);
                    const stands = !led && (obj.userData.drivenAt || 0) < started - 1000;
                    const aside = stands && besideOthers([p.x, p.y, p.z], rot, list, latest.current.canStand);
                    if (aside) {
                        p.set(...aside);
                        followRef.current = null;
                        obj.userData.drivenAt = performance.now(); // this device leads now
                    }
                }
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
                body: JSON.stringify({ leave: true, client: "web", device }),
            }).catch(() => {});
        };
        window.addEventListener("pagehide", leave);

        return () => {
            alive = false;
            clearInterval(timer);
            window.removeEventListener("pagehide", leave);
            followRef.current = null;
            leave();
        };
    }, [token, enabled, avatarRef, followRef]);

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

function RemoteBody({ profile, isMovingRef, speedRef }) {
    const look = profile || DEFAULT_LOOK;
    const { status, assets, measure } = useAvatarAssets(look.bodyType);
    if (status !== "ready") return null;
    return <XCityAvatarModel profile={look} assets={assets} measure={measure} isMovingRef={isMovingRef} speedRef={speedRef} />;
}

function RemotePlayer({ player }) {
    const group = useRef();
    const target = useRef({ x: player.x, y: player.y, z: player.z, rot: player.rot_y });
    const isMovingRef = useRef(false);
    const speedRef = useRef(0);

    useEffect(() => () => drawnPlayers.delete(player.id), [player.id]);

    target.current = { x: player.x, y: player.y, z: player.z, rot: player.rot_y };
    isMovingRef.current = player.state !== "idle";
    speedRef.current = player.state === "run" ? RUN_SPEED : WALK_SPEED;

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
        drawnPlayers.set(player.id, g.position);
    });

    return (
        <group ref={group} position={[player.x, player.y, player.z]} rotation={[0, player.rot_y, 0]}>
            <Skip>
                <Suspense fallback={null}>
                    <RemoteBody profile={player.profile} isMovingRef={isMovingRef} speedRef={speedRef} />
                </Suspense>
            </Skip>
            {/* its own Suspense: while the letters load, the person still stands here */}
            <Suspense fallback={null}>
            <Billboard position={[0, 2.15, 0]}>
                <Text fontSize={0.22} color="#ffffff" outlineWidth={0.02} outlineColor="#1e1b4b" anchorY="bottom">
                    {player.name || t("Customer")}
                    {player.client === "app" ? t(" (app)") : ""}
                </Text>
            </Billboard>
            </Suspense>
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
