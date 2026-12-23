import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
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
import MallAdvertisements from "../Componant/Mall/MallAdvertisements";
import OtherPlayers, { useMallPresence } from "../Componant/Mall/OtherPlayers";



// The customer starts outside the door and walks into the mall on their own.
const MALL_ENTRANCE_SPAWN = [0, 0, -72];
const MALL_ENTRANCE_INSIDE = [0, 0, -50]; // must stay > -53 for the collision check
const INTRO_JOYSTICK = { x: 0, z: -1 };    // same input as the touch joystick: straight ahead
const INTRO_TIMEOUT = 12;                  // seconds, then the avatar is placed inside

// Unfinished: customers cannot hear each other yet. Off unless VITE_VOICE_CHAT=1 (see .env.example).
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

const ESCALATOR_LEFT_GROUND = [-33.5, 0, 0];
const ESCALATOR_LEFT_SECOND = [-20.5, 5.5, 0];

const ESCALATOR_RIGHT_GROUND = [33.5, 0, 0];
const ESCALATOR_RIGHT_SECOND = [20.5, 5.5, 0];

/* قائمة موحّدة بكل السلالم؛ أي سلم جديد يتضاف هنا بس */
const ESCALATORS = [
    { id: "left", groundPos: ESCALATOR_LEFT_GROUND, secondPos: ESCALATOR_LEFT_SECOND },
    { id: "right", groundPos: ESCALATOR_RIGHT_GROUND, secondPos: ESCALATOR_RIGHT_SECOND },
];

function mapApiStore(store) {
    const code = store.store_code || store.shop_name;

    return {
        id: code,

        position: [
            Number(store.position_x) || 0,
            Number(store.position_y) || 0,
            Number(store.position_z) || 0,
        ],

        rotation: Number(store.rotation) || 0,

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

function CameraFollower({ avatarMeshRef, controlsRef, isInsideStore = false, activeStore = null }) {
    const prevAvatarPos = useRef(null);
    const { scene, camera } = useThree();
    const raycaster = useMemo(() => new THREE.Raycaster(), []);
    const frameCount = useRef(0);

    // the distance the user picked with zoom; the camera only comes closer than this
    // while a real wall is between it and the avatar, then eases back out
    const desiredDist = useRef(null);
    const allowedDist = useRef(null);
    const userActive = useRef(false);
    const settleFrames = useRef(0);

    useEffect(() => {
        const controls = controlsRef.current;
        if (!controls) return;

        // OrbitControls applies a wheel/pinch zoom on its next update(), so the new
        // distance is read a few frames after the gesture ends (see useFrame)
        const onStart = () => { userActive.current = true; };
        const onEnd = () => { userActive.current = false; settleFrames.current = 6; };

        controls.addEventListener("start", onStart);
        controls.addEventListener("end", onEnd);

        return () => {
            controls.removeEventListener("start", onStart);
            controls.removeEventListener("end", onEnd);
        };
    }, [controlsRef]);

    // inside a store: look down a bit more and stay closer, so counters and shelves
    // don't stand between the camera and the avatar, AND stand the camera on the shop's
    // door side (store-local +Z is the entrance) looking in: the orbit angle kept from
    // the mall view could sit on the inner side, looking out through the single-sided
    // walls at the plaza (looks like you are still outside). The mall view comes back on exit.
    useEffect(() => {
        const controls = controlsRef.current;
        if (!controls) return;

        if (isInsideStore) {
            controls.maxPolarAngle = 1.15;
            controls.maxDistance = 6;
            const rot = Number(activeStore?.rotation) || 0;
            const cosR = Math.cos(rot), sinR = Math.sin(rot);
            const spos = activeStore?.position || [0, 0, 0];
            const halfW = Math.max(((Number(activeStore?.width) || 6) / 2) - 0.5, 0.5);
            const halfD = (Number(activeStore?.depth) || 10) / 2;
            const avatar = avatarMeshRef.current && avatarMeshRef.current.position;
            const want = 4.6, camHeight = 3.2;
            if (avatar) {
                // Camera on the shop's door side (store-local +Z is the entrance), then
                // clamped INSIDE the room (local |x| <= w/2-0.5, z <= depth/2-0.5) so it
                // never sits in / behind the shopfront shell: the shop interior always
                // stays in view, and walking deeper pulls the camera in with the avatar.
                const wx = avatar.x + sinR * want;
                const wz = avatar.z + cosR * want;
                const dx = wx - spos[0], dz = wz - spos[2];
                let lx = dx * cosR - dz * sinR;
                let lz = dx * sinR + dz * cosR;
                lx = Math.max(-halfW, Math.min(halfW, lx));
                lz = Math.max(-halfD + 0.7, Math.min(halfD - 0.5, lz));
                controls.object.position.set(
                    spos[0] + lx * cosR + lz * sinR,
                    (avatar.y || 0) + camHeight,
                    spos[2] - lx * sinR + lz * cosR
                );
                controls.target.set(avatar.x, (avatar.y || 0) + 1.2, avatar.z);
                prevAvatarPos.current = avatar.clone();
            } else {
                const d = controls.object.position.distanceTo(controls.target);
                const w2 = Math.min(Math.max(d, 4), 6.5);
                controls.object.position.sub(controls.target).setLength(w2).add(controls.target);
            }
            desiredDist.current = want;
            allowedDist.current = want;
            userActive.current = false;
            settleFrames.current = 0;
        } else {
            controls.maxPolarAngle = Math.PI / 2.05;
            controls.maxDistance = 12;
        }

        controls.update();
    }, [isInsideStore, controlsRef, activeStore]);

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

    useFrame(() => {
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
            } else if (!userActive.current && !isInsideStore) {
                const minDist = controls.minDistance || 2;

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
                }

                // ease toward the allowed distance (in when blocked, back out when clear)
                const offset = camera.position.clone().sub(controls.target);
                const dist = offset.length();
                const next = THREE.MathUtils.lerp(dist, allowedDist.current, 0.15);

                if (Math.abs(next - dist) > 0.001) {
                    camera.position.copy(controls.target).add(offset.setLength(next));
                }
            }

            controls.update();
        } else {
            // first frame: start right behind the avatar, facing the way it faces
            // (the canvas camera starts at [0, 6, 14], about 60 m from the entrance
            // spawn, and that distance used to become the kept zoom distance)
            const yaw = avatarMeshRef.current.rotation.y || 0;
            controls.target.set(currentPos.x, currentPos.y + 1.2, currentPos.z);
            camera.position.set(
                currentPos.x - Math.sin(yaw) * START_BEHIND,
                currentPos.y + START_HEIGHT,
                currentPos.z - Math.cos(yaw) * START_BEHIND
            );
            desiredDist.current = camera.position.distanceTo(controls.target);
            allowedDist.current = desiredDist.current;

            controls.update();
        }

        prevAvatarPos.current = currentPos.clone();

        // Inside a store: keep the orbit camera inside the room (drag-rotate can never
        // swing it out through the single-sided walls into the plaza void).
        if (isInsideStore && activeStore) {
            const rot = Number(activeStore.rotation) || 0;
            const cosR = Math.cos(rot), sinR = Math.sin(rot);
            const spos = activeStore.position || [0, 0, 0];
            const halfW = Math.max(((Number(activeStore.width) || 6) / 2) - 0.45, 0.45);
            const halfD = Math.max(((Number(activeStore.depth) || 10) / 2) - 0.45, 0.45);
            const cam = controls.object.position;
            const dx = cam.x - spos[0], dz = cam.z - spos[2];
            const lx = dx * cosR - dz * sinR;
            const lz = dx * sinR + dz * cosR;
            const clx = Math.max(-halfW, Math.min(halfW, lx));
            const clz = Math.max(-halfD, Math.min(halfD, lz));
            if (clx !== lx || clz !== lz) {
                cam.x = spos[0] + clx * cosR + clz * sinR;
                cam.z = spos[2] - clx * sinR + clz * cosR;
            }
            const maxY = ((Number(activeStore.height) || 5.5) - 0.45);
            cam.y = Math.max(1.3, Math.min(maxY, cam.y));
        }
    });

    return null;
}

/* =========================================================
   ESCALATOR CONTROLLER
========================================================= */

function EscalatorController({
    isTransitioning,
    targetPos,
    avatarMeshRef,
    onComplete,
}) {
    useFrame((_, delta) => {
        if (
            !isTransitioning ||
            !avatarMeshRef.current ||
            !targetPos
        ) {
            return;
        }

        const currentPos = avatarMeshRef.current.position;
        const speed = 5 * delta;

        currentPos.x += (targetPos[0] - currentPos.x) * speed;
        currentPos.y += (targetPos[1] - currentPos.y) * speed;
        currentPos.z += (targetPos[2] - currentPos.z) * speed;

        const dist = Math.hypot(
            targetPos[0] - currentPos.x,
            targetPos[1] - currentPos.y,
            targetPos[2] - currentPos.z
        );

        if (dist < 0.3) {
            currentPos.set(
                targetPos[0],
                targetPos[1],
                targetPos[2]
            );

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

function worldToStoreLocal(point, store) {
    const dx = point[0] - store.position[0];
    const dz = point[2] - store.position[2];

    const cos = Math.cos(-store.rotation);
    const sin = Math.sin(-store.rotation);

    return {
        x: dx * cos - dz * sin,
        z: dx * sin + dz * cos,
    };
}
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
        const r = -(Number(item.rotation_y) || 0);
        const ox = dx * Math.cos(r) - dz * Math.sin(r);
        const oz = dx * Math.sin(r) + dz * Math.cos(r);

        if (
            Math.abs(ox) <= w / 2 + AVATAR_RADIUS_INDOOR &&
            Math.abs(oz) <= d / 2 + AVATAR_RADIUS_INDOOR
        ) {
            return true;
        }
    }

    return false;
}

function storeLocalToWorld(localPoint, store) {
    const cos = Math.cos(store.rotation || 0);
    const sin = Math.sin(store.rotation || 0);

    return [
        store.position[0] + localPoint.x * cos - localPoint.z * sin,
        store.position[1] + localPoint.y,
        store.position[2] + localPoint.x * sin + localPoint.z * cos,
    ];
}

/* =========================================================
   STORE INTERIOR COLLISION
========================================================= */

function createStoreInteriorCollisionChecker(store, onExit) {
    return (nextPosition) => {
        if (!store) return true;

        const local = worldToStoreLocal(nextPosition, store);

        const avatarRadius = 0.65;

        const halfWidth = store.width / 2;
        const halfDepth = store.depth / 2;

        const innerMinX = -halfWidth + avatarRadius;
        const innerMaxX = halfWidth - avatarRadius;

        const innerMinZ = -halfDepth + avatarRadius;
        const innerMaxZ = halfDepth - avatarRadius;

        const entranceWidth = Math.min(
            store.width * 0.32,
            2.4
        );

        const doorHalfWidth = entranceWidth / 2 + 0.45;

        const insideWidth =
            local.x >= innerMinX &&
            local.x <= innerMaxX;

        const insideDepth =
            local.z >= innerMinZ &&
            local.z <= innerMaxZ;

        /*
         * الحركة الطبيعية داخل المحل
         */
        if (insideWidth && insideDepth) {
            return true;
        }

        /*
         * السماح بالخروج فقط من منطقة الباب
         */
        const inDoorWidth =
            Math.abs(local.x) <= doorHalfWidth;

        const atFrontDoor =
            local.z > innerMaxZ &&
            local.z <= halfDepth + 1.4;

        if (inDoorWidth && atFrontDoor) {
            return true;
        }

        /*
         * لو خرج من الباب لمسافة كافية
         * نرجعه للمول
         */
        if (
            inDoorWidth &&
            local.z > halfDepth + 0.8
        ) {
            if (onExit) {
                onExit();
            }

            return true;
        }

        /*
         * ممنوع الخروج من الحوائط
         */
        return false;
    };
}

function isInsideStoreCollision(point, store) {
    const isAvatarOnGround = point[1] < 3.0;
    const isStoreOnGround = store.position[1] < 3.0;

    if (isAvatarOnGround !== isStoreOnGround) {
        return false;
    }

    const local = worldToStoreLocal(point, store);
    const avatarRadius = 0.65;

    const halfWidth = store.width / 2 + avatarRadius;
    const halfDepth = store.depth / 2 + avatarRadius;

    if (
        Math.abs(local.x) > halfWidth ||
        Math.abs(local.z) > halfDepth
    ) {
        return false;
    }

    const entranceWidth = Math.min(
        store.width * 0.32,
        2.4
    );

    const doorHalfWidth = entranceWidth / 2 + 0.45;
    const nearFront = local.z > store.depth / 2 - 1.1;
    const insideDoor = Math.abs(local.x) <= doorHalfWidth;

    if (nearFront && insideDoor) {
        return false;
    }

    return true;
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

function isInsideActiveStore(point, store) {
    if (!store) return true;

    const local = worldToStoreLocal(point, store);

    const avatarRadius = 0.55;

    const halfWidth = store.width / 2 - avatarRadius;
    const halfDepth = store.depth / 2 - avatarRadius;

    // حدود المحل من الداخل
    if (
        Math.abs(local.x) > halfWidth ||
        Math.abs(local.z) > halfDepth
    ) {
        return false;
    }

    return true;
}

/* =========================================================
   FOUNTAIN COLLISION (تغطية حوض النافورة بالكامل بالأرضي)
========================================================= */

function isInsideFountain(point) {
    const [x, y, z] = point;
    if (y < 3.0) {
        const distFromCenter = Math.hypot(x, z);
        if (distFromCenter < 10.5) {
            return true;
        }
    }
    return false;
}

/* =========================================================
   SECOND FLOOR GLASS / BOUNDARIES (منع التجاوز خارج الدور الثاني)
========================================================= */

function isOutsideSecondFloorBounds(point) {
    const [x, y, z] = point;

    if (y >= 3.0) {
        const avatarRadius = 0.8;

        const MIN_X = -55 + avatarRadius;
        const MAX_X = 55 - avatarRadius;
        const MIN_Z = -50 + avatarRadius;
        const MAX_Z = 50 - avatarRadius;

        if (x < MIN_X || x > MAX_X || z < MIN_Z || z > MAX_Z) {
            return true;
        }
    }
    return false;
}

/* =========================================================
   SECOND FLOOR ATRIUM RAILING (منع السقوط من فتحة المطل)
========================================================= */

function isInsideAtriumRailing(point) {
    const [x, y, z] = point;

    if (y >= 3.0) {
        const distance = Math.hypot(x, z);
        const ATRIUM_RAILING_RADIUS = 21.0;

        const nearAnyEscalator = ESCALATORS.some(
            (esc) =>
                Math.hypot(x - esc.secondPos[0], z - esc.secondPos[2]) < 4.0
        );

        if (nearAnyEscalator) {
            return false;
        }

        if (distance < ATRIUM_RAILING_RADIUS) {
            return true;
        }
    }
    return false;
}

/* =========================================================
   MALL OUTSIDE BOUNDS
========================================================= */

function isOutsideMall(point) {
    const [x, , z] = point;

    // السماح بمنطقة المدخل (منصة الدخول)
    const inEntranceZone = Math.abs(x) <= 8 && z >= -61 && z < -53;
    if (inEntranceZone) return false;

    return x < -58 || x > 58 || z < -53 || z > 53;
}


function getStoreEntrancePosition(store, inside = true) {
    const entranceOffset = store.depth / 2 + (inside ? -1.5 : 1.5);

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

        if (isOutsideMall(nextPosition)) {
            return false;
        }

        if (isInsideFountain(nextPosition)) {
            return false;
        }

        if (isOutsideSecondFloorBounds(nextPosition)) {
            return false;
        }

        if (isInsideAtriumRailing(nextPosition)) {
            return false;
        }

        for (const store of stores) {
            if (isInsideStoreCollision(nextPosition, store)) {
                return false;
            }
        }

        return true;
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
    targetPos,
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
    avatarStartPosition,
    onProductSelect,
    onLayoutLoaded,
    onProductsLoaded,
    otherPlayers,
}) { 
    return (
        <>
            <color attach="background" args={["#111722"]} />

            <MallLighting />
            <MallLighting />
            <MallFloor />
            <SecondFloorShell />
            <MallFacade />
            <Atrium />
            <AtriumRailing />

            <GroundFloor stores={groundStores} />
            <SecondFloor stores={secondStores} />

            {isInsideStore && activeStore && (
    <StoreInterior
        store={activeStore}
        onExit={onExitStore}
        onProductSelect={onProductSelect}
        onLayoutLoaded={onLayoutLoaded}
        onProductsLoaded={onProductsLoaded}
    />
)}

            <MainEntrance />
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

            <Avatar 
    position={avatarStartPosition}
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
            />

            <EscalatorController
                isTransitioning={isTransitioning}
                targetPos={targetPos}
                avatarMeshRef={avatarMeshRef}
                onComplete={onEscalatorComplete}
            />

            <IntroWalkController
                active={introActive}
                avatarMeshRef={avatarMeshRef}
                target={MALL_ENTRANCE_INSIDE}
                onComplete={onIntroComplete}
            />

            {/* Fountain */}
            <mesh position={[0, 0.25, 0]}>
                <cylinderGeometry args={[21, 21, 0.5, 64]} />
                <meshStandardMaterial color="#eeeeee" />
            </mesh>

            <mesh position={[0, 0.7, 0]}>
                <cylinderGeometry args={[5, 5, 0.8, 64]} />
                <meshStandardMaterial color="#bfc7d1" />
            </mesh>

            <mesh position={[0, 1.2, 0]}>
                <cylinderGeometry args={[3.5, 3.5, 0.5, 64]} />
                <meshStandardMaterial color="#8fd3ff" />
            </mesh>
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
        updateJoystick(e.touches[0]);
    };

    const handleTouchMove = (e) => {
        if (!active) return;
        updateJoystick(e.touches[0]);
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
                {isGroundFloor ? "الدور الأرضي" : "الدور الثاني"}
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
                            marginLeft: "4px",
                        }}
                    />
                    متاح
                </span>
                <span>
                    <span
                        style={{
                            display: "inline-block",
                            width: "8px",
                            height: "8px",
                            borderRadius: "2px",
                            background: "#ef4444",
                            marginLeft: "4px",
                        }}
                    />
                    محجوز
                </span>
            </div>
        </div>
    );
}

const playerButtonStyle = {
    width: "100%",
    padding: "12px",
    borderRadius: "9px",
    border: "1px solid rgba(124,60,255,0.35)",
    background: "rgba(30,38,58,0.9)",
    color: "#fff",
    fontSize: "13px",
    fontWeight: "bold",
    textAlign: "right",
    cursor: "pointer",
};

/* =========================================================
   MAIN MALL
========================================================= */

export default function Mall() {
    
    const { token, user, refreshUser } = useAuth();
    const vendorBlocked = vendorStatus(user) !== "active";

    // an admin may have decided since this vendor signed in
    useEffect(() => {
        if (vendorBlocked) refreshUser().catch(() => {});
    }, [vendorBlocked, refreshUser]);

    // التحقق هل المستخدم vendor ولديه محل مرتبط أم لا
const isVendor = user?.role === "vendor" || user?.is_vendor; 
const vendorStoreId = user?.store_id; // أو المعرف الخاص بمحله

    const [groundStores, setGroundStores] = useState([]);
    const [secondStores, setSecondStores] = useState([]);
    const [nearbyStore, setNearbyStore] = useState(null);
    const [nearEscalator, setNearEscalator] = useState(null);
    const [activeStore, setActiveStore] = useState(null);

    const [isTransitioning, setIsTransitioning] = useState(false);
    const [targetPos, setTargetPos] = useState(null);

    const [joystickInput, setJoystickInput] = useState({
        x: 0,
        z: 0,
    });

    const [isIntroWalking, setIsIntroWalking] = useState(true);
    // the browser dropped the 3D picture (WebGL context); a message shows until it is back
    const [is3DLost, setIs3DLost] = useState(false);
    const [avatarStartPosition] = useState(MALL_ENTRANCE_SPAWN);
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
const [productsError, setProductsError] = useState("");
const [selectedProduct, setSelectedProduct] = useState(null);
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
const [isMusicEnabled, setIsMusicEnabled] = useState(true);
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
        enabled: !!token && (user?.account_type || "customer") === "customer",
        avatarRef: avatarMeshRef,
        scene: isInsideStore && activeStore ? `store:${activeStore.storeId}` : "mall",
    });
    const controlsRef = useRef(null);
    const audioRef = useRef(null);

const hasUserInteractedRef = useRef(false);
const currentTrackIdRef = useRef(null);
const latestServerPositionRef = useRef(0);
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
        if (!isIntroWalking) return canMove;

        return (p) => Math.abs(p[0]) <= 8 && p[2] >= -85 && p[2] <= -45;
    }, [isIntroWalking, canMove]);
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


// ==========================================
// BACKGROUND MUSIC SYSTEM
// ==========================================

// ==========================================
// SYNCHRONIZED BACKGROUND MUSIC SYSTEM
// ==========================================

// 1) مزامنة الموسيقى مع السيرفر
useEffect(() => {
    let cancelled = false;
    let intervalId = null;
    let requestInProgress = false;

    const audio = audioRef.current;
    if (!audio) return;

    const storeId =
        isInsideStore && activeStore?.storeId
            ? Number(activeStore.storeId)
            : null;

    const playbackUrl = storeId
        ? `${API_BASE_URL}/api/audio/playback?scope=store&store_id=${encodeURIComponent(storeId)}`
        : `${API_BASE_URL}/api/audio/playback?scope=mall`;

    // نبدأ مزامنة جديدة عند الانتقال بين المول والمتجر
    currentTrackIdRef.current = null;

    const playAudio = async () => {
        if (!audio.src) return;

        try {
            await audio.play();
        } catch (error) {
            // المتصفح قد يمنع التشغيل التلقائي قبل تفاعل المستخدم
            // سنعيد المحاولة عند أول تفاعل من المستخدم
        }
    };

    const syncPlayback = async () => {
        if (cancelled || requestInProgress) return;
        // the song keeps playing locally between checks; no need to ask the server
        // while the tab is hidden
        if (document.hidden && currentTrackIdRef.current !== null) return;

        requestInProgress = true;

        const requestStartedAt = performance.now();

        try {
            const response = await fetch(playbackUrl, {
                method: "GET",
                headers: {
                    Accept: "application/json",
                },
                cache: "no-store",
            });

            if (!response.ok) {
                throw new Error(`Audio API error: ${response.status}`);
            }

            const result = await response.json();

            if (cancelled) return;

            if (!result.success) {
                throw new Error(
                    result.message || "Failed to fetch audio playback"
                );
            }

            const data = result.data;
            const track = data?.track;

            // لا توجد أغنية متاحة في الـ Playlist
            if (!track || !track.file_path) {
                audio.pause();
                audio.removeAttribute("src");
                audio.load();

                currentTrackIdRef.current = null;
                latestServerPositionRef.current = 0;

                return;
            }

            const trackId = Number(track.track_id);
            const serverPosition = Math.max(
                0,
                Number(data.position) || 0
            );

            const duration = Number(track.duration) || 0;

            const requestEndedAt = performance.now();
            const requestDuration =
                (requestEndedAt - requestStartedAt) / 1000;

            // نضيف نصف وقت الطلب لتعويض تأخير الشبكة
            let correctedPosition =
                serverPosition + requestDuration / 2;

            if (duration > 0) {
                correctedPosition = Math.min(
                    correctedPosition,
                    Math.max(0, duration - 0.1)
                );
            }

            latestServerPositionRef.current = correctedPosition;

            const isNewTrack =
                currentTrackIdRef.current !== trackId;

            // تغيير مصدر الصوت فقط عند تغيير الأغنية
            if (isNewTrack) {
                currentTrackIdRef.current = trackId;

                const cleanPath = String(track.file_path).replace(
                    /^\/+/,
                    ""
                );

                const audioUrl = `${SERVER_BASE_URL}/${cleanPath}`;

                audio.pause();

                audio.src = audioUrl;
                audio.load();

                const applyPositionAndPlay = async () => {
                    if (cancelled) return;

                    try {
                        const targetPosition =
                            latestServerPositionRef.current;

                        if (Number.isFinite(targetPosition)) {
                            audio.currentTime = targetPosition;
                        }
                    } catch (error) {
                        // نتجاهل أي خطأ مؤقت في ضبط موضع الصوت
                    }

                    await playAudio();
                };

                if (audio.readyState >= 1) {
                    await applyPositionAndPlay();
                } else {
                    audio.addEventListener(
                        "loadedmetadata",
                        applyPositionAndPlay,
                        { once: true }
                    );
                }

                return;
            }

            // نفس الأغنية: نراجع الفرق بين موضع السيرفر والمتصفح
            if (audio.readyState >= 1) {
                const currentPosition = audio.currentTime;
                const difference = Math.abs(
                    currentPosition - correctedPosition
                );

                // نصحح المزامنة فقط لو الفرق أكبر من 1.5 ثانية
                if (difference > 1.5) {
                    try {
                        audio.currentTime = correctedPosition;
                    } catch (error) {
                        // نتجاهل الخطأ ونحاول في المزامنة التالية
                    }
                }
            }

            // لو الصوت متوقف نحاول تشغيله مرة أخرى
            if (audio.paused) {
                await playAudio();
            }
        } catch (error) {
            if (!cancelled) {
                console.error("Audio synchronization error:", error);
            }
        } finally {
            requestInProgress = false;
        }
    };

    // أول مزامنة فور الدخول
    syncPlayback();

    // تحديث حالة التشغيل من السيرفر كل 15 ثانية (الأغنية شغالة محليًا بين المرات؛
    // كل 3 ثواني كان بيزحم الخط البطيء)
    intervalId = window.setInterval(syncPlayback, 15000);

    return () => {
        cancelled = true;

        if (intervalId) {
            window.clearInterval(intervalId);
        }

        audio.pause();
        audio.removeAttribute("src");
        audio.load();

        currentTrackIdRef.current = null;
    };
}, [isInsideStore, activeStore?.storeId]);


// 2) التحكم في كتم الصوت محليًا فقط
useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    audio.muted = !isMusicEnabled;
}, [isMusicEnabled]);


// 3) إعادة محاولة التشغيل بعد أول تفاعل من المستخدم
useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleUserInteraction = async () => {
        hasUserInteractedRef.current = true;

        if (!audio.src) return;

        try {
            // نستخدم آخر موضع وصلنا له من السيرفر
            if (audio.readyState >= 1) {
                const targetPosition =
                    latestServerPositionRef.current;

                if (Number.isFinite(targetPosition)) {
                    const difference = Math.abs(
                        audio.currentTime - targetPosition
                    );

                    if (difference > 1.5) {
                        audio.currentTime = targetPosition;
                    }
                }
            }

            await audio.play();
        } catch (error) {
            // قد يظل المتصفح مانعًا للتشغيل؛ ستتم إعادة المحاولة لاحقًا
        }
    };

    window.addEventListener("pointerdown", handleUserInteraction);
    window.addEventListener("keydown", handleUserInteraction);
    window.addEventListener("touchstart", handleUserInteraction);

    return () => {
        window.removeEventListener("pointerdown", handleUserInteraction);
        window.removeEventListener("keydown", handleUserInteraction);
        window.removeEventListener("touchstart", handleUserInteraction);
    };
}, []);

    /* Fetch Stores */
    useEffect(() => {        const fetchAllStores = async () => {
            try {
                const [res1, res2] = await Promise.all([
                    fetch(`${API_BASE_URL}/api/mall/floor?floor_id=1`),
                    fetch(`${API_BASE_URL}/api/mall/floor?floor_id=2`),
                ]);

                const result1 = await res1.json();
                const result2 = await res2.json();

                if (result1.success && result2.success) {
                    setGroundStores((result1.data?.stores || []).map(mapApiStore));
                    setSecondStores((result2.data?.stores || []).map(mapApiStore));
                }
            } catch (err) {
                console.error("API Error:", err);
            }
        };

        fetchAllStores();
    }, []);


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
                    result.message || "تعذر تحميل منتجات المتجر"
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
        const interval = setInterval(() => {
            if (avatarMeshRef.current) {
                const p = avatarMeshRef.current.position;
                setAvatarPos([p.x, p.y, p.z]);
            }
        }, 150);

        return () => clearInterval(interval);
    }, []);

    /* Avatar Movement & Interaction */
    const handleAvatarMove = (avatarPos, meshRef) => {
        avatarMeshRef.current = meshRef;

        if (isTransitioning || isIntroWalking) return;

        if (isInsideStore && activeStore) {
            const local = worldToStoreLocal(avatarPos, activeStore);
            if (local.z > activeStore.depth / 2 + 0.3) exitStore();   // walked out of the door
            return;
        }

        const [ax, ay, az] = avatarPos;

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
                matchedEscalator = { direction: "UP", target: esc.secondPos };
                break;
            }

            if (distSecondEsc <= PROXIMITY_THRESHOLD && ay >= 4.0) {
                matchedEscalator = { direction: "DOWN", target: esc.groundPos };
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
        const DETECTION_RANGE = 7.5;

        for (const store of storesRef.current) {
            const [sx, sy, sz] = store.position;
            const isStoreOnGround = sy < 3.0;

            if (isAvatarOnGround !== isStoreOnGround) {
                continue;
            }

            const distXZ = Math.hypot(sx - ax, sz - az);

            if (distXZ <= DETECTION_RANGE && distXZ < closestDistance) {
                closestStore = store;
                closestDistance = distXZ;
            }
        }

        setNearbyStore(closestStore);
    };
const checkStoreAccess = async (store) => {
    // a rental request belongs to the store it was sent for
    setRentalRequest(null);
    setRentalMessage("");

    if (!token) {
        setActiveStore({
            ...store,
            accessError: "يجب تسجيل الدخول أولاً",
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
                    result.message || "حدث خطأ أثناء التحقق من صلاحية الدخول",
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
            accessError: "تعذر الاتصال بالسيرفر",
        });
    }
};

const handleCreateRental = async () => {
    if (!token) {
        setRentalMessage("يجب تسجيل الدخول أولاً");
        setRentalMessageType("error");
        return;
    }

    if (!activeStore?.storeId) {
        setRentalMessage("لم يتم تحديد المحل");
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
            "تم إرسال طلب حجز المحل بنجاح، وهو الآن في انتظار موافقة الإدارة"
        );

        setRentalMessageType("success");

    } catch (error) {
        console.error("Create rental error:", error);

        setRentalMessage(
            error.response ? readApiError(error, "ar").message : error.message || "حدث خطأ أثناء إرسال طلب الحجز"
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
                result.message || "تعذر تحميل تقييمات المتجر"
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

    const entrancePosition = getStoreEntrancePosition(store, true);

    if (avatarMeshRef.current) {
        avatarMeshRef.current.position.set(
            entrancePosition[0],
            entrancePosition[1],
            entrancePosition[2]
        );
    }

    setAvatarPos(entrancePosition);

    setActiveStore(store);
    setIsInsideStore(true);

    setNearbyStore(null);
    setNearEscalator(null);
};

const exitStore = () => {
    if (!activeStore) return;

    // a tried-on product is worn for this store visit only
    setAvatarCustomization((p) => withoutTryOn(p));

    const exitPosition = getStoreEntrancePosition(
        activeStore,
        false
    );

    if (avatarMeshRef.current) {
        avatarMeshRef.current.position.set(
            exitPosition[0],
            exitPosition[1],
            exitPosition[2]
        );
    }

    setAvatarPos(exitPosition);

    setIsInsideStore(false);
    setActiveStore(null);
    setNearbyStore(null);
    setNearEscalator(null);
};

    const triggerAction = () => {
        if (isTransitioning) return;

        // inside a store E leaves it (same as the "خروج من المحل" button)
        if (isInsideStore && activeStore) {
            exitStore();
            return;
        }

        if (nearEscalator) {
            setIsTransitioning(true);
            setTargetPos(nearEscalator.target);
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
    }, [nearEscalator, nearbyStore, isTransitioning, isInsideStore, activeStore]);

    useEffect(() => {
    if (!activeStore?.storeId || isInsideStore) return;

    loadStoreReviews(activeStore.storeId);
}, [activeStore?.storeId, isInsideStore]);

    const handleAddToCart = async () => {
    if (!token) {
        setCartMessage("يجب تسجيل الدخول أولاً لإضافة المنتج للسلة");
        setCartMessageType("error");
        return;
    }

    if (!selectedProduct) return;

    const quantity = Number(cartQuantity);

    if (!Number.isInteger(quantity) || quantity < 1) {
        setCartMessage("من فضلك أدخل كمية صحيحة");
        setCartMessageType("error");
        return;
    }

    // المنتج الذي لديه Variants يجب اختيار أحدها
    if (
        selectedProductVariants.length > 0 &&
        !selectedVariant
    ) {
        setCartMessage("من فضلك اختر مواصفات المنتج أولاً");
        setCartMessageType("error");
        return;
    }

    const availableStock = selectedVariant
        ? Number(selectedVariant.stock_quantity)
        : Number(selectedProduct.stock_quantity);

    if (quantity > availableStock) {
        setCartMessage(`الكمية المطلوبة أكبر من المخزون المتاح (${availableStock})`);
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
            throw new Error(result.message || "فشل إضافة المنتج للسلة");
        }

        setCartMessage(result.message || "تمت إضافة المنتج للسلة بنجاح");
        setCartMessageType("success");
        setCartQuantity(1);

    } catch (error) {
        console.error("Add to cart error:", error);
        setCartMessage(error.message || "حدث خطأ أثناء إضافة المنتج");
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
            direction: "rtl",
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
                {toastNotification.title || "إشعار جديد"}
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
            {toastNotification.message || "لديك إشعار جديد"}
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
            {isMobile && !isIntroWalking && !selectedProduct && !showPlayerPanel && <VirtualJoystick onMove={setJoystickInput} />}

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
                ? (narrow ? "min(280px, calc(100vw - 20px))" : "280px")
                : "auto",
            direction: "rtl",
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
            {showPlayerPanel ? "✕ إغلاق لوحة اللاعب" : "👤"}
        </button>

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
                    maxHeight: narrow ? "calc(100dvh - 92px)" : undefined,
                    overflowY: narrow ? "auto" : undefined,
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
                            {user?.username || user?.name || user?.email || "Player"}
                        </strong>

                        <small style={{ color: "#c084fc" }}>
                            {user?.account_type || user?.role || "Customer"}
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
                        🧑 تخصيص شكل الأفاتار
                    </button>

                    <button
                        onClick={() => { window.location.href = "/avatar"; }}
                        style={playerButtonStyle}
                    >
                        🪞 شاشة الأفاتار
                    </button>


                    <button
    type="button"
    onClick={() => setIsMusicEnabled((prev) => !prev)}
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
        ? "🔊 إيقاف الموسيقى"
        : "🔇 تشغيل الموسيقى"}
</button>

                    {VOICE_CHAT_ON && <VoiceChat positionRef={positionRef} />}

                    <button
    type="button"
    onClick={() => {
        setShowCart(true);
        setShowPlayerPanel(false);
    }}
    style={playerButtonStyle}
>
    🛒 السلة
</button>
                    <button
    type="button"
    onClick={() => {
        setShowMyOrders(true);
        setShowPlayerPanel(false);
    }}
    style={playerButtonStyle}
>
    📦 طلباتي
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
                    🏬 XCity Mall ONLINE
                    <div style={{ marginTop: "5px", color: "#aaa" }}>
                        {avatarPos[1] < 3 ? "الدور الأرضي" : "الدور الثاني"}
                    </div>
                </div>
            </div>
    </div>


            {showTryOn && selectedProduct && avatarCustomization && (
                <TryOnPanel
                    product={selectedProduct}
                    profile={avatarCustomization}
                    user={user}
                    onClose={() => setShowTryOn(false)}
                    onSaved={setAvatarCustomization}
                />
            )}

            {showCustomizer && (
                <AvatarCustomizer
                    initialProfile={avatarCustomization}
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
                    اضغط{" "}
                    <span style={{ color: "#10b981", fontSize: narrow ? "19px" : "22px" }}>
                        [ E ]
                    </span>{" "}
                    {nearEscalator.direction === "UP"
                        ? "للصعود للدور الثاني ⬆️"
                        : "للنزول للدور الأرضي ⬇️"}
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
                    اضغط{" "}
                    <span style={{ color: "#7c3cff", fontSize: narrow ? "19px" : "22px" }}>
                        [ E ]
                    </span>{" "}
                    للدخول إلى {nearbyStore.storeName || nearbyStore.id}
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
                                alt="Store Logo"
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
                                "متجر متعدّد الأغراض"}
                        </p>
{/* Store Rating */}
<div
    style={{
        margin: "14px 0",
        padding: "13px",
        borderRadius: "12px",
        background: "rgba(124,60,255,0.12)",
        border: "1px solid rgba(124,60,255,0.3)",
        direction: "rtl",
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
            ? "جاري تحميل التقييمات..."
            : `${storeReviewsSummary.reviews_count} تقييم من العملاء`}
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
        ⭐ مشاهدة آراء العملاء
    </button>
</div>
                        <div
                            style={{
                                background: "#252932",
                                padding: "12px",
                                borderRadius: "10px",
                                margin: "15px 0",
                                textAlign: "right",
                            }}
                        >
                            
                            {activeStore.canOpenRental && (
                                <>
                            <p style={{ margin: "4px 0", color: "#ccc" }}>
                                رمز المحل: <b>{activeStore.storeCode}</b>
                            </p>
                            <p style={{ margin: "4px 0", color: "#ccc" }}>
    الإيجار الشهري:{" "}
    <b style={{ color: "#4ade80" }}>
        {activeStore.monthlyRent?.toLocaleString("ar-EG", {
            minimumFractionDigits: 0,
            maximumFractionDigits: 2,
        })}{" "}
        ج.م
    </b>
</p></>)}
                            <p style={{ margin: "4px 0", color: "#ccc" }}>
                                الحالة:{" "}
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
                                        ? "متاح للحجز"
                                        : "محجوز"}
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
        ✓ يمكنك الدخول إلى هذا المحل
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
        دخول المحل
    </button>
)}

    {activeStore.canOpenRental && vendorBlocked && (
    <p style={{ color: "#fbbf24", fontSize: "13px", lineHeight: 1.7 }}>
        {vendorStatus(user) === "rejected"
            ? "لم تتم الموافقة على حساب البائع، لذلك لا يمكنك حجز محل."
            : "حسابك في انتظار موافقة الإدارة. يمكنك حجز محل بعد الموافقة."}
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
        {rentalLoading ? "جاري إرسال الطلب..." : "حجز المحل"}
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
        إغلاق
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
                ← خروج من المحل (E)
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
                    direction: "rtl",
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
                        textAlign: "right",
                    }}
                >
                    🛍️ منتجات المحل ({storeProducts.length}) {showStoreProducts ? "▾" : "▸"}
                </button>

                {showStoreProducts && (
                    <div style={{ padding: "0 10px 10px" }}>
                        {storeProducts.length === 0 && (
                            <div style={{ padding: "8px", opacity: 0.7 }}>جاري التحميل...</div>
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
                                        textAlign: "right",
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
                                        {product.product_name_ar || product.product_name_en || product.product_name || `#${product.product_id}`}
                                    </span>
                                    {tryOn && (
                                        <span style={{ fontSize: "11px", padding: "3px 7px", borderRadius: "999px", background: "#7c3cff" }}>
                                            👕 تجربة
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
                        float: "left",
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
                    تفاصيل المنتج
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
                        selectedProduct.product_name_ar ||
                        selectedProduct.product_name_en ||
                        "Product"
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
                    لا توجد صورة للمنتج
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
                                alt={`صورة ${index + 1}`}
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
                >
                    الصورة {selectedImageIndex + 1} من {galleryImages.length}
                </small>
            )}
        </div>
    );
})()}

                {selectedProductVariants.length > 0 && (
    <div
        style={{
            marginTop: "22px",
            direction: "rtl",
        }}
    >
        <h3
            style={{
                color: "#c4b5fd",
                fontSize: "17px",
                marginBottom: "14px",
            }}
        >
            اختار المواصفات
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
                            textAlign: "right",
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
                                        {attribute.attribute_name_ar}
                                    </small>

                                    <strong
                                        style={{
                                            fontSize: "12px",
                                            overflowWrap: "anywhere",
                                        }}
                                    >
                                        {attribute.value_name_ar ||
                                            attribute.value_name_en}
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
                {price.finalPrice.toLocaleString("ar-EG", {
                    maximumFractionDigits: 2,
                })}{" "}
                ج.م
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
                        {price.originalPrice.toLocaleString("ar-EG")} ج.م
                    </span>

                    <span
                        style={{
                            color: "#fbbf24",
                            fontSize: "11px",
                            fontWeight: "bold",
                        }}
                    >
                        توفير{" "}
                        {price.discountAmount.toLocaleString("ar-EG", {
                            maximumFractionDigits: 2,
                        })}{" "}
                        ج.م
                    </span>
                </>
            )}
        </div>
    );
})()}

                            <small style={{ color: "#cbd5e1" }}>
                                المتاح: {Number(variant.stock_quantity)}
                            </small>
                        </div>

                        {isSelected && (
                            <div
                                style={{
                                    color: "#c4b5fd",
                                    fontSize: "12px",
                                    marginTop: "9px",
                                }}
                            >
                                ✓ تم اختيار هذه المواصفات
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
            direction: "rtl",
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
            بيانات المنتج
        </h3>

        <div
            style={{
                display: "flex",
                justifyContent: "space-between",
                gap: "10px",
                marginBottom: "10px",
            }}
        >
            <span style={{ color: "#cbd5e1" }}>السعر</span>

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
                {price.finalPrice.toLocaleString("ar-EG", {
                    maximumFractionDigits: 2,
                })}{" "}
                ج.م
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
                        {price.originalPrice.toLocaleString("ar-EG")} ج.م
                    </span>

                    <span
                        style={{
                            color: "#fbbf24",
                            fontSize: "12px",
                            fontWeight: "bold",
                        }}
                    >
                        توفير{" "}
                        {price.discountAmount.toLocaleString("ar-EG")} ج.م
                    </span>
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
            <span style={{ color: "#cbd5e1" }}>المخزون</span>

            <strong>
                {selectedProduct.stock_quantity ?? "غير محدد"}
            </strong>
        </div>
    </div>
)}

{/* Add to Cart */}
<div
    style={{
        marginTop: "22px",
        direction: "rtl",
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
        الكمية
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
            👕 جرّبه على شخصيتك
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
        {cartLoading ? "جاري الإضافة..." : "🛒 أضف إلى السلة"}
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
            الخروج من المتجر
        </button>
        )}
    </>
)}
            {is3DLost && (
                <div role="alert" dir="auto" style={{ position: "absolute", inset: 0, zIndex: 250, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "14px", padding: "20px", textAlign: "center", background: "#0b0f1a", color: "#fff", fontFamily: "Arial, sans-serif" }}>
                    <p style={{ margin: 0 }}>توقف عرض المول ثلاثي الأبعاد. أعد تحميل الصفحة.</p>
                    <p style={{ margin: 0 }}>The 3D view stopped. Please reload the page.</p>
                    <button type="button" onClick={() => window.location.reload()} style={{ padding: "12px 24px", borderRadius: "10px", border: 0, background: "#7c3cff", color: "#fff", fontWeight: "bold", cursor: "pointer" }}>إعادة التحميل / Reload</button>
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
                <MallScene
                    groundStores={groundStores}
                    secondStores={secondStores}
                    onAvatarMove={handleAvatarMove}
                    isTransitioning={isTransitioning}
                    targetPos={targetPos}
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
                    avatarStartPosition={avatarStartPosition} 
                    otherPlayers={otherPlayers}
                    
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
}}        />
                </Suspense>

                <OrbitControls
                    ref={controlsRef}
                    enableDamping={true}
                    dampingFactor={0.08}
                    rotateSpeed={0.7}
                    zoomSpeed={1.0}
                    minPolarAngle={0.1}
                    maxPolarAngle={Math.PI / 2.05}
                    minDistance={2}
                    maxDistance={isInsideStore ? 6 : 12}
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
                direction: "rtl",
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
                    آراء العملاء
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

                <small style={{ color: "#cbd5e1" }}>
                    {storeReviewsSummary.reviews_count} تقييم
                </small>
            </div>

            {reviewsLoading ? (
                <p style={{ textAlign: "center", color: "#c4b5fd" }}>
                    جاري تحميل التقييمات...
                </p>
            ) : reviewsError ? (
                <div style={{ textAlign: "center", color: "#f87171" }}>
                    <p>{reviewsError}</p>
                    <button
                        onClick={() => loadStoreReviews(activeStore.storeId)}
                        style={playerButtonStyle}
                    >
                        إعادة المحاولة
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
                    لا توجد تقييمات لهذا المتجر حتى الآن.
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
                                        "عميل موثّق"}
                                </strong>

                                <span style={{ color: "#999", fontSize: "11px" }}>
                                    {review.created_at
                                        ? new Date(
                                            review.created_at
                                        ).toLocaleDateString("ar-EG")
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
                                    "لم يكتب العميل تعليقًا."}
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