import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import WalkEdges from "../Componant/Mall/WalkEdges";
import { DOOR_RANGE, ESCALATORS, INSIDE_DOOR, RIDE_SPEED, atMainDoor, doorDistance, isWalkable, nearestFree, shopPlacement, stairsDistance, worldToStoreLocal } from "../Componant/Mall/mallPlan";
import { forgetPlace, keepPlace, readPlace } from "../Componant/Mall/savedPlace";
import ExitDoor from "../Componant/Mall/ExitDoor";
import { getProductPricing } from "../Componant/Mall/pricing";
import LoadingScreen from "../Componant/LoadingScreen";
import { Suspense, useEffect, useState, useRef, useMemo } from "react";
import * as THREE from "three";

import GroundFloor from "../Componant/Mall/GroundFloor";
import SecondFloor from "../Componant/Mall/SecondFloor";
import Atrium from "../Componant/Mall/Atrium";
import AtriumRailing from "../Componant/Mall/AtriumRailing";
import Escalators from "../Componant/Mall/Escalators";
import VerticalCores from "../Componant/Mall/VerticalCores";
import MainEntrance from "../Componant/Mall/MainEntrance";
import MallFloor from "../Componant/Mall/MallFloor";
import MallDetails from "../Componant/Mall/MallDetails";
import SecondFloorShell from "../Componant/Mall/SecondFloorShell";
import MallFacade from "../Componant/Mall/MallFacade";
import MallLighting from "../Componant/Mall/MallLighting";
import Avatar from "../Componant/Mall/Avatar";
import StoreInterior from "../Componant/Mall/StoreInterior";
import AvatarCustomizer from "../Componant/Mall/AvatarCustomizer";
import { ChangePassword } from "../Componant/Auth/PasswordForms";
import { SecurityGate, Toilets } from "../Componant/Mall/MallExtras";
import SignLights from "../Componant/Mall/signLights";
import Cleaners from "../Componant/Mall/Cleaners";
import TryOnPanel from "../Componant/Mall/TryOnPanel";
import { canTryOn, withoutTryOn } from "../avatar/wardrobe";
import { loadProfile, saveProfile } from "../avatar/avatarApi";
import { useAuth } from "../context/AuthContext";
import { requestRental } from "../Api/rentalApi";
import { readApiError } from "../Api/apiError";
import { vendorStatus } from "../Componant/Vendor/vendorStatus";
import { createStoreLayout } from "../Componant/Mall/StoreLayout";
import CartPanel from "../Componant/Mall/Cart/CartPanel";
import MyOrders from "../Componant/Mall/Order/MyOrders";
import { API_ROOT, SERVER_ROOT } from "../Api/serverBase";
import VoiceChat from "../Componant/Mall/VoiceChat";
import useMallSound from "../Componant/Mall/useMallSound";
import MallAdvertisements from "../Componant/Mall/MallAdvertisements";
import OtherPlayers, { isPlayerAt, useMallPresence } from "../Componant/Mall/OtherPlayers";
import { dir, locale, pick, t } from "../i18n";
import LangSwitch from "../i18n/LangSwitch";



// The customer starts outside the door and walks into the mall on their own.
const MALL_ENTRANCE_SPAWN = [0, 0, -65];
const INTRO_JOYSTICK = { x: 0, z: -1 };    // same input as the touch joystick: straight ahead
const INTRO_TIMEOUT = 14;                  // seconds, then the avatar is placed inside

// Customers who stand close to each other can talk. Off unless VITE_VOICE_CHAT=1 (see .env.example).
const VOICE_CHAT_ON = import.meta.env.VITE_VOICE_CHAT === "1";

const API_BASE_URL = API_ROOT;
const SERVER_BASE_URL = SERVER_ROOT;
function getStoreLogoUrl(path) {
    if (!path) return null;

    if (/^https?:\/\//i.test(path)) {
        return path;
    }

    const cleanPath = String(path)
        .replace(/^\/+/, "")
        .replace(/^server\//, "");

    return `${SERVER_BASE_URL}/${cleanPath}`;
}

function mapApiStore(store) {
    const code = store.store_code || store.shop_name;
    const { position, rotation } = shopPlacement([
        Number(store.position_x) || 0,
        Number(store.position_y) || 0,
        Number(store.position_z) || 0,
    ]);

    return {
        id: code,

        position,
        rotation,

        width: Number(store.width) || 6,
        depth: Number(store.depth) || 10,
        height: Number(store.height) || 5.5,

        storeId: store.store_id,
        storeCode: store.store_code,
        storeName: store.shop_name,
        storeStatus: store.store_status,
        vendorId: store.Vendors_com_id,
        shopLogo: getStoreLogoUrl(store.shop_logo),
        shopSpecializes: store.shop_specializes,
        storeRating: store.store_rating || {
    average_rating: 0,
    reviews_count: 0,
},
monthlyRent: Number(store.monthly_rent) || 0,
rentCurrencyTypeId: Number(store.rent_currency_type_id) || 0,
    };
}

function getCustomerPrice(item, product = null) {
    const originalPrice = Number(
        item?.selling_price ?? item?.original_price ?? 0
    );

    const discountEnabled =
        Number(item?.discount_enabled ?? product?.discount_enabled ?? 0) === 1;

    // نفضّل السعر النهائي المحسوب من الـ Backend
    if (
        discountEnabled &&
        item?.final_price !== undefined &&
        item?.final_price !== null
    ) {
        return {
            originalPrice,
            finalPrice: Number(item.final_price),
            discountAmount: Number(
                item.discount_amount ?? originalPrice - Number(item.final_price)
            ),
            hasDiscount: Number(item.final_price) < originalPrice,
        };
    }

    if (!discountEnabled) {
        return {
            originalPrice,
            finalPrice: originalPrice,
            discountAmount: 0,
            hasDiscount: false,
        };
    }

    const discountType =
        item?.discount_type || product?.discount_type || "percentage";

    const discountValue = Number(
        item?.discount_value ?? product?.discount_value ?? 0
    );

    let discountAmount = 0;

    if (discountType === "percentage") {
        discountAmount = originalPrice * (discountValue / 100);
    } else if (discountType === "fixed") {
        discountAmount = discountValue;
    }

    discountAmount = Math.min(
        Math.max(0, discountAmount),
        originalPrice
    );

    const finalPrice = Math.max(0, originalPrice - discountAmount);

    return {
        originalPrice,
        finalPrice,
        discountAmount,
        hasDiscount: discountAmount > 0,
    };
}

/* =========================================================
   MOBILE DETECTION HOOK
========================================================= */

function isMobileDevice() {
    if (typeof window === "undefined") return false;

    const smallScreen = window.innerWidth <= 820;
    const touchCapable =
        "ontouchstart" in window ||
        (navigator.maxTouchPoints && navigator.maxTouchPoints > 0);

    return smallScreen && touchCapable;
}

function useIsMobile() {
    const [isMobile, setIsMobile] = useState(() => isMobileDevice());

    useEffect(() => {
        const handleResize = () => setIsMobile(isMobileDevice());

        window.addEventListener("resize", handleResize);
        window.addEventListener("orientationchange", handleResize);

        return () => {
            window.removeEventListener("resize", handleResize);
            window.removeEventListener("orientationchange", handleResize);
        };
    }, []);

    return isMobile;
}

// Phone-width layout flag (works while resizing / rotating too, not just on first load).
function useIsNarrow(maxWidth = 640) {
    const [narrow, setNarrow] = useState(
        () => typeof window !== "undefined" && window.innerWidth <= maxWidth
    );

    useEffect(() => {
        const handleResize = () => setNarrow(window.innerWidth <= maxWidth);
        handleResize();
        window.addEventListener("resize", handleResize);
        window.addEventListener("orientationchange", handleResize);
        return () => {
            window.removeEventListener("resize", handleResize);
            window.removeEventListener("orientationchange", handleResize);
        };
    }, [maxWidth]);

    return narrow;
}

/* =========================================================
   CAMERA FOLLOWER
========================================================= */

// where the camera starts: this far behind the avatar and this high (metres)
const START_BEHIND = 4.8;
const START_HEIGHT = 2.9;

// looking around with the mouse, no button held
const LOOK_PER_HEIGHT = Math.PI * 1.1;  // radians for a move as long as the picture is high
const EDGE_ZONE = 0.12;                 // while walking, the camera keeps turning near the left / right edge
const EDGE_TURN = 1.5;                  // radians per second at the very edge

const MIN_DISTANCE = 2;

/**
 * How far the camera can go from `from` along `dir` before a side, the back or the ceiling
 * of the shop. The front is open: there it may stand outside and look in, as in the mall.
 */
function roomDistance(from, dir, store) {
    const gap = 0.35;
    const p = worldToStoreLocal([from.x, from.y, from.z], store);
    const tip = worldToStoreLocal([from.x + dir.x, from.y, from.z + dir.z], store);
    const along = (start, step, limit) => {
        if (Math.abs(step) < 1e-6) return Infinity;
        return Math.max(((step > 0 ? limit : -limit) - start) / step, 0);
    };
    const sides = Math.min(
        along(p.x, tip.x - p.x, store.width / 2 - gap),
        dir.y > 1e-6 ? (store.position[1] + (store.height || 5.5) - gap - from.y) / dir.y : Infinity
    );
    const toFront = tip.z > p.z;
    // out of the front only when it is clear of the ends of the side walls
    const toEnd = along(p.z, tip.z - p.z, store.depth / 2 + (toFront ? gap : -gap));
    return Math.max(0.6, toFront && toEnd < sides ? Infinity : Math.min(sides, toEnd));
}

function CameraFollower({ avatarMeshRef, controlsRef, isInsideStore = false, activeStore = null, isRiding = false, followRef }) {
    const prevAvatarPos = useRef(null);
    const { scene, camera, gl } = useThree();
    const look = useRef({ yaw: 0, pitch: 0, x: null, y: null, edge: 0, last: 0 });
    const raycaster = useMemo(() => new THREE.Raycaster(), []);
    const frameCount = useRef(0);

    // the distance the user picked with zoom; the camera only comes closer than this
    // while a real wall is between it and the avatar, then eases back out
    const desiredDist = useRef(null);
    const allowedDist = useRef(null);
    const userActive = useRef(false);
    const settleFrames = useRef(0);
    const zoomed = useRef(false);

    useEffect(() => {
        const controls = controlsRef.current;
        if (!controls) return;

        // OrbitControls applies a wheel/pinch zoom on its next update(), so the new
        // distance is read a few frames after the gesture ends (see useFrame)
        // only a zoom changes the wanted distance: turning while a wall holds the camera
        // close must not make "close" the new distance
        const onStart = () => { userActive.current = true; };
        const onEnd = () => {
            userActive.current = false;
            if (zoomed.current) settleFrames.current = 6;
            zoomed.current = false;
        };
        const onWheel = () => { zoomed.current = true; };
        const onTouch = (e) => { if (e.touches.length > 1) zoomed.current = true; };
        const canvas = gl.domElement;
        canvas.addEventListener("wheel", onWheel, { capture: true, passive: true });
        canvas.addEventListener("touchmove", onTouch, { passive: true });

        controls.addEventListener("start", onStart);
        controls.addEventListener("end", onEnd);

        return () => {
            canvas.removeEventListener("wheel", onWheel, { capture: true });
            canvas.removeEventListener("touchmove", onTouch);
            controls.removeEventListener("start", onStart);
            controls.removeEventListener("end", onEnd);
        };
    }, [controlsRef, gl]);

    // The mouse turns the camera without holding a button, in the mall and in the shops.
    useEffect(() => {
        const canvas = gl.domElement;
        const l = look.current;

        const onLeave = () => {
            l.x = l.y = null;
            l.edge = 0;
        };

        const onMove = (e) => {
            if (e.pointerType !== "mouse") return;
            // buttons: OrbitControls is dragging
            if (e.buttons) {
                onLeave();
                return;
            }

            const rect = canvas.getBoundingClientRect();
            if (l.x !== null) {
                const k = LOOK_PER_HEIGHT / rect.height;
                l.yaw -= (e.clientX - l.x) * k;
                l.pitch -= (e.clientY - l.y) * k * 0.5;
                l.last = performance.now();
            }
            l.x = e.clientX;
            l.y = e.clientY;

            const side = (e.clientX - rect.left) / rect.width;
            if (side < EDGE_ZONE) l.edge = 1 - side / EDGE_ZONE;
            else if (side > 1 - EDGE_ZONE) l.edge = -(1 - (1 - side) / EDGE_ZONE);
            else l.edge = 0;
        };

        canvas.addEventListener("pointermove", onMove);
        canvas.addEventListener("pointerleave", onLeave);
        return () => {
            canvas.removeEventListener("pointermove", onMove);
            canvas.removeEventListener("pointerleave", onLeave);
            onLeave();
        };
    }, [gl]);

    // turns the camera around the avatar by what the mouse asked for since the last frame
    const applyLook = (controls, delta) => {
        const l = look.current;
        const avatar = avatarMeshRef.current;

        if (l.edge && !userActive.current && !isRiding && avatar.userData.speed > 0.1) {
            l.yaw += l.edge * EDGE_TURN * delta;
        }

        // on the escalator the camera swings behind the avatar, and while another device leads
        // it looks where that one looks, unless the customer looks around here
        const lead = isRiding ? avatar.rotation.y : followRef.current?.view;
        if (typeof lead === "number" && !userActive.current && performance.now() - l.last > 600) {
            const offset = camera.position.clone().sub(controls.target);
            const turn = lead + Math.PI - Math.atan2(offset.x, offset.z);
            l.yaw = Math.atan2(Math.sin(turn), Math.cos(turn)) * (isRiding ? Math.min(1, delta * 1.2) : 0.35);
        }

        if (Math.abs(l.yaw) < 1e-5 && Math.abs(l.pitch) < 1e-5) return;

        const share = 1 - Math.exp(-20 * delta);
        const spherical = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
        spherical.theta += l.yaw * share;
        spherical.phi = THREE.MathUtils.clamp(
            spherical.phi + l.pitch * share,
            controls.minPolarAngle,
            controls.maxPolarAngle
        );
        l.yaw *= 1 - share;
        l.pitch *= 1 - share;
        camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical));
    };

    // a shop is entered like the mall: right behind the avatar, facing the way it faces
    const standBehind = (controls) => {
        const avatar = avatarMeshRef.current;
        const { x, y, z } = avatar.position;
        const yaw = avatar.rotation.y || 0;
        controls.target.set(x, y + 1.2, z);
        camera.position.set(x - Math.sin(yaw) * START_BEHIND, y + START_HEIGHT, z - Math.cos(yaw) * START_BEHIND);
        desiredDist.current = camera.position.distanceTo(controls.target);
        allowedDist.current = desiredDist.current;
        prevAvatarPos.current = avatar.position.clone();
    };

    const storeId = isInsideStore ? activeStore?.storeId : null;

    useEffect(() => {
        const controls = controlsRef.current;
        if (!controls) return;

        // in a small shop the wall behind may be closer than the mall's nearest zoom
        controls.minDistance = storeId ? 0.9 : MIN_DISTANCE;
        if (storeId && avatarMeshRef.current) standBehind(controls);
        controls.update();
    }, [storeId, controlsRef]);

    // true for things the camera may look through: the avatar itself,
    // hidden objects, glass and other see-through materials, lines and sprites
    const ignoreHit = (object) => {
        if (!object.isMesh) return true;

        for (let o = object; o; o = o.parent) {
            if (o === avatarMeshRef.current) return true;
            if (o.visible === false) return true;
        }

        const materials = Array.isArray(object.material) ? object.material : [object.material];

        return materials.every(
            (m) => !m || m.visible === false || (m.transparent && m.opacity < 0.6) || m.depthWrite === false
        );
    };

    useFrame((_, delta) => {
        if (!avatarMeshRef.current || !controlsRef.current) return;

        const controls = controlsRef.current;
        const currentPos = avatarMeshRef.current.position;

        if (prevAvatarPos.current) {
            const deltaX = currentPos.x - prevAvatarPos.current.x;
            const deltaY = currentPos.y - prevAvatarPos.current.y;
            const deltaZ = currentPos.z - prevAvatarPos.current.z;

            controls.target.x += deltaX;
            controls.target.y += deltaY;
            controls.target.z += deltaZ;

            controls.object.position.x += deltaX;
            controls.object.position.y += deltaY;
            controls.object.position.z += deltaZ;

            applyLook(controls, Math.min(delta, 0.1));

            if (desiredDist.current === null) {
                desiredDist.current = camera.position.distanceTo(controls.target);
                allowedDist.current = desiredDist.current;
            }

            if (settleFrames.current > 0) {
                settleFrames.current -= 1;
                if (settleFrames.current === 0) {
                    desiredDist.current = camera.position.distanceTo(controls.target);
                    allowedDist.current = desiredDist.current;
                }
            } else if (!userActive.current) {
                // a shelf seen from inside is invisible, so there the camera need not come nearer
                const minDist = isInsideStore ? 1.7 : MIN_DISTANCE;

                // occlusion check is costly (recursive raycast), so every 4 frames
                frameCount.current += 1;

                if (frameCount.current % 4 === 0) {
                    const dir = camera.position.clone().sub(controls.target).normalize();

                    raycaster.camera = camera;
                    raycaster.set(controls.target, dir);
                    raycaster.far = desiredDist.current;

                    const hit = raycaster
                        .intersectObjects(scene.children, true)
                        .find((h) => !ignoreHit(h.object));

                    allowedDist.current = hit
                        ? Math.max(hit.distance - 0.3, minDist)
                        : desiredDist.current;

                    // behind a thin counter the camera would see only its dark back: then it stays inside
                    if (isInsideStore && hit && allowedDist.current > hit.distance) {
                        const at = allowedDist.current;
                        raycaster.set(controls.target.clone().addScaledVector(dir, at), dir.clone().negate());
                        raycaster.far = at;
                        const back = raycaster
                            .intersectObjects(scene.children, true)
                            .filter((h) => !ignoreHit(h.object))
                            .at(-1);
                        if (back) allowedDist.current = Math.max(at - back.distance - 0.15, 0.6);
                    }
                }

                // ease toward the allowed distance (in when blocked, back out when clear)
                const offset = camera.position.clone().sub(controls.target);
                const dist = offset.length();
                const wanted = isRiding
                    ? Math.min(allowedDist.current, stairsDistance(currentPos.toArray(), offset.clone().normalize()))
                    : allowedDist.current;
                const next = THREE.MathUtils.lerp(dist, wanted, 0.15);

                if (Math.abs(next - dist) > 0.001) {
                    camera.position.copy(controls.target).add(offset.setLength(next));
                }
            }

            controls.update();
        } else {
            // first frame: start right behind the avatar, facing the way it faces
            // (the canvas camera starts at [0, 6, 14], about 60 m from the entrance
            // spawn, and that distance used to become the kept zoom distance)
            standBehind(controls);
            controls.update();
        }

        prevAvatarPos.current = currentPos.clone();

        // the shop's walls are single-sided: the camera may never be behind one
        if (isInsideStore && activeStore) {
            const offset = camera.position.clone().sub(controls.target);
            const room = roomDistance(controls.target, offset.clone().normalize(), activeStore);
            if (offset.length() > room) camera.position.copy(controls.target).add(offset.setLength(room));
        }
    });

    return null;
}

/* =========================================================
   ESCALATOR CONTROLLER
========================================================= */

function EscalatorController({ isTransitioning, path, avatarMeshRef, onComplete }) {
    const next = useRef(0); // the point of the path the avatar is heading for

    useEffect(() => {
        next.current = 0;
    }, [path, isTransitioning]);

    useFrame((_, frameDelta) => {
        const mesh = avatarMeshRef.current;
        // past the end: arrived, only waiting for the page to hear of it
        if (!isTransitioning || !mesh || !path || next.current >= path.length) return;

        mesh.userData.drivenAt = performance.now();
        const delta = Math.min(frameDelta, 0.25);
        const pos = mesh.position;
        let left = RIDE_SPEED * delta;

        while (left > 0 && next.current < path.length) {
            const [tx, ty, tz] = path[next.current];
            const dx = tx - pos.x, dy = ty - pos.y, dz = tz - pos.z;
            const dist = Math.hypot(dx, dy, dz);

            if (dist <= left) {
                pos.set(tx, ty, tz);
                left -= dist;
                next.current += 1;
                continue;
            }

            pos.x += (dx / dist) * left;
            pos.y += (dy / dist) * left;
            pos.z += (dz / dist) * left;
            left = 0;

            // face the way it goes: the shops on the way up; stand still on the steps
            const turn = Math.atan2(dx, dz) - mesh.rotation.y;
            mesh.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-8 * delta));
            mesh.userData.speed = Math.abs(dy) > 0.01 ? 0 : RIDE_SPEED;
        }

        if (next.current >= path.length) {
            mesh.userData.speed = 0;
            onComplete();
        }
    });

    return null;
}

/* =========================================================
   INTRO WALK (from outside the door into the mall)
========================================================= */

function IntroWalkController({ active, avatarMeshRef, target, onComplete }) {
    const elapsed = useRef(0);

    useFrame((_, delta) => {
        const mesh = avatarMeshRef.current;
        if (!active || !mesh) return;

        // the avatar walks by itself (INTRO_JOYSTICK); this only watches for the arrival
        elapsed.current += Math.min(delta, 0.05);

        const arrived = mesh.position.z >= target[2];

        if (arrived || elapsed.current > INTRO_TIMEOUT) {
            // stuck on the way: place it inside
            if (!arrived) mesh.position.set(target[0], target[1], target[2]);

            elapsed.current = 0;
            onComplete();
        }
    });

    return null;
}

/* =========================================================
   STORE COLLISION
========================================================= */

// the store interior only draws the vendor's saved layout (shelves, displays, counter),
// so the avatar collides with exactly those boxes, nothing invisible
const AVATAR_RADIUS_INDOOR = 0.3;

function isInsideInteriorObstacle(point, store, layout) {
    if (!store || !layout?.items?.length) return false;

    const local = worldToStoreLocal(point, store);

    for (const item of layout.items) {
        const w = Math.max(Number(item.width) || 1, 0.1);
        const d = Math.max(Number(item.depth) || 1, 0.1);
        const dx = local.x - (Number(item.position_x) || 0);
        const dz = local.z - (Number(item.position_z) || 0);
        const r = Number(item.rotation_y) || 0;
        const ox = dx * Math.cos(r) - dz * Math.sin(r);
        const oz = dx * Math.sin(r) + dz * Math.cos(r);
        // the boards of a shelf stick out of its box, on the front (StoreInterior)
        const boards = String(item.item_type || "").toLowerCase() === "shelf" ? Math.min(d, 0.8) / 2 : 0;

        if (
            Math.abs(ox) <= w / 2 + AVATAR_RADIUS_INDOOR &&
            oz >= -d / 2 - AVATAR_RADIUS_INDOOR &&
            oz <= d / 2 + boards + AVATAR_RADIUS_INDOOR
        ) {
            return true;
        }
    }

    return false;
}

function isValidInsideStorePosition(point, store) {
    if (!store) return true;

    const local = worldToStoreLocal(point, store);

    const avatarRadius = AVATAR_RADIUS_INDOOR + 0.05;

    const halfWidth = store.width / 2 - avatarRadius;
    const halfDepth = store.depth / 2 - avatarRadius;

    const entranceWidth = Math.min(
        store.width * 0.32,
        2.4
    );

    const doorHalfWidth = entranceWidth / 2 + 0.35;

    // حدود المحل
    const insideX =
        Math.abs(local.x) <= halfWidth;

    const insideZ =
        Math.abs(local.z) <= halfDepth;

    if (insideX && insideZ) {
        return true;
    }

    // السماح بالخروج والدخول من منطقة الباب فقط
    const nearEntrance =
        local.z > store.depth / 2 - 1.5;

    const insideDoor =
        Math.abs(local.x) <= doorHalfWidth;

    if (nearEntrance && insideDoor) {
        return true;
    }

    return false;
}

/** What the customer must choose between (size, colour…) before a product goes in the cart. */
const readActiveVariants = async (product) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/products/variants?product_id=${product.product_id}`, {
            headers: { Accept: "application/json" },
        });
        const result = await response.json();
        return (Array.isArray(result.data) ? result.data : [])
            .filter((v) => Number(v.is_active) === 1)
            .map((v) => ({ ...v, ...getProductPricing(v, product) }));
    } catch {
        return []; // the server still asks for a choice when one is needed
    }
};

const readStoreAccess = async (storeId, token) => {
    const response = await fetch(`${API_BASE_URL}/api/mall/store/access?store_id=${storeId}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    const result = await response.json();
    return response.ok && result.success ? result.data : null;
};

function getStoreEntrancePosition(store, inside = true, steps = 1.5) {
    const entranceOffset = store.depth / 2 + (inside ? -steps : steps);

    const localPosition = new THREE.Vector3(
        0,
        store.position[1],
        entranceOffset
    );

    const rotation = new THREE.Euler(0, store.rotation, 0);

    localPosition.applyEuler(rotation);

    return [
        store.position[0] + localPosition.x,
        store.position[1],
        store.position[2] + localPosition.z,
    ];
}
/* =========================================================
   MASTER COLLISION CHECKER
========================================================= */

function createCollisionChecker(stores, activeStore, isInsideStore, storeLayout) {
    return (nextPosition) => {

        // ==========================================
        // داخل المحل
        // ==========================================
        if (isInsideStore && activeStore) {

    // Collision مع الرفوف والـ Counter
    if (
        isInsideInteriorObstacle(
            nextPosition,
            activeStore,
            storeLayout
        )
    ) {
        return false;
    }

    // حدود المحل والباب
    return isValidInsideStorePosition(
        nextPosition,
        activeStore
    );
}

        // ==========================================
        // المول
        // ==========================================

        return isWalkable(nextPosition, stores);
    };
}

/* =========================================================
   MALL SCENE
========================================================= */

function MallScene({
    groundStores,
    secondStores,
    onAvatarMove,
    isTransitioning,
    ridePath,
    avatarMeshRef,
    onEscalatorComplete,
    controlsRef,
    canMove,
    joystickInput,
    activeStore,
    onExitStore,
    introActive,
    onIntroComplete,
    avatarCustomization,
    isInsideStore,
    start,
    followRef,
    onProductSelect,
    onLayoutLoaded,
    onProductsLoaded,
    otherPlayers,
    soundOn,
}) { 
    // the shop one is in has no front outside
    const signStores = useMemo(
        () => [...groundStores, ...secondStores].filter((s) => !isInsideStore || s.storeId !== activeStore?.storeId),
        [groundStores, secondStores, isInsideStore, activeStore]
    );

    return (
        <>
            <color attach="background" args={["#111722"]} />

            <MallLighting />
            <MallFloor />
            <SecondFloorShell />
            <MallFacade />
            <Atrium lit={!isInsideStore} />
            <AtriumRailing />
            <WalkEdges groundStores={groundStores} secondStores={secondStores} />
            <Toilets />
            <SecurityGate avatarMeshRef={avatarMeshRef} others={otherPlayers} />
            <SignLights stores={signStores} />

            {/* the shop the visitor is in is drawn by StoreInterior, with an open front */}
            <GroundFloor stores={groundStores.filter((s) => !isInsideStore || s.storeId !== activeStore?.storeId)} />
            <SecondFloor stores={secondStores.filter((s) => !isInsideStore || s.storeId !== activeStore?.storeId)} />

            {isInsideStore && activeStore && (
    <StoreInterior
        store={activeStore}
        onExit={onExitStore}
        onProductSelect={onProductSelect}
        onLayoutLoaded={onLayoutLoaded}
        onProductsLoaded={onProductsLoaded}
    />
)}

            <MainEntrance lit={!isInsideStore} />
            {/* stands in for the shop's sky light, so the number of lights never changes */}
            <hemisphereLight visible={!isInsideStore} intensity={0} />
            <Escalators />
            <VerticalCores />
            <MallDetails />
            <MallAdvertisements />

            {/* ground outside the entrance */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, -76]}>
                <planeGeometry args={[70, 40]} />
                <meshStandardMaterial color="#1b2030" roughness={0.9} />
            </mesh>

            <OtherPlayers players={otherPlayers} />
            <Suspense fallback={null}>
                <Cleaners avatarMeshRef={avatarMeshRef} soundOn={soundOn && !isInsideStore} />
            </Suspense>

            <Avatar 
    position={start.position}
                rotation={start.rotation}
                followRef={followRef}
                walksIn={introActive}
                isTransitioning={isTransitioning}
                onPositionUpdate={onAvatarMove}
                canMove={canMove}
                joystickInput={joystickInput}
                profile={avatarCustomization}
            />

            <CameraFollower
                avatarMeshRef={avatarMeshRef}
                controlsRef={controlsRef}
                isInsideStore={isInsideStore}
                activeStore={activeStore}
                isRiding={isTransitioning}
                followRef={followRef}
            />

            <EscalatorController
                isTransitioning={isTransitioning}
                path={ridePath}
                avatarMeshRef={avatarMeshRef}
                onComplete={onEscalatorComplete}
            />

            <IntroWalkController
                active={introActive}
                avatarMeshRef={avatarMeshRef}
                target={INSIDE_DOOR}
                onComplete={onIntroComplete}
            />

        </>
    );
}

/* =========================================================
   VIRTUAL JOYSTICK
========================================================= */

function VirtualJoystick({ onMove }) {
    const touchRef = useRef(null);
    const [stickPos, setStickPos] = useState({ x: 0, y: 0 });
    const [active, setActive] = useState(false);
   

    const handleTouchStart = (e) => {
        setActive(true);
        updateJoystick(e.targetTouches[0]);
    };

    const handleTouchMove = (e) => {
        if (!active) return;
        // targetTouches: only the finger on the joystick, not the one that turns the camera
        updateJoystick(e.targetTouches[0]);
    };

    const handleTouchEnd = () => {
        setActive(false);
        setStickPos({ x: 0, y: 0 });
        onMove({ x: 0, z: 0 });
    };

    const updateJoystick = (touch) => {
        if (!touchRef.current) return;

        const rect = touchRef.current.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;

        let dx = touch.clientX - centerX;
        let dy = touch.clientY - centerY;

        const maxDist = 40;
        const dist = Math.hypot(dx, dy);

        if (dist > maxDist) {
            dx = (dx / dist) * maxDist;
            dy = (dy / dist) * maxDist;
        }

        setStickPos({ x: dx, y: dy });
        onMove({ x: dx / maxDist, z: dy / maxDist });
    };

    return (
        <div
            ref={touchRef}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchEnd}
            style={{
                position: "absolute",
                bottom: "40px",
                left: "30px",
                width: "100px",
                height: "100px",
                borderRadius: "50%",
                background: "rgba(255,255,255,0.15)",
                border: "2px solid rgba(255,255,255,0.3)",
                zIndex: 250,
                touchAction: "none",
            }}
        >
            {/* a wider area for the thumb: a touch beside the joystick would count as a zoom finger */}
            <div style={{ position: "absolute", inset: "-30px", borderRadius: "50%" }} />
            <div
                style={{
                    position: "absolute",
                    top: `calc(50% + ${stickPos.y}px - 20px)`,
                    left: `calc(50% + ${stickPos.x}px - 20px)`,
                    width: "40px",
                    height: "40px",
                    borderRadius: "50%",
                    background: "#7c3cff",
                    boxShadow: "0 0 10px rgba(124,60,255,0.8)",
                }}
            />
        </div>
    );
}

/* =========================================================
   MINI MAP
========================================================= */

function MiniMap({ stores, avatarPos }) {
    // Responsive: on phone-width screens the map shrinks so the HUD doesn't eat
    // half the screen (legend, stores and avatar dot scale with MAP_SIZE).
    const NARROW = useIsNarrow();
    const MAP_SIZE = NARROW ? 112 : 170;
    const WORLD_MIN_X = -60;
    const WORLD_MAX_X = 60;
    const WORLD_MIN_Z = -55;
    const WORLD_MAX_Z = 55;

    const isGroundFloor = avatarPos[1] < 3.0;

    const floorStores = stores.filter((s) => {
        const onGround = s.position[1] < 3.0;
        return onGround === isGroundFloor;
    });

    const toMapCoords = (x, z) => {
        const px =
            ((x - WORLD_MIN_X) / (WORLD_MAX_X - WORLD_MIN_X)) * MAP_SIZE;
        const py =
            ((z - WORLD_MIN_Z) / (WORLD_MAX_Z - WORLD_MIN_Z)) * MAP_SIZE;
        return { px, py };
    };

    const avatarMapPos = toMapCoords(avatarPos[0], avatarPos[2]);
    const centerMapPos = toMapCoords(0, 0);

    return (
        <div
            style={{
                position: "absolute",
                top: NARROW ? "10px" : "20px",
                right: NARROW ? "10px" : "20px",
                zIndex: 260,
                background: "rgba(15,23,42,0.85)",
                border: "2px solid rgba(124,60,255,0.5)",
                borderRadius: "12px",
                padding: NARROW ? "6px" : "10px",
                boxShadow: "0 4px 15px rgba(0,0,0,0.5)",
                pointerEvents: "none",
                userSelect: "none",
            }}
        >
            <div
                style={{
                    color: "#fff",
                    fontSize: "12px",
                    fontWeight: "bold",
                    marginBottom: "6px",
                    textAlign: "center",
                }}
            >
                {isGroundFloor ? t("الدور الأرضي") : t("الدور الثاني")}
            </div>

            <div
                style={{
                    position: "relative",
                    width: `${MAP_SIZE}px`,
                    height: `${MAP_SIZE}px`,
                    background: "#0d1117",
                    borderRadius: "8px",
                    overflow: "hidden",
                    border: "1px solid rgba(255,255,255,0.15)",
                }}
            >
                {/* Atrium / Fountain */}
                <div
                    style={{
                        position: "absolute",
                        left: `${centerMapPos.px - 18}px`,
                        top: `${centerMapPos.py - 18}px`,
                        width: "36px",
                        height: "36px",
                        borderRadius: "50%",
                        background: "rgba(143,211,255,0.25)",
                        border: "1px solid rgba(143,211,255,0.5)",
                    }}
                />

                {/* Escalator markers (كل السلالم في الدور الحالي) */}
                {ESCALATORS.map((esc) => {
                    const escPos = isGroundFloor ? esc.groundPos : esc.secondPos;
                    const { px, py } = toMapCoords(escPos[0], escPos[2]);

                    return (
                        <div
                            key={esc.id}
                            style={{
                                position: "absolute",
                                left: `${px - 4}px`,
                                top: `${py - 4}px`,
                                width: "8px",
                                height: "8px",
                                borderRadius: "2px",
                                background: "#f59e0b",
                                boxShadow: "0 0 6px rgba(245,158,11,0.8)",
                            }}
                        />
                    );
                })}

                {/* Stores */}
                {floorStores.map((store) => {
                    const { px, py } = toMapCoords(
                        store.position[0],
                        store.position[2]
                    );
                    const color =
                        store.storeStatus === "AVAILABLE"
                            ? "#10b981"
                            : "#ef4444";

                    return (
                        <div
                            key={store.id}
                            style={{
                                position: "absolute",
                                left: `${px - 3}px`,
                                top: `${py - 3}px`,
                                width: "6px",
                                height: "6px",
                                borderRadius: "2px",
                                background: color,
                            }}
                        />
                    );
                })}

                {/* Avatar */}
                <div
                    style={{
                        position: "absolute",
                        left: `${avatarMapPos.px - 5}px`,
                        top: `${avatarMapPos.py - 5}px`,
                        width: "10px",
                        height: "10px",
                        borderRadius: "50%",
                        background: "#7c3cff",
                        boxShadow: "0 0 8px 3px rgba(124,60,255,0.9)",
                        border: "2px solid #fff",
                    }}
                />
            </div>

            <div
                style={{
                    display: "flex",
                    gap: "10px",
                    marginTop: "6px",
                    fontSize: "10px",
                    color: "#ccc",
                    justifyContent: "center",
                }}
            >
                <span>
                    <span
                        style={{
                            display: "inline-block",
                            width: "8px",
                            height: "8px",
                            borderRadius: "2px",
                            background: "#10b981",
                            marginInlineEnd: "4px",
                        }}
                    />
                    {t("متاح")}
                </span>
                <span>
                    <span
                        style={{
                            display: "inline-block",
                            width: "8px",
                            height: "8px",
                            borderRadius: "2px",
                            background: "#ef4444",
                            marginInlineEnd: "4px",
                        }}
                    />
                    {t("محجوز")}
                </span>
            </div>
        </div>
    );
}

const playerButtonStyle = {
    width: "100%",
    minHeight: "50px",
    padding: "14px 16px",
    borderRadius: "11px",
    border: "1px solid rgba(124,60,255,0.35)",
    background: "rgba(30,38,58,0.9)",
    color: "#fff",
    fontSize: "16px",
    fontWeight: "bold",
    textAlign: "start",
    cursor: "pointer",
};

/* =========================================================
   MAIN MALL
========================================================= */

export default function Mall() {
    
    const { token, user, refreshUser, logout } = useAuth();
    const vendorBlocked = vendorStatus(user) !== "active";

    // an admin may have decided since this vendor signed in
    useEffect(() => {
        if (vendorBlocked) refreshUser().catch(() => {});
    }, [vendorBlocked, refreshUser]);

    // التحقق هل المستخدم vendor ولديه محل مرتبط أم لا
const isVendor = user?.role === "vendor" || user?.is_vendor; 
const visitorKind = !token ? "guest" : isVendor || user?.account_type === "vendor" ? "vendor" : "customer";
const vendorStoreId = user?.store_id; // أو المعرف الخاص بمحله

    const [groundStores, setGroundStores] = useState([]);
    const [secondStores, setSecondStores] = useState([]);
    const [nearbyStore, setNearbyStore] = useState(null);
    const [nearEscalator, setNearEscalator] = useState(null);
    const [activeStore, setActiveStore] = useState(null);

    const [isTransitioning, setIsTransitioning] = useState(false);
    const [ridePath, setRidePath] = useState(null);

    const [joystickInput, setJoystickInput] = useState({
        x: 0,
        z: 0,
    });

    const [isIntroWalking, setIsIntroWalking] = useState(true);
    // the browser dropped the 3D picture (WebGL context); a message shows until it is back
    const [is3DLost, setIs3DLost] = useState(false);
    // where the visit starts: the main door, or where the visitor stood last (null: not known yet)
    const [start, setStart] = useState(null);
    const [isReady, setIsReady] = useState(false);
    const [atDoor, setAtDoor] = useState(false);
    const justEntered = useRef(false); // the shelves are not known yet, see below
    const followRef = useRef(null); // the place of my other device while that one leads
const [avatarPos, setAvatarPos] = useState(MALL_ENTRANCE_SPAWN);

    const [avatarCustomization, setAvatarCustomization] =
        useState(null);

    // مهم جدًا
    const [isInsideStore, setIsInsideStore] = useState(false);

    const [showCustomizer, setShowCustomizer] = useState(false);
    const [avatarSaving, setAvatarSaving] = useState(false);
    const [showTryOn, setShowTryOn] = useState(false);

    const [storeProducts, setStoreProducts] = useState([]);
const [productsLoading, setProductsLoading] = useState(false);
// Player Dashboard
const [showCart, setShowCart] = useState(false);
const [showPlayerPanel, setShowPlayerPanel] = useState(false);
const [changingPassword, setChangingPassword] = useState(false);
const [clothesNote, setClothesNote] = useState(false);
const [productsError, setProductsError] = useState("");
const [selectedProduct, setSelectedProduct] = useState(null);
    const selectedProductRef = useRef(null);
    useEffect(() => {
        selectedProductRef.current = selectedProduct;
    }, [selectedProduct]);
const [selectedImageIndex, setSelectedImageIndex] = useState(0);
const [selectedProductVariants, setSelectedProductVariants] = useState([]);
const [selectedVariant, setSelectedVariant] = useState(null);
const [cartQuantity, setCartQuantity] = useState(1);
const [cartLoading, setCartLoading] = useState(false);
const [cartMessage, setCartMessage] = useState("");
const [cartMessageType, setCartMessageType] = useState("");
const [showMyOrders, setShowMyOrders] = useState(false);
// Notifications Toast
const [toastNotification, setToastNotification] = useState(null);
const shownNotificationIdsRef = useRef(new Set());
const toastTimerRef = useRef(null);
const [storeReviews, setStoreReviews] = useState([]);
const [storeReviewsSummary, setStoreReviewsSummary] = useState({
    average_rating: 0,
    reviews_count: 0,
    rating_breakdown: {
        1: 0,
        2: 0,
        3: 0,
        4: 0,
        5: 0,
    },
});
const [reviewsLoading, setReviewsLoading] = useState(false);
const [reviewsError, setReviewsError] = useState("");
const [showStoreReviews, setShowStoreReviews] = useState(false);
const [rentalLoading, setRentalLoading] = useState(false);
const [rentalMessage, setRentalMessage] = useState("");
const [rentalMessageType, setRentalMessageType] = useState("");
const [rentalRequest, setRentalRequest] = useState(null);

    const isMobile = useIsMobile();
  const narrow = useIsNarrow();

    const avatarMeshRef = useRef(null);

    // other customers in the same place (the mall, or the same store), web and app
    const otherPlayers = useMallPresence({
        token,
        enabled: !!start && !!token && (user?.account_type || "customer") === "customer",
        avatarRef: avatarMeshRef,
        scene: isInsideStore && activeStore ? `store:${activeStore.storeId}` : "mall",
        followRef,
        canFollow: !isIntroWalking && !isTransitioning && !atDoor && !selectedProduct && !showTryOn
            && !showCustomizer && !showCart && !showMyOrders && !(activeStore && !isInsideStore),
        canStand: (point) => canMove(point),
        getView: () => {
            const c = controlsRef.current;
            return c ? Math.atan2(c.target.x - c.object.position.x, c.target.z - c.object.position.z) : null;
        },
        onScene: (me) => {
            const store = storesRef.current.find((s) => `store:${s.storeId}` === me.scene);
            if (me.scene !== "mall" && !store) return;
            avatarMeshRef.current?.position.set(me.x, me.y, me.z);
            setNearbyStore(null);
            setNearEscalator(null);
            if (!store) takeOffTriedClothes();
            setActiveStore(store || null);
            setIsInsideStore(!!store);
        },
    });
    const controlsRef = useRef(null);

    const storesRef = useRef([]);

    // باقي الكود...
    storesRef.current = [...groundStores, ...secondStores];

    // where the player is right now (read by VoiceChat)
    const positionRef = useRef({
        scope: "mall",
        floor: "ground",
        x: MALL_ENTRANCE_SPAWN[0],
        y: MALL_ENTRANCE_SPAWN[1],
        z: MALL_ENTRANCE_SPAWN[2],
    });

    useEffect(() => {
        positionRef.current = {
            scope: isInsideStore ? "store" : "mall",
            storeId: activeStore?.storeId,
            floor: avatarPos[1] < 3 ? "ground" : "second",
            x: avatarPos[0],
            y: avatarPos[1],
            z: avatarPos[2],
        };
    }, [avatarPos, isInsideStore, activeStore]);


const [storeLayout, setStoreLayout] = useState(null);
const [showStoreProducts, setShowStoreProducts] = useState(false);

useEffect(() => {
    // a new store: forget the last one's layout
    setStoreLayout(null);
    setShowStoreProducts(false);
}, [activeStore?.storeId, isInsideStore]);
useEffect(() => {
    if (!token) return;

    let isMounted = true;
    let isFirstLoad = true;
    let intervalId = null;

    const fetchNotifications = async () => {
        try {
            const response = await fetch(
                `${API_BASE_URL}/api/notifications`,
                {
                    method: "GET",
                    headers: {
                        Accept: "application/json",
                        Authorization: `Bearer ${token}`,
                    },
                    cache: "no-store",
                }
            );

            const result = await response.json();

            if (!response.ok || !result.success) return;
            if (!isMounted) return;

            const notifications = result.data?.notifications || [];

            // أول تحميل: تجاهل الإشعارات القديمة
            if (isFirstLoad) {
                notifications.forEach((notification) => {
                    shownNotificationIdsRef.current.add(
                        Number(notification.notification_id)
                    );
                });

                isFirstLoad = false;
                return;
            }

            // ابحث عن أول إشعار جديد غير مقروء
            const newNotification = notifications.find((notification) => {
                const id = Number(notification.notification_id);

                return (
                    !shownNotificationIdsRef.current.has(id) &&
                    Number(notification.is_read) === 0
                );
            });

            if (!newNotification) return;

            const notificationId = Number(
                newNotification.notification_id
            );

            shownNotificationIdsRef.current.add(notificationId);

            setToastNotification(newNotification);

            // إخفاء الإشعار بعد 60 ثانية
            if (toastTimerRef.current) {
                clearTimeout(toastTimerRef.current);
            }

            toastTimerRef.current = setTimeout(() => {
                if (isMounted) {
                    setToastNotification(null);
                }
            }, 60000);

            // تحويل الإشعار إلى مقروء تلقائيًا
            await fetch(
                `${API_BASE_URL}/api/notifications/read`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Accept: "application/json",
                        Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({
                        notification_id: notificationId,
                    }),
                }
            );

        } catch (error) {
            console.error("Notifications error:", error);
        }
    };

    fetchNotifications();

    intervalId = setInterval(fetchNotifications, 5000);

    return () => {
        isMounted = false;

        if (intervalId) clearInterval(intervalId);

        if (toastTimerRef.current) {
            clearTimeout(toastTimerRef.current);
        }
    };
}, [token]);



const canMove = useMemo(() => {
    return createCollisionChecker(
        storesRef.current,
        activeStore,
        isInsideStore,
        storeLayout
    );
}, [
    groundStores,
    secondStores,
    activeStore,
    isInsideStore,
    storeLayout,
]);

    // while the avatar walks in, only the corridor through the door is open
    const canMoveNow = useMemo(() => {
        if (atDoor) return () => false;
        if (!isIntroWalking) return canMove;

        return (p) => Math.abs(p[0]) <= 8 && p[2] >= -85 && p[2] <= -45;
    }, [isIntroWalking, canMove, atDoor]);

    // the shelves of a shop arrive after the avatar: step out of one that landed on it
    useEffect(() => {
        const mesh = avatarMeshRef.current;
        if (!mesh || !isInsideStore || !storeLayout || followRef.current) return;
        const here = [mesh.position.x, mesh.position.y, mesh.position.z];
        const free = (p) => canMove(p) && !isPlayerAt(p);

        if (justEntered.current) {
            // in from the door, 3 m at most, and not past the first counter or shelf
            justEntered.current = false;
            const steps = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3].map((d) => getStoreEntrancePosition(activeStore, true, d));
            const blocked = steps.findIndex((p) => !free(p));
            const spot = blocked === -1 ? steps.at(-1) : steps[blocked - 1];
            if (spot) {
                mesh.position.set(...spot);
                return;
            }
        }
        if (!canMove(here)) mesh.position.set(...nearestFree(here, free));
    }, [canMove, isInsideStore, storeLayout]);
    /*
     * بروفايل الأفاتار: نسخة المتصفح + نسخة السيرفر (GET /api/customer/avatar)،
     * والأحدث (updatedAt) هو اللي بيكسب، زي تطبيق الموبايل بالظبط.
     * لو مفيش بروفايل خالص بنفتح شاشة الاختيار.
     */
    useEffect(() => {
        let alive = true;

        loadProfile(user).then(({ profile, isNew }) => {
            if (!alive) return;
            setAvatarCustomization(withoutTryOn(profile));
            if (isNew) setShowCustomizer(true);
        });

        return () => {
            alive = false;
        };
    }, [user]);

    const handleCustomizationConfirm = async (profile) => {
        setAvatarSaving(true);
        try {
            const saved = await saveProfile(withoutTryOn(profile), user);
            setAvatarCustomization(saved);
            setShowCustomizer(false);
        } finally {
            setAvatarSaving(false);
        }
    };


// the welcome, the mall music and the stores' sound
const { audioRef, isMusicEnabled, setIsMusicEnabled } = useMallSound(
    isInsideStore && activeStore?.storeId ? Number(activeStore.storeId) : null
);

    /* Fetch Stores */
    useEffect(() => {
        let alive = true;

        const fetchAllStores = async () => {
            try {
                const [res1, res2] = await Promise.all([
                    fetch(`${API_BASE_URL}/api/mall/floor?floor_id=1`),
                    fetch(`${API_BASE_URL}/api/mall/floor?floor_id=2`),
                ]);

                const result1 = await res1.json();
                const result2 = await res2.json();

                if (result1.success && result2.success) {
                    const ground = (result1.data?.stores || []).map(mapApiStore);
                    const second = (result2.data?.stores || []).map(mapApiStore);
                    if (alive) {
                        setGroundStores(ground);
                        setSecondStores(second);
                    }
                    return [...ground, ...second];
                }
            } catch (err) {
                console.error("API Error:", err);
            }
            return [];
        };

        const begin = async () => {
            const [stores, place] = await Promise.all([fetchAllStores(), readPlace(token, user)]);
            if (!alive) return;

            const outside = () => setStart({ position: MALL_ENTRANCE_SPAWN, rotation: 0 });
            if (!place) return outside();

            let position = [Number(place.x) || 0, Number(place.y) || 0, Number(place.z) || 0];
            let rotation = Number(place.rot_y) || 0;

            if (place.scene !== "mall") {
                const store = stores.find((s) => `store:${s.storeId}` === place.scene);
                if (!store) return outside();

                const access = await readStoreAccess(store.storeId, token).catch(() => null);
                if (!alive) return;

                if (access?.can_enter) {
                    setActiveStore({ ...store, canEnter: true });
                    setIsInsideStore(true);
                } else {
                    position = getStoreEntrancePosition(store, false);
                    rotation = store.rotation;
                }
            } else {
                position = nearestFree(position, (p) => isWalkable(p, stores));
                // closed on the way in or out: not back into the "leave the mall?" question
                if (position[2] < -54) {
                    position = INSIDE_DOOR;
                    rotation = 0;
                }
            }

            setAvatarPos(position);
            setIsIntroWalking(false);
            setStart({ position, rotation });
        };

        begin();
        return () => {
            alive = false;
        };
        // once per visit: a changed user object must not move the avatar back
    }, []);

    // vendors have no place on the server: this browser remembers it
    useEffect(() => {
        if (!start || !token) return undefined;
        const save = () => {
            const mesh = avatarMeshRef.current;
            if (!mesh) return;
            const { x, y, z } = mesh.position;
            keepPlace(user, { scene: isInsideStore && activeStore ? `store:${activeStore.storeId}` : "mall", x, y, z, rot_y: mesh.rotation.y });
        };
        const timer = setInterval(save, 2000);
        return () => clearInterval(timer);
    }, [start, token, user, isInsideStore, activeStore]);


    useEffect(() => {
    if (!isInsideStore || !activeStore?.storeId) {
        setStoreProducts([]);
        setSelectedProduct(null);
        return;
    }

    const controller = new AbortController();

    const fetchStoreProducts = async () => {
        setProductsLoading(true);
        setProductsError("");

        try {
            const response = await fetch(
                `${API_BASE_URL}/api/products?store_id=${activeStore.storeId}`,
                {
                    headers: { Accept: "application/json" },
                    signal: controller.signal,
                }
            );

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || t("تعذر تحميل منتجات المتجر")
                );
            }

            const products = Array.isArray(result.data)
                ? result.data
                : result.data?.products || [];

            setStoreProducts(products);
        } catch (error) {
            if (error.name !== "AbortError") {
                setProductsError(error.message);
            }
        } finally {
            if (!controller.signal.aborted) {
                setProductsLoading(false);
            }
        }
    };

    fetchStoreProducts();

    return () => controller.abort();
}, [isInsideStore, activeStore?.storeId]);

    /* Minimap position sync (throttled, not per-frame, to avoid perf hit) */
    useEffect(() => {
        let shownSince = 0;
        const interval = setInterval(() => {
            if (avatarMeshRef.current) {
                const p = avatarMeshRef.current.position;
                setAvatarPos([p.x, p.y, p.z]);
                // the loading picture goes when the avatar is there with its clothes on,
                // or when those take too long
                shownSince ||= performance.now();
                if (avatarMeshRef.current.userData.dressed || performance.now() - shownSince > 10000) setIsReady(true);
            }
        }, 150);

        return () => clearInterval(interval);
    }, []);

    /* Avatar Movement & Interaction */
    const handleAvatarMove = (avatarPos, meshRef) => {
        avatarMeshRef.current = meshRef;

        if (isTransitioning || isIntroWalking || atDoor) return;

        if (isInsideStore && activeStore) {
            if (followRef.current) return; // the leading device says when it leaves
            const local = worldToStoreLocal(avatarPos, activeStore);
            if (local.z > activeStore.depth / 2 + 0.3) exitStore();   // walked out of the door
            return;
        }

        const [ax, ay, az] = avatarPos;

        if (atMainDoor(avatarPos) && !followRef.current) {
            setAtDoor(true);
            return;
        }

        const PROXIMITY_THRESHOLD = 2.5;

        let matchedEscalator = null;

        for (const esc of ESCALATORS) {
            const distGroundEsc = Math.hypot(
                esc.groundPos[0] - ax,
                esc.groundPos[1] - ay,
                esc.groundPos[2] - az
            );

            const distSecondEsc = Math.hypot(
                esc.secondPos[0] - ax,
                esc.secondPos[1] - ay,
                esc.secondPos[2] - az
            );

            if (distGroundEsc <= PROXIMITY_THRESHOLD && ay < 2.0) {
                matchedEscalator = { direction: "UP", path: esc.path };
                break;
            }

            if (distSecondEsc <= PROXIMITY_THRESHOLD && ay >= 4.0) {
                matchedEscalator = { direction: "DOWN", path: [...esc.path].reverse() };
                break;
            }
        }

        if (matchedEscalator) {
            setNearEscalator(matchedEscalator);
            setNearbyStore(null);
            return;
        }

        setNearEscalator(null);

        let closestStore = null;
        let closestDistance = Infinity;
        const isAvatarOnGround = ay < 3.0;

        for (const store of storesRef.current) {
            const isStoreOnGround = store.position[1] < 3.0;

            if (isAvatarOnGround !== isStoreOnGround) {
                continue;
            }

            const distance = doorDistance(avatarPos, store);

            if (distance <= DOOR_RANGE && distance < closestDistance) {
                closestStore = store;
                closestDistance = distance;
            }
        }

        setNearbyStore(closestStore);
    };
    // the customer did something here that moves the avatar: this device leads now
    const takeLead = () => {
        followRef.current = null;
        if (avatarMeshRef.current) avatarMeshRef.current.userData.drivenAt = performance.now();
    };

    const placeAvatar = (position, rotation) => {
        const mesh = avatarMeshRef.current;
        if (mesh) {
            mesh.position.set(position[0], position[1], position[2]);
            mesh.rotation.y = rotation;
        }
        setAvatarPos(position);
        takeLead();
    };

    const stayInMall = () => {
        placeAvatar(INSIDE_DOOR, 0);
        setAtDoor(false);
    };

    const leaveMall = async () => {
        if (visitorKind === "customer") await logout(); // the server forgets the place too
        else forgetPlace(user);
        window.location.replace(visitorKind === "vendor" ? "/vendor" : "/");
    };

const checkStoreAccess = async (store) => {
    // a rental request belongs to the store it was sent for
    setRentalRequest(null);
    setRentalMessage("");

    if (!token) {
        setActiveStore({
            ...store,
            accessError: t("يجب تسجيل الدخول أولاً"),
            canEnter: false,
        });
        return;
    }

    try {
        const response = await fetch(
            `${API_BASE_URL}/api/mall/store/access?store_id=${store.storeId}`,
            {
                method: "GET",
                headers: {
                    Authorization: `Bearer ${token}`,
                    Accept: "application/json",
                },
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            setActiveStore({
                ...store,
                canEnter: false,
                accessError:
                    result.message || t("حدث خطأ أثناء التحقق من صلاحية الدخول"),
            });
            return;
        }

        const access = result.data;

        setActiveStore({
            ...store,
            ...access,
            canEnter: access.can_enter,
            canOpenRental: access.can_open_rental,
            accessType: access.access_type,
            accessMessage: access.message,
            accessError: null,
        });
    } catch (error) {
        console.error("Store access check failed:", error);

        setActiveStore({
            ...store,
            canEnter: false,
            accessError: t("تعذر الاتصال بالسيرفر"),
        });
    }
};

const handleCreateRental = async () => {
    if (!token) {
        setRentalMessage(t("يجب تسجيل الدخول أولاً"));
        setRentalMessageType("error");
        return;
    }

    if (!activeStore?.storeId) {
        setRentalMessage(t("لم يتم تحديد المحل"));
        setRentalMessageType("error");
        return;
    }

    if (rentalLoading) return;

    setRentalLoading(true);
    setRentalMessage("");
    setRentalMessageType("");

    try {
        const result = (await requestRental(activeStore.storeId)).data;

        setRentalRequest(result.data?.rental || result.data);

        setRentalMessage(
            t("تم إرسال طلب حجز المحل بنجاح، وهو الآن في انتظار موافقة الإدارة")
        );

        setRentalMessageType("success");

    } catch (error) {
        console.error("Create rental error:", error);

        setRentalMessage(
            error.response ? readApiError(error).message : error.message || t("حدث خطأ أثناء إرسال طلب الحجز")
        );
        setRentalMessageType("error");

    } finally {
        setRentalLoading(false);
    }
};

const loadStoreReviews = async (storeId) => {
    if (!storeId) return;

    setReviewsLoading(true);
    setReviewsError("");

    try {
        const response = await fetch(
            `${API_BASE_URL}/api/reviews/store?store_id=${encodeURIComponent(storeId)}`,
            {
                headers: {
                    Accept: "application/json",
                },
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || t("تعذر تحميل تقييمات المتجر")
            );
        }

        // Response::success يرجع البيانات داخل data
        const data = result.data || {};
        const summary = data.summary || {};

        setStoreReviews(
            Array.isArray(data.reviews) ? data.reviews : []
        );

        setStoreReviewsSummary({
            average_rating: Number(summary.average_rating || 0),
            reviews_count: Number(summary.reviews_count || 0),
            rating_breakdown: {
                1: Number(summary.rating_breakdown?.[1] || 0),
                2: Number(summary.rating_breakdown?.[2] || 0),
                3: Number(summary.rating_breakdown?.[3] || 0),
                4: Number(summary.rating_breakdown?.[4] || 0),
                5: Number(summary.rating_breakdown?.[5] || 0),
            },
        });
    } catch (error) {
        console.error("Store reviews error:", error);
        setReviewsError(error.message);
    } finally {
        setReviewsLoading(false);
    }
};

    const enterStore = (store) => {
    if (!store) return;

    placeAvatar(getStoreEntrancePosition(store, true), store.rotation + Math.PI);
    justEntered.current = true;

    setActiveStore(store);
    setIsInsideStore(true);

    setNearbyStore(null);
    setNearEscalator(null);
};

// A tried-on product is worn for this store visit only, however the visitor leaves.
const takeOffTriedClothes = () => {
    setShowTryOn(false);
    const own = withoutTryOn(avatarCustomization);
    if (own === avatarCustomization) return;
    setAvatarCustomization(own);
    setClothesNote(true);
};

useEffect(() => {
    if (!clothesNote) return undefined;
    const timer = setTimeout(() => setClothesNote(false), 5000);
    return () => clearTimeout(timer);
}, [clothesNote]);

const exitStore = () => {
    if (!activeStore) return;

    takeOffTriedClothes();

    placeAvatar(getStoreEntrancePosition(activeStore, false), activeStore.rotation);

    setIsInsideStore(false);
    setActiveStore(null);
    setNearbyStore(null);
    setNearEscalator(null);
};

    const triggerAction = () => {
        if (isTransitioning || atDoor || showTryOn || changingPassword) return;

        // inside a store E leaves it (same as the "خروج من المحل" button)
        if (isInsideStore && activeStore) {
            exitStore();
            return;
        }

        if (nearEscalator) {
            takeLead();
            setIsTransitioning(true);
            setRidePath(nearEscalator.path);
        } else if (nearbyStore) {
    checkStoreAccess(nearbyStore);
}
    };

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key.toLowerCase() === "e") {
                triggerAction();
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [nearEscalator, nearbyStore, isTransitioning, isInsideStore, activeStore, atDoor]);

    useEffect(() => {
    if (!activeStore?.storeId || isInsideStore) return;

    loadStoreReviews(activeStore.storeId);
}, [activeStore?.storeId, isInsideStore]);

    const handleAddToCart = async () => {
    if (!token) {
        setCartMessage(t("يجب تسجيل الدخول أولاً لإضافة المنتج للسلة"));
        setCartMessageType("error");
        return;
    }

    if (!selectedProduct) return;

    const quantity = Number(cartQuantity);

    if (!Number.isInteger(quantity) || quantity < 1) {
        setCartMessage(t("من فضلك أدخل كمية صحيحة"));
        setCartMessageType("error");
        return;
    }

    // المنتج الذي لديه Variants يجب اختيار أحدها
    if (
        selectedProductVariants.length > 0 &&
        !selectedVariant
    ) {
        setCartMessage(t("من فضلك اختر مواصفات المنتج أولاً"));
        setCartMessageType("error");
        return;
    }

    const availableStock = selectedVariant
        ? Number(selectedVariant.stock_quantity)
        : Number(selectedProduct.stock_quantity);

    if (quantity > availableStock) {
        setCartMessage(t("الكمية المطلوبة أكبر من المخزون المتاح ({0})", availableStock));
        setCartMessageType("error");
        return;
    }

    setCartLoading(true);
    setCartMessage("");

    try {
        const response = await fetch(
            `${API_BASE_URL}/api/customer/cart/items`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                    Accept: "application/json",
                },
                body: JSON.stringify({
                    product_id: Number(selectedProduct.product_id),
                    variant_id: selectedVariant
                        ? Number(selectedVariant.variant_id)
                        : null,
                    quantity,
                    color_id: selectedVariant?.color_id ?? null,
                }),
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || t("فشل إضافة المنتج للسلة"));
        }

        setCartMessage(result.message || t("تمت إضافة المنتج للسلة بنجاح"));
        setCartMessageType("success");
        setCartQuantity(1);

    } catch (error) {
        console.error("Add to cart error:", error);
        setCartMessage(error.message || t("حدث خطأ أثناء إضافة المنتج"));
        setCartMessageType("error");
    } finally {
        setCartLoading(false);
    }
};

    return (
        <div
            className="mall-root"
            style={{
                width: "100vw",
                height: "100vh",
                background: "#111",
                position: "relative",
                overflow: "hidden",
            }}
        >

            {!isReady && !is3DLost && <LoadingScreen over />}
            {atDoor && <ExitDoor kind={visitorKind} onLeave={leaveMall} onStay={stayInMall} />}

            <audio
    ref={audioRef}
    preload="auto"
    muted={!isMusicEnabled}
    style={{ display: "none" }}
/>

{toastNotification && (
    <div
        style={{
            position: "absolute",
            top: "50%",
            right: "20px",
            transform: "translateY(-50%)",
            zIndex: 1000,
            width: "min(350px, calc(100vw - 40px))",
            padding: "18px",
            borderRadius: "15px",
            background: "rgba(15, 23, 42, 0.97)",
            border: "1px solid rgba(124, 60, 255, 0.8)",
            boxShadow: "0 8px 30px rgba(0,0,0,0.5)",
            color: "#fff",
            direction: dir(),
            animation: "notificationSlideIn 0.4s ease",
        }}
    >
        <div
            style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                marginBottom: "10px",
            }}
        >
            <span style={{ fontSize: "25px" }}>🔔</span>

            <strong style={{ color: "#c4b5fd", fontSize: "16px" }}>
                {toastNotification.title || t("إشعار جديد")}
            </strong>

        </div>

        <p
            style={{
                margin: 0,
                color: "#e2e8f0",
                fontSize: "14px",
                lineHeight: 1.8,
                overflowWrap: "anywhere",
            }}
        >
            {toastNotification.message || t("لديك إشعار جديد")}
        </p>

        <div
            style={{
                marginTop: "12px",
                height: "3px",
                borderRadius: "5px",
                background: "rgba(124, 60, 255, 0.25)",
                overflow: "hidden",
            }}
        >
            <div
                style={{
                    width: "100%",
                    height: "100%",
                    background: "#a78bfa",
                }}
            />
        </div>
    </div>
)}
            {isMobile && !isIntroWalking && !atDoor && !selectedProduct && !showPlayerPanel && <VirtualJoystick onMove={setJoystickInput} />}

            {/* On phone widths the minimap is hidden while a panel/product is open
                (and inside stores) so it never overlaps the HUD / exit buttons. */}
            {!isInsideStore && !(narrow && (selectedProduct || showPlayerPanel)) && (
                <MiniMap stores={storesRef.current} avatarPos={avatarPos} />
            )}

            {/* زرار تخصيص شكل الأفاتار */}
            
{/* Player Dashboard. It stays mounted and is only hidden, so the microphone (VoiceChat)
    is not switched off when the panel is closed or a product is open. */}
    <div
        style={{
            display: selectedProduct ? "none" : "block",
            position: "absolute",
            top: narrow ? "10px" : "20px",
            left: narrow ? "10px" : "20px",
            zIndex: 260,
            width: showPlayerPanel
                ? (narrow ? "min(320px, calc(100vw - 20px))" : "320px")
                : "auto",
            direction: dir(),
            color: "#fff",
            fontFamily: "Arial, sans-serif",
        }}
    >
        {/* Toggle Button */}
        <button
            onClick={() => setShowPlayerPanel((prev) => !prev)}
            style={{
                width: showPlayerPanel ? "100%" : "52px",
                height: "48px",
                borderRadius: "12px",
                background: "rgba(15,23,42,0.95)",
                border: "1px solid rgba(124,60,255,0.7)",
                color: "#fff",
                cursor: "pointer",
                fontSize: "15px",
                fontWeight: "bold",
                boxShadow: "0 4px 15px rgba(0,0,0,0.4)",
            }}
        >
            {showPlayerPanel ? t("✕ إغلاق لوحة اللاعب") : "👤"}
        </button>

        {/* a muted mall is silent without a visible reason, so say it and offer the way back */}
        {!isMusicEnabled && !showPlayerPanel && (
            <button
                type="button"
                onClick={() => setIsMusicEnabled(true)}
                style={{
                    position: "absolute",
                    top: "58px",
                    left: 0,
                    whiteSpace: "nowrap",
                    padding: "10px 14px",
                    borderRadius: "12px",
                    background: "rgba(185,28,28,0.95)",
                    border: "1px solid rgba(252,165,165,0.8)",
                    color: "#fff",
                    cursor: "pointer",
                    fontSize: "14px",
                    fontWeight: "bold",
                    boxShadow: "0 4px 15px rgba(0,0,0,0.4)",
                }}
            >
                {t("🔇 الصوت مقفول، اضغط لتشغيله")}
            </button>
        )}

        {/* Dashboard Content */}
            <div
                style={{
                    display: showPlayerPanel ? "block" : "none",
                    marginTop: "10px",
                    padding: "18px",
                    borderRadius: "16px",
                    background: "rgba(15,23,42,0.96)",
                    border: "1px solid rgba(124,60,255,0.6)",
                    boxShadow: "0 8px 30px rgba(0,0,0,0.5)",
                    backdropFilter: "blur(12px)",
                    maxHeight: narrow ? "calc(100dvh - 92px)" : "calc(100dvh - 102px)",
                    overflowY: "auto",
                    boxSizing: "border-box",
                }}
            >
                {/* Player Info */}
                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "12px",
                        paddingBottom: "16px",
                        borderBottom: "1px solid rgba(255,255,255,0.12)",
                    }}
                >
                    <div
                        style={{
                            width: "52px",
                            height: "52px",
                            flexShrink: 0,
                            borderRadius: "50%",
                            background: "linear-gradient(135deg,#7c3cff,#d946ef)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: "27px",
                            border: "2px solid #c084fc",
                        }}
                    >
                        🧑
                    </div>

                    <div style={{ minWidth: 0 }}>
                        <strong
                            style={{
                                display: "block",
                                fontSize: "16px",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                            }}
                        >
                            {user?.username || user?.name || user?.email || t("Player")}
                        </strong>

                        <small style={{ color: "#c084fc" }}>
                            {t(user?.account_type || user?.role || "Customer")}
                        </small>
                    </div>
                </div>

                {/* Player Actions */}
                <div
                    style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "9px",
                        marginTop: "16px",
                    }}
                >
                    <button
                        onClick={() => setShowCustomizer(true)}
                        style={playerButtonStyle}
                    >
                        {t("🧑 تخصيص شكل الأفاتار")}
                    </button>


                    <button
    type="button"
    onClick={(event) => {
        event.currentTarget.blur(); // or the next Space / Enter would switch it again
        setIsMusicEnabled((prev) => !prev);
    }}
    style={{
        ...playerButtonStyle,
        background: isMusicEnabled
            ? "rgba(16,185,129,0.15)"
            : "rgba(239,68,68,0.15)",
        border: isMusicEnabled
            ? "1px solid rgba(16,185,129,0.5)"
            : "1px solid rgba(239,68,68,0.5)",
    }}
>
    {isMusicEnabled
        ? t("🔊 إيقاف الموسيقى")
        : t("🔇 تشغيل الموسيقى")}
</button>

                    <LangSwitch style={playerButtonStyle} />

                    {token && (
                        <button
                            type="button"
                            onClick={() => {
                                setChangingPassword(true);
                                setShowPlayerPanel(false);
                            }}
                            style={playerButtonStyle}
                        >
                            🔑 {t("Change password")}
                        </button>
                    )}

                    {VOICE_CHAT_ON && (
                        <VoiceChat
                            positionRef={positionRef}
                            user={token ? user : null}
                            panelOpen={showPlayerPanel && !selectedProduct}
                            buttonStyle={playerButtonStyle}
                        />
                    )}

                    <button
    type="button"
    onClick={() => {
        setShowCart(true);
        setShowPlayerPanel(false);
    }}
    style={playerButtonStyle}
>
    {t("🛒 السلة")}
</button>
                    <button
    type="button"
    onClick={() => {
        setShowMyOrders(true);
        setShowPlayerPanel(false);
    }}
    style={playerButtonStyle}
>
    {t("📦 طلباتي")}
</button>
                </div>

                {/* Mall Status */}
                <div
                    style={{
                        marginTop: "16px",
                        padding: "11px",
                        borderRadius: "10px",
                        background: "rgba(124,60,255,0.12)",
                        textAlign: "center",
                        fontSize: "12px",
                        color: "#c4b5fd",
                    }}
                >
                    {t("🏬 XCity Mall ONLINE")}
                    <div style={{ marginTop: "5px", color: "#aaa" }}>
                        {avatarPos[1] < 3 ? t("الدور الأرضي") : t("الدور الثاني")}
                    </div>
                </div>
            </div>
    </div>


            {changingPassword && <ChangePassword onClose={() => setChangingPassword(false)} />}

            {clothesNote && (
                <div
                    role="status"
                    dir={dir()}
                    style={{ position: "absolute", top: "76px", left: "50%", transform: "translateX(-50%)", zIndex: 270, width: "max-content", maxWidth: "calc(100vw - 32px)", boxSizing: "border-box", padding: "13px 18px", borderRadius: "12px", background: "rgba(15,23,42,0.96)", border: "1px solid rgba(16,185,129,0.7)", color: "#fff", fontWeight: "bold", textAlign: "center", pointerEvents: "none" }}
                >
                    {t("👕 رجعت لهدومك. القطع اللي جربتها فضلت في المحل.")}
                </div>
            )}

            {showTryOn && selectedProduct && avatarCustomization && (
                <TryOnPanel
                    product={selectedProduct}
                    profile={avatarCustomization}
                    user={user}
                    onClose={() => setShowTryOn(false)}
                    onSaved={(look) => isInsideStore && setAvatarCustomization(look)}
                />
            )}

            {showCustomizer && (
                <AvatarCustomizer
                    initialProfile={withoutTryOn(avatarCustomization)}
                    saving={avatarSaving}
                    onConfirm={handleCustomizationConfirm}
                    onCancel={
                        avatarCustomization
                            ? () => setShowCustomizer(false)
                            : undefined
                    }
                />
            )}

            {showCart && (
    <CartPanel
        token={token}
        onClose={() => setShowCart(false)}
    />
)}

{showMyOrders && (
    <MyOrders
        token={token}
        onClose={() => setShowMyOrders(false)}
    />
)}

            {(nearEscalator || nearbyStore) && !isTransitioning && (
                <button
                    onClick={triggerAction}
                    style={{
                        position: "absolute",
                        bottom: "40px",
                        right: "30px",
                        zIndex: 250,
                        background: nearEscalator ? "#10b981" : "#7c3cff",
                        color: "#fff",
                        border: "none",
                        borderRadius: "50%",
                        width: "65px",
                        height: "65px",
                        fontSize: "22px",
                        fontWeight: "bold",
                        boxShadow: "0 0 15px rgba(0,0,0,0.5)",
                        cursor: "pointer",
                    }}
                >
                    E
                </button>
            )}

            {nearEscalator && !isTransitioning && (
                <div
                    style={{
                        position: "absolute",
                        bottom: isMobile ? "160px" : "40px",
                        left: "50%",
                        transform: "translateX(-50%)",
                        zIndex: 200,
                        maxWidth: "calc(100vw - 24px)",
                        boxSizing: "border-box",
                        textAlign: "center",
                        background: "rgba(15,23,42,0.9)",
                        color: "#fff",
                        padding: narrow ? "12px 16px" : "14px 28px",
                        borderRadius: "12px",
                        border: "2px solid #10b981",
                        boxShadow: "0 0 20px rgba(16,185,129,0.6)",
                        fontSize: narrow ? "15px" : "18px",
                        fontWeight: "bold",
                    }}
                >
                    {t("اضغط")}{" "}
                    <span style={{ color: "#10b981", fontSize: narrow ? "19px" : "22px" }}>
                        [ E ]
                    </span>{" "}
                    {nearEscalator.direction === "UP"
                        ? t("للصعود للدور الثاني ⬆️")
                        : t("للنزول للدور الأرضي ⬇️")}
                </div>
            )}

            {nearbyStore && !nearEscalator && !activeStore && (
                <div
                    style={{
                        position: "absolute",
                        bottom: isMobile ? "160px" : "40px",
                        left: "50%",
                        transform: "translateX(-50%)",
                        zIndex: 200,
                        maxWidth: "calc(100vw - 24px)",
                        boxSizing: "border-box",
                        textAlign: "center",
                        background: "rgba(15,23,42,0.9)",
                        color: "#fff",
                        padding: narrow ? "12px 16px" : "14px 28px",
                        borderRadius: "12px",
                        border: "2px solid #7c3cff",
                        boxShadow: "0 0 20px rgba(124,60,255,0.6)",
                        fontSize: narrow ? "15px" : "18px",
                        fontWeight: "bold",
                    }}
                >
                    {t("اضغط")}{" "}
                    <span style={{ color: "#7c3cff", fontSize: narrow ? "19px" : "22px" }}>
                        [ E ]
                    </span>{" "}
                    {t("للدخول إلى")} {nearbyStore.storeName || nearbyStore.id}
                </div>
            )}

            {activeStore && !isInsideStore && (
    <div
        style={{
            position: "absolute",
            inset: 0,
            zIndex: 300,
            background: "rgba(0,0,0,0.85)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
        }}
    >
                    <div
                        style={{
                            background: "#1a1d24",
                            color: "#fff",
                            padding: "30px",
                            borderRadius: "20px",
                            border: "1px solid #333",
                            maxWidth: "420px",
                            width: "90%",
                            textAlign: "center",
                            boxShadow: "0 10px 30px rgba(0,0,0,0.5)",
                        }}
                    >
                        {activeStore.shopLogo && (
                            <img
                               src={getStoreLogoUrl(activeStore.shopLogo)}
                                alt={t("Store Logo")}
                                style={{
                                    width: "90px",
                                    height: "90px",
                                    borderRadius: "50%",
                                    objectFit: "cover",
                                    marginBottom: "15px",
                                }}
                            />
                        )}

                        <h2 style={{ margin: "5px 0", fontSize: "24px" }}>
                            {activeStore.storeName || activeStore.id}
                        </h2>

                        <p style={{ color: "#7c3cff", fontWeight: "bold" }}>
                            {activeStore.shopSpecializes ||
                                t("متجر متعدّد الأغراض")}
                        </p>
{/* Store Rating */}
<div
    style={{
        margin: "14px 0",
        padding: "13px",
        borderRadius: "12px",
        background: "rgba(124,60,255,0.12)",
        border: "1px solid rgba(124,60,255,0.3)",
        direction: dir(),
    }}
>
    <div
        style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "10px",
        }}
    >
        <strong
            style={{
                fontSize: "25px",
                color: "#fbbf24",
            }}
        >
            {reviewsLoading
                ? "..."
                : storeReviewsSummary.average_rating.toFixed(1)}
        </strong>

        <span style={{ color: "#fbbf24", fontSize: "20px" }}>
            {"★".repeat(
                Math.round(storeReviewsSummary.average_rating)
            )}
            {"☆".repeat(
                5 - Math.round(storeReviewsSummary.average_rating)
            )}
        </span>
    </div>

    <p
        style={{
            color: "#cbd5e1",
            fontSize: "12px",
            margin: "5px 0 10px",
            textAlign: "center",
        }}
    >
        {reviewsLoading
            ? t("جاري تحميل التقييمات...")
            : t("{0} تقييم من العملاء", storeReviewsSummary.reviews_count)}
    </p>

    <button
        type="button"
        onClick={() => setShowStoreReviews(true)}
        style={{
            width: "100%",
            padding: "9px",
            borderRadius: "8px",
            border: "1px solid #a78bfa",
            background: "rgba(124,60,255,0.2)",
            color: "#ddd6fe",
            cursor: "pointer",
            fontWeight: "bold",
        }}
    >
        {t("⭐ مشاهدة آراء العملاء")}
    </button>
</div>
                        <div
                            style={{
                                background: "#252932",
                                padding: "12px",
                                borderRadius: "10px",
                                margin: "15px 0",
                                textAlign: "start",
                            }}
                        >
                            
                            {activeStore.canOpenRental && (
                                <>
                            <p style={{ margin: "4px 0", color: "#ccc" }}>
                                {t("رمز المحل:")} <b>{activeStore.storeCode}</b>
                            </p>
                            <p style={{ margin: "4px 0", color: "#ccc" }}>
    {t("الإيجار الشهري:")}{" "}
    <b style={{ color: "#4ade80" }}>
        {activeStore.monthlyRent?.toLocaleString(locale(), {
            minimumFractionDigits: 0,
            maximumFractionDigits: 2,
        })}{" "}
        {t("ج.م")}
    </b>
</p></>)}
                            <p style={{ margin: "4px 0", color: "#ccc" }}>
                                {t("الحالة:")}{" "}
                                <b
                                    style={{
                                        color:
                                            activeStore.storeStatus ===
                                            "AVAILABLE"
                                                ? "#10b981"
                                                : "#ef4444",
                                    }}
                                >
                                    {activeStore.storeStatus ===
                                    "AVAILABLE"
                                        ? t("متاح للحجز")
                                        : t("محجوز")}
                                </b>
                            </p>
                        </div>

                        {activeStore.canEnter && (
    <p
        style={{
            color: "#10b981",
            fontWeight: "bold",
            marginTop: "12px",
        }}
    >
        {t("✓ يمكنك الدخول إلى هذا المحل")}
    </p>
)}

{activeStore.accessError && (
    <p
        style={{
            color: "#ef4444",
            fontWeight: "bold",
            marginTop: "12px",
        }}
    >
        {activeStore.accessError}
    </p>
)}

                        <div
    style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "10px",
        justifyContent: "center",
        marginTop: "20px",
    }}
>
   {activeStore.canEnter && (
    <button
        onClick={() => enterStore(activeStore)}
        style={{
            padding: "12px 24px",
            borderRadius: "10px",
            border: "none",
            background: "#10b981",
            color: "#fff",
            fontWeight: "bold",
            cursor: "pointer",
        }}
    >
        {t("دخول المحل")}
    </button>
)}

    {activeStore.canOpenRental && vendorBlocked && (
    <p style={{ color: "#fbbf24", fontSize: "13px", lineHeight: 1.7 }}>
        {vendorStatus(user) === "rejected"
            ? t("لم تتم الموافقة على حساب البائع، لذلك لا يمكنك حجز محل.")
            : t("حسابك في انتظار موافقة الإدارة. يمكنك حجز محل بعد الموافقة.")}
    </p>
)}

    {activeStore.canOpenRental && !vendorBlocked && !rentalRequest && (
    <button
        type="button"
        onClick={handleCreateRental}
        disabled={rentalLoading}
        style={{
            padding: "12px 24px",
            borderRadius: "10px",
            border: "none",
            background: rentalLoading ? "#555" : "#7c3cff",
            color: "#fff",
            fontWeight: "bold",
            cursor: rentalLoading ? "not-allowed" : "pointer",
            opacity: rentalLoading ? 0.7 : 1,
        }}
    >
        {rentalLoading ? t("جاري إرسال الطلب...") : t("حجز المحل")}
    </button>
)}

{rentalMessage && (
    <div
        style={{
            marginTop: "15px",
            padding: "12px",
            borderRadius: "10px",
            background:
                rentalMessageType === "success"
                    ? "rgba(16,185,129,0.12)"
                    : "rgba(239,68,68,0.12)",
            border:
                rentalMessageType === "success"
                    ? "1px solid rgba(16,185,129,0.4)"
                    : "1px solid rgba(239,68,68,0.4)",
            color:
                rentalMessageType === "success"
                    ? "#4ade80"
                    : "#f87171",
            fontSize: "13px",
            lineHeight: 1.7,
        }}
    >
        {rentalMessage}
    </div>
)}
    <button
        onClick={() => setActiveStore(null)}
        style={{
            padding: "12px 24px",
            borderRadius: "10px",
            border: "1px solid rgba(255,255,255,0.2)",
            background: "rgba(255,255,255,0.08)",
            color: "#fff",
            fontWeight: "bold",
            cursor: "pointer",
        }}
    >
        {t("إغلاق")}
    </button>
</div>
                    </div>
                </div>
            )}

{isInsideStore && activeStore && (
    <>
        {/* leave the store: this button, the E key, or walking out of the door */}
        {!selectedProduct && (
            <button
                onClick={exitStore}
                style={{
                    position: "absolute",
                    top: narrow ? "10px" : "20px",
                    left: "50%",
                    transform: "translateX(-50%)",
                    zIndex: 230,
                    padding: narrow ? "9px 14px" : "10px 20px",
                    borderRadius: "10px",
                    border: "1px solid rgba(255,255,255,0.2)",
                    background: "rgba(15,23,42,0.9)",
                    color: "#fff",
                    cursor: "pointer",
                    fontWeight: "bold",
                    fontSize: narrow ? "13px" : "14px",
                    whiteSpace: "nowrap",
                }}
            >
                {t("← خروج من المحل (E)")}
            </button>
        )}

        {/* every product of the store in a list: open any product (and Try on) without walking to it */}
        {!selectedProduct && (
            <div
                style={{
                    position: "absolute",
                    left: isMobile ? "16px" : "20px",
                    bottom: isMobile ? "160px" : "20px",
                    zIndex: 230,
                    width: showStoreProducts ? "min(340px, calc(100vw - 32px))" : "auto",
                    maxHeight: isMobile ? "40vh" : "60vh",
                    overflowY: "auto",
                    borderRadius: "14px",
                    background: "rgba(15, 23, 42, 0.94)",
                    border: "1px solid rgba(124, 60, 255, 0.6)",
                    color: "#fff",
                    direction: dir(),
                    boxSizing: "border-box",
                }}
            >
                <button
                    onClick={() => setShowStoreProducts((v) => !v)}
                    style={{
                        width: "100%",
                        padding: "12px 16px",
                        background: "transparent",
                        border: "none",
                        color: "#fff",
                        fontWeight: 700,
                        fontSize: "15px",
                        cursor: "pointer",
                        textAlign: "start",
                    }}
                >
                    {t("🛍️ منتجات المحل (")}{storeProducts.length}) {showStoreProducts ? "▾" : "▸"}
                </button>

                {showStoreProducts && (
                    <div style={{ padding: "0 10px 10px" }}>
                        {storeProducts.length === 0 && (
                            <div style={{ padding: "8px", opacity: 0.7 }}>{t("جاري التحميل...")}</div>
                        )}

                        {storeProducts.map((product) => {
                            const image = product.image
                                ? `${SERVER_BASE_URL}/${String(product.image).replace(/^\/+/, "")}`
                                : null;
                            const tryOn = product.tryon_status === "ready";

                            return (
                                <button
                                    key={product.product_id}
                                    onClick={() => {
                                        setShowStoreProducts(false);
                                        setSelectedProduct(product);
                                        setSelectedProductVariants([]);
                                        setSelectedVariant(null);
                                        setSelectedImageIndex(0);
                                        setCartQuantity(1);
                                        setCartMessage("");
                                        setCartMessageType("");
                                        readActiveVariants(product).then((variants) => {
                                            // not when another product was opened meanwhile
                                            if (selectedProductRef.current === product) setSelectedProductVariants(variants);
                                        });
                                    }}
                                    style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "10px",
                                        width: "100%",
                                        padding: "8px",
                                        marginTop: "6px",
                                        borderRadius: "10px",
                                        background: "rgba(255,255,255,0.06)",
                                        border: "1px solid rgba(255,255,255,0.08)",
                                        color: "#fff",
                                        cursor: "pointer",
                                        textAlign: "start",
                                    }}
                                >
                                    {image ? (
                                        <img
                                            src={image}
                                            alt=""
                                            loading="lazy"
                                            style={{ width: "44px", height: "44px", objectFit: "cover", borderRadius: "8px", flexShrink: 0 }}
                                        />
                                    ) : (
                                        <div style={{ width: "44px", height: "44px", borderRadius: "8px", background: "#252936", flexShrink: 0 }} />
                                    )}
                                    <span style={{ flex: 1 }}>
                                        {pick(product.product_name_ar, product.product_name_en) || product.product_name || `#${product.product_id}`}
                                    </span>
                                    {tryOn && (
                                        <span style={{ fontSize: "11px", padding: "3px 7px", borderRadius: "999px", background: "#7c3cff" }}>
                                            {t("👕 تجربة")}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
        )}

        {/* Product Details Sidebar */}
        {selectedProduct && (
            
            <div
                style={{
                    position: "absolute",
                    top: narrow ? "10px" : "90px",
                    left: narrow ? "12px" : "20px",
                    bottom: narrow ? "12px" : "20px",
                    width: narrow ? "min(390px, calc(100vw - 24px))" : "min(390px, calc(100vw - 40px))",
                    zIndex: 240,
                    overflowY: "auto",
                    padding: "18px",
                    borderRadius: "16px",
                    background: "rgba(15, 23, 42, 0.96)",
                    border: "1px solid rgba(124, 60, 255, 0.6)",
                    color: "#fff",
                    boxSizing: "border-box",
                }}
            >
                <button
                    onClick={() => {
    setSelectedProduct(null);
    setSelectedProductVariants([]);
    setSelectedVariant(null);
    setSelectedImageIndex(0);
     setCartQuantity(1);
    setCartMessage("");
    setCartMessageType("");
}}
                    style={{
                        float: dir() === "rtl" ? "left" : "right",
                        background: "transparent",
                        border: "none",
                        color: "#fff",
                        cursor: "pointer",
                        fontSize: "20px",
                    }}
                >
                    ✕
                </button>
                    
                <h3
                    style={{
                        color: "#c4b5fd",
                        marginTop: 0,
                        marginBottom: "18px",
                    }}
                >
                    {t("تفاصيل المنتج")}
                </h3>

                {(() => {
    const images = Array.isArray(selectedProduct.images)
        ? selectedProduct.images
        : [];

    const imageList = images
        .map((image) => {
            const path =
                (typeof image === "string" ? image : null) ||
                image?.image_url ||
                image?.image_path ||
                image?.image;

            if (!path || typeof path !== "string") return null;

            if (/^https?:\/\//i.test(path)) return path;

            let cleanPath = path.replace(/^\/+/, "");

            if (cleanPath.startsWith("gamemall/server/")) {
                cleanPath = cleanPath.slice("gamemall/server/".length);
            } else if (cleanPath.startsWith("server/")) {
                cleanPath = cleanPath.slice("server/".length);
            }

            return `${SERVER_BASE_URL}/${cleanPath}`;
        })
        .filter(Boolean);

    const fallbackPath =
        selectedProduct.image_url ||
        selectedProduct.image_path ||
        selectedProduct.product_image ||
        selectedProduct.image;

    const fallbackUrl = fallbackPath
        ? /^https?:\/\//i.test(fallbackPath)
            ? fallbackPath
            : `${SERVER_BASE_URL}/${fallbackPath.replace(/^\/+/, "")}`
        : null;

    const galleryImages = imageList.length
        ? imageList
        : fallbackUrl
            ? [fallbackUrl]
            : [];

    const currentImage =
        galleryImages[selectedImageIndex] ||
        galleryImages[0];

    return (
        <div style={{ marginBottom: "18px" }}>
            {currentImage ? (
                <img
                    src={currentImage}
                    alt={
                        pick(selectedProduct.product_name_ar, selectedProduct.product_name_en) ||
                        t("Product")
                    }
                    onError={(e) => {
                        console.error(
                            "Product image failed:",
                            e.currentTarget.src
                        );
                    }}
                    style={{
                        width: "100%",
                        height: "230px",
                        objectFit: "contain",
                        background: "#080d18",
                        border: "1px solid rgba(124,60,255,0.3)",
                        borderRadius: "12px",
                        display: "block",
                    }}
                />
            ) : (
                <div
                    style={{
                        height: "230px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "#080d18",
                        borderRadius: "12px",
                        color: "#aaa",
                    }}
                >
                    {t("لا توجد صورة للمنتج")}
                </div>
            )}

            {galleryImages.length > 1 && (
                <div
                    style={{
                        display: "flex",
                        gap: "8px",
                        marginTop: "10px",
                        overflowX: "auto",
                        paddingBottom: "5px",
                    }}
                >
                    {galleryImages.map((image, index) => (
                        <button
                            key={`${image}-${index}`}
                            onClick={() => setSelectedImageIndex(index)}
                            style={{
                                flex: "0 0 68px",
                                width: "68px",
                                height: "62px",
                                padding: "3px",
                                borderRadius: "8px",
                                overflow: "hidden",
                                cursor: "pointer",
                                border:
                                    selectedImageIndex === index
                                        ? "2px solid #a855f7"
                                        : "1px solid #3b4255",
                                background: "#080d18",
                                boxShadow:
                                    selectedImageIndex === index
                                        ? "0 0 10px rgba(124,60,255,0.5)"
                                        : "none",
                            }}
                        >
                            <img
                                src={image}
                                alt={t("صورة {0}", index + 1)}
                                style={{
                                    width: "100%",
                                    height: "100%",
                                    objectFit: "contain",
                                }}
                            />
                        </button>
                    ))}
                </div>
            )}

            {galleryImages.length > 1 && (
                <small
                    style={{
                        display: "block",
                        textAlign: "center",
                        color: "#a78bfa",
                        marginTop: "7px",
                    }}
                >{t("الصورة {0} من {1}", selectedImageIndex + 1, galleryImages.length)}</small>
            )}
        </div>
    );
})()}

                {selectedProductVariants.length > 0 && (
    <div
        style={{
            marginTop: "22px",
            direction: dir(),
        }}
    >
        <h3
            style={{
                color: "#c4b5fd",
                fontSize: "17px",
                marginBottom: "14px",
            }}
        >
            {t("اختار المواصفات")}
        </h3>

        <div
            style={{
                display: "flex",
                flexDirection: "column",
                gap: "10px",
            }}
        >
            {selectedProductVariants.map((variant) => {
                const isSelected =
                    Number(selectedVariant?.variant_id) ===
                    Number(variant.variant_id);

                return (
                    <button
                        key={variant.variant_id}
                        type="button"
                        onClick={() => setSelectedVariant(variant)}
                        style={{
                            width: "100%",
                            boxSizing: "border-box",
                            padding: "13px",
                            textAlign: "start",
                            borderRadius: "11px",
                            cursor: "pointer",
                            color: "#fff",
                            background: isSelected
                                ? "rgba(124,60,255,0.2)"
                                : "rgba(30,38,58,0.85)",
                            border: isSelected
                                ? "2px solid #a855f7"
                                : "1px solid rgba(255,255,255,0.12)",
                            boxShadow: isSelected
                                ? "0 0 12px rgba(124,60,255,0.2)"
                                : "none",
                        }}
                    >
                        <div
                            style={{
                                display: "flex",
                                flexWrap: "wrap",
                                gap: "7px",
                                marginBottom: "12px",
                            }}
                        >
                            {(variant.attributes || []).map((attribute) => (
                                <span
                                    key={attribute.attribute_id}
                                    style={{
                                        display: "inline-flex",
                                        flexDirection: "column",
                                        gap: "4px",
                                        padding: "7px 9px",
                                        borderRadius: "7px",
                                        background: "rgba(0,0,0,0.25)",
                                        minWidth: "75px",
                                        maxWidth: "100%",
                                    }}
                                >
                                    <small
                                        style={{
                                            color: "#a78bfa",
                                            fontSize: "11px",
                                        }}
                                    >
                                        {pick(attribute.attribute_name_ar, attribute.attribute_name_en)}
                                    </small>

                                    <strong
                                        style={{
                                            fontSize: "12px",
                                            overflowWrap: "anywhere",
                                        }}
                                    >
                                        {pick(attribute.value_name_ar, attribute.value_name_en)}
                                    </strong>
                                </span>
                            ))}
                        </div>

                        <div
                            style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                flexWrap: "wrap",
                                gap: "8px",
                            }}
                        >
                            {(() => {
    const price = getCustomerPrice(variant, selectedProduct);

    return (
        <div
            style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                gap: "4px",
            }}
        >
            <strong
                style={{
                    color: price.hasDiscount ? "#4ade80" : "#d8b4fe",
                    fontSize: "16px",
                }}
            >
                {price.finalPrice.toLocaleString(locale(), {
                    maximumFractionDigits: 2,
                })}{" "}
                {t("ج.م")}
            </strong>

            {price.hasDiscount && (
                <>
                    <span
                        style={{
                            color: "#94a3b8",
                            textDecoration: "line-through",
                            fontSize: "12px",
                        }}
                    >
                        {price.originalPrice.toLocaleString(locale())} {t("ج.م")}
                    </span>

                    <span
                        style={{
                            color: "#fbbf24",
                            fontSize: "11px",
                            fontWeight: "bold",
                        }}
                    >{t("توفير {0} ج.م", price.discountAmount.toLocaleString(locale(), {
                            maximumFractionDigits: 2,
                        }))}</span>
                </>
            )}
        </div>
    );
})()}

                            <small style={{ color: "#cbd5e1" }}>{t("المتاح: {0}", Number(variant.stock_quantity))}</small>
                        </div>

                        {isSelected && (
                            <div
                                style={{
                                    color: "#c4b5fd",
                                    fontSize: "12px",
                                    marginTop: "9px",
                                }}
                            >
                                {t("✓ تم اختيار هذه المواصفات")}
                            </div>
                        )}
                    </button>
                );
            })}
        </div>
    </div>
)}

{selectedProductVariants.length === 0 && (
    <div
        style={{
            marginTop: "18px",
            padding: "14px",
            borderRadius: "12px",
            background: "rgba(30,38,58,0.85)",
            border: "1px solid rgba(255,255,255,0.12)",
            direction: dir(),
        }}
    >
        <h3
            style={{
                color: "#c4b5fd",
                fontSize: "16px",
                marginTop: 0,
                marginBottom: "12px",
            }}
        >
            {t("بيانات المنتج")}
        </h3>

        <div
            style={{
                display: "flex",
                justifyContent: "space-between",
                gap: "10px",
                marginBottom: "10px",
            }}
        >
            <span style={{ color: "#cbd5e1" }}>{t("السعر")}</span>

            {(() => {
    const price = getCustomerPrice(selectedProduct);

    return (
        <div
            style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                gap: "5px",
            }}
        >
            <strong
                style={{
                    color: price.hasDiscount ? "#4ade80" : "#d8b4fe",
                    fontSize: "17px",
                }}
            >
                {price.finalPrice.toLocaleString(locale(), {
                    maximumFractionDigits: 2,
                })}{" "}
                {t("ج.م")}
            </strong>

            {price.hasDiscount && (
                <>
                    <span
                        style={{
                            color: "#94a3b8",
                            textDecoration: "line-through",
                            fontSize: "12px",
                        }}
                    >
                        {price.originalPrice.toLocaleString(locale())} {t("ج.م")}
                    </span>

                    <span
                        style={{
                            color: "#fbbf24",
                            fontSize: "12px",
                            fontWeight: "bold",
                        }}
                    >{t("توفير {0} ج.م", price.discountAmount.toLocaleString(locale()))}</span>
                </>
            )}
        </div>
    );
})()}
        </div>

        <div
            style={{
                display: "flex",
                justifyContent: "space-between",
                gap: "10px",
            }}
        >
            <span style={{ color: "#cbd5e1" }}>{t("المخزون")}</span>

            <strong>
                {selectedProduct.stock_quantity ?? t("غير محدد")}
            </strong>
        </div>
    </div>
)}

{/* Add to Cart */}
<div
    style={{
        marginTop: "22px",
        direction: dir(),
        borderTop: "1px solid rgba(255,255,255,0.12)",
        paddingTop: "18px",
    }}
>
    <label
        style={{
            display: "block",
            color: "#c4b5fd",
            marginBottom: "10px",
            fontWeight: "bold",
        }}
    >
        {t("الكمية")}
    </label>

    <input
        type="number"
        min="1"
        max={
            selectedVariant
                ? Number(selectedVariant.stock_quantity)
                : Number(selectedProduct.stock_quantity)
        }
        value={cartQuantity}
        onChange={(e) => {
            setCartQuantity(e.target.value);
            setCartMessage("");
        }}
        style={{
            width: "100%",
            boxSizing: "border-box",
            padding: "12px",
            borderRadius: "9px",
            background: "#080d18",
            color: "#fff",
            border: "1px solid rgba(124,60,255,0.5)",
            outline: "none",
            marginBottom: "14px",
        }}
    />

    {canTryOn(selectedProduct, avatarCustomization) && (
        <button
            type="button"
            onClick={() => setShowTryOn(true)}
            style={{
                width: "100%",
                padding: "13px",
                marginBottom: "10px",
                borderRadius: "10px",
                border: "1px solid #a78bfa",
                background: "transparent",
                color: "#e9d5ff",
                fontWeight: "bold",
                fontSize: "15px",
                cursor: "pointer",
            }}
        >
            {t("👕 جرّبه على شخصيتك")}
        </button>
    )}

    <button
        type="button"
        onClick={handleAddToCart}
        disabled={cartLoading}
        style={{
            width: "100%",
            padding: "14px",
            border: "none",
            borderRadius: "10px",
            background: cartLoading ? "#555" : "#7c3cff",
            color: "#fff",
            fontWeight: "bold",
            fontSize: "15px",
            cursor: cartLoading ? "not-allowed" : "pointer",
            boxShadow: "0 0 15px rgba(124,60,255,0.3)",
        }}
    >
        {cartLoading ? t("جاري الإضافة...") : t("🛒 أضف إلى السلة")}
    </button>

    {cartMessage && (
        <div
            style={{
                marginTop: "12px",
                padding: "11px",
                borderRadius: "8px",
                background:
                    cartMessageType === "success"
                        ? "rgba(16,185,129,0.12)"
                        : "rgba(239,68,68,0.12)",
                color:
                    cartMessageType === "success"
                        ? "#10b981"
                        : "#f87171",
                fontSize: "13px",
                textAlign: "center",
            }}
        >
            {cartMessage}
        </div>
    )}
</div>
            </div>
        )}

        {/* Exit Store Button (desktop; on phone widths the top exit button is
            always reachable so it never sits on top of the product sheet) */}
        {!narrow && (
        <button
            onClick={() => {
                setSelectedProduct(null);
                setSelectedImageIndex(0);
                exitStore();
            }}
            style={{
                position: "absolute",
                top: "90px",
                right: "20px",
                zIndex: 240,
                padding: "10px 16px",
                border: 0,
                borderRadius: "8px",
                background: "#7c3cff",
                color: "#fff",
                cursor: "pointer",
            }}
        >
            {t("الخروج من المتجر")}
        </button>
        )}
    </>
)}
            {is3DLost && (
                <div role="alert" dir="auto" style={{ position: "absolute", inset: 0, zIndex: 250, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "14px", padding: "20px", textAlign: "center", background: "#0b0f1a", color: "#fff", fontFamily: "Arial, sans-serif" }}>
                    <p style={{ margin: 0 }}>{t("توقف عرض المول ثلاثي الأبعاد. أعد تحميل الصفحة.")}</p>
                    <button type="button" onClick={() => window.location.reload()} style={{ padding: "12px 24px", borderRadius: "10px", border: 0, background: "#7c3cff", color: "#fff", fontWeight: "bold", cursor: "pointer" }}>{t("Reload")}</button>
                </div>
            )}
            <Canvas
                onCreated={({ gl }) => {
                    gl.domElement.addEventListener("webglcontextlost", (e) => {
                        e.preventDefault(); // lets the browser give the context back
                        setIs3DLost(true);
                    });
                    gl.domElement.addEventListener("webglcontextrestored", () => setIs3DLost(false));
                }}
                camera={{
                    position: [0, 4, -77],
                    fov: 65,
                }}
                dpr={[1, 1.25]}
            >
                {/* The scene waits for its own fonts and models here. Without this the whole page is
                    suspended while they load, and in dev (StrictMode) React then runs the canvas
                    clean-up again when the page comes back: WebGL is lost and the mall stays white. */}
                <Suspense fallback={null}>
                {start && <MallScene
                    groundStores={groundStores}
                    secondStores={secondStores}
                    onAvatarMove={handleAvatarMove}
                    isTransitioning={isTransitioning}
                    ridePath={ridePath}
                    avatarMeshRef={avatarMeshRef}
                    onEscalatorComplete={() => {
                        setIsTransitioning(false);
                        setNearEscalator(null);
                    }}
                    controlsRef={controlsRef}
                    canMove={canMoveNow}
                    joystickInput={isIntroWalking ? INTRO_JOYSTICK : joystickInput}
                    introActive={isIntroWalking}
                    onIntroComplete={() => setIsIntroWalking(false)}
                    activeStore={activeStore}
                    onExitStore={exitStore}
                        
                   
                    avatarCustomization={avatarCustomization}
                    isInsideStore={isInsideStore}
                    start={start}
                    followRef={followRef}
                    otherPlayers={otherPlayers}
                    soundOn={isMusicEnabled}
                    
                    onLayoutLoaded={setStoreLayout}
                    onProductSelect={(product, variants = []) => {
    setShowStoreProducts(false);
    setSelectedProduct(product);
    setSelectedProductVariants(variants);
    setSelectedVariant(null);
    setSelectedImageIndex(0);

    setCartQuantity(1);
    setCartMessage("");
    setCartMessageType("");
}}        />}
                </Suspense>

                <OrbitControls
                    ref={controlsRef}
                    enableDamping={true}
                    dampingFactor={0.08}
                    rotateSpeed={0.7}
                    zoomSpeed={1.0}
                    enablePan={false}
                    minPolarAngle={0.1}
                    maxPolarAngle={Math.PI / 2.05}
                    maxDistance={12}
                />
            </Canvas>

            {showStoreReviews && activeStore && (
    <div
        style={{
            position: "absolute",
            inset: 0,
            zIndex: 500,
            background: "rgba(0,0,0,0.8)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            padding: "15px",
        }}
    >
        <div
            style={{
                width: "min(550px, 100%)",
                maxHeight: "85vh",
                overflowY: "auto",
                background: "#151b2b",
                border: "1px solid rgba(124,60,255,0.5)",
                borderRadius: "18px",
                padding: "22px",
                color: "#fff",
                direction: dir(),
                boxSizing: "border-box",
            }}
        >
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "20px",
                }}
            >
                <h2 style={{ margin: 0, color: "#c4b5fd" }}>
                    {t("آراء العملاء")}
                </h2>

                <button
                    onClick={() => setShowStoreReviews(false)}
                    style={{
                        background: "transparent",
                        border: "none",
                        color: "#fff",
                        fontSize: "24px",
                        cursor: "pointer",
                    }}
                >
                    ✕
                </button>
            </div>

            <h3 style={{ margin: "0 0 5px" }}>
                {activeStore.storeName}
            </h3>

            <div
                style={{
                    textAlign: "center",
                    padding: "20px",
                    background: "rgba(124,60,255,0.12)",
                    borderRadius: "12px",
                    marginBottom: "18px",
                }}
            >
                <div
                    style={{
                        fontSize: "36px",
                        color: "#fbbf24",
                        fontWeight: "bold",
                    }}
                >
                    {storeReviewsSummary.average_rating.toFixed(1)}
                </div>

                <div style={{ color: "#fbbf24", fontSize: "24px" }}>
                    {"★".repeat(
                        Math.round(storeReviewsSummary.average_rating)
                    )}
                    {"☆".repeat(
                        5 - Math.round(storeReviewsSummary.average_rating)
                    )}
                </div>

                <small style={{ color: "#cbd5e1" }}>{t("{0} تقييم", storeReviewsSummary.reviews_count)}</small>
            </div>

            {reviewsLoading ? (
                <p style={{ textAlign: "center", color: "#c4b5fd" }}>
                    {t("جاري تحميل التقييمات...")}
                </p>
            ) : reviewsError ? (
                <div style={{ textAlign: "center", color: "#f87171" }}>
                    <p>{reviewsError}</p>
                    <button
                        onClick={() => loadStoreReviews(activeStore.storeId)}
                        style={playerButtonStyle}
                    >
                        {t("إعادة المحاولة")}
                    </button>
                </div>
            ) : storeReviews.length === 0 ? (
                <p
                    style={{
                        textAlign: "center",
                        color: "#aaa",
                        padding: "25px",
                    }}
                >
                    {t("لا توجد تقييمات لهذا المتجر حتى الآن.")}
                </p>
            ) : (
                <div
                    style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "12px",
                    }}
                >
                    {storeReviews.map((review) => (
                        <div
                            key={review.review_id}
                            style={{
                                padding: "15px",
                                background: "#20283a",
                                borderRadius: "12px",
                                border: "1px solid rgba(255,255,255,0.08)",
                            }}
                        >
                            <div
                                style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    gap: "10px",
                                    flexWrap: "wrap",
                                }}
                            >
                                <strong style={{ color: "#c4b5fd" }}>
                                    {review.reviewer_label ||
                                        t("عميل موثّق")}
                                </strong>

                                <span style={{ color: "#999", fontSize: "11px" }}>
                                    {review.created_at
                                        ? new Date(
                                            review.created_at
                                        ).toLocaleDateString(locale())
                                        : ""}
                                </span>
                            </div>

                            <div
                                style={{
                                    color: "#fbbf24",
                                    margin: "8px 0",
                                    fontSize: "18px",
                                }}
                            >
                                {"★".repeat(
                                    Math.max(
                                        0,
                                        Math.min(5, Number(review.rating) || 0)
                                    )
                                )}
                                {"☆".repeat(
                                    5 - Math.max(
                                        0,
                                        Math.min(5, Number(review.rating) || 0)
                                    )
                                )}
                            </div>

                            <p
                                style={{
                                    color: "#e2e8f0",
                                    fontSize: "14px",
                                    lineHeight: 1.7,
                                    margin: 0,
                                    overflowWrap: "anywhere",
                                }}
                            >
                                {review.review_text ||
                                    t("لم يكتب العميل تعليقًا.")}
                            </p>
                        </div>
                    ))}
                </div>
            )}
        </div>
    </div>
)}
        </div>
    );
}