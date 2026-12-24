import { useRef, useEffect, Suspense, Component } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF, useAnimations } from "@react-three/drei";
import * as THREE from "three";

import avatarModelPath from "../../assets/maleVirsion.glb?url";
import XCityAvatarModel from "../../avatar/XCityAvatarModel";
import useAvatarAssets from "../../avatar/useAvatarAssets";
import { WALK_SPEED } from "./mallPlan";

/*
|--------------------------------------------------------------------------
| ملحوظة: الملف فيه أنيميشن واحد بس (Human.rigAction) — دورة مشي كاملة.
| مفيش حركة "وقوف" منفصلة، فمنطق التشغيل هو: شغّلي الحركة وهي بتتحرك،
| ووقّفيها (pause) في مكانها لما تقف.
|
| كمان الملف فيه 4 Shape Keys (ملامح شكل MakeHuman). بتتحكمي فيهم عن
| طريق الـ prop "shapeKeyValues" (array من 4 أرقام بين 0 و1).
|--------------------------------------------------------------------------
*/

class ModelErrorBoundary extends Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false };
    }

    static getDerivedStateFromError() {
        return { hasError: true };
    }

    componentDidCatch(error) {
        console.warn(
            "تعذّر تحميل موديل الأفاتار (GLB):",
            error?.message || error
        );
    }

    render() {
        if (this.state.hasError) {
            return (
                <mesh position={[0, 1, 0]}>
                    <capsuleGeometry args={[0.4, 1.2, 8, 16]} />
                    <meshStandardMaterial color="#7c3cff" />
                </mesh>
            );
        }
        return this.props.children;
    }
}

function LoadedAvatarModel({ isMovingRef, shapeKeyValues }) {
    const group = useRef();
    const morphMeshRef = useRef(null);
    const { scene, animations } = useGLTF(avatarModelPath);
    const { actions, names } = useAnimations(animations, group);
    const wasMovingRef = useRef(false);

    // إصلاح الخامات ولقاء الميش اللي عليه Shape Keys
    useEffect(() => {
        scene.traverse((child) => {
            if (child.isMesh && child.material) {
                child.material.transparent = false;
                child.material.opacity = 1;
                child.material.depthWrite = true;
                child.material.needsUpdate = true;
            }

            if (child.isMesh && child.morphTargetInfluences) {
                morphMeshRef.current = child;
            }
        });
    }, [scene]);

    // تطبيق قيم السلايدرز على الـ Shape Keys
    useEffect(() => {
        const mesh = morphMeshRef.current;
        if (!mesh || !mesh.morphTargetInfluences || !shapeKeyValues) return;

        shapeKeyValues.forEach((value, i) => {
            if (mesh.morphTargetInfluences[i] !== undefined) {
                mesh.morphTargetInfluences[i] = value;
            }
        });
    }, [shapeKeyValues]);

    const walkAction = actions[names[0]];

    useEffect(() => {
        if (!walkAction) return;

        walkAction.setLoop(THREE.LoopRepeat, Infinity);
        walkAction.clampWhenFinished = false;
        walkAction.play();
        walkAction.paused = true;

        return () => {
            walkAction?.stop();
        };
    }, [walkAction]);

    useFrame(() => {
        if (!walkAction) return;

        const isMoving = isMovingRef.current;

        if (isMoving !== wasMovingRef.current) {
            walkAction.paused = !isMoving;
            wasMovingRef.current = isMoving;
        }
    });

    return (
        <primitive
            ref={group}
            object={scene}
            position={[0, 0.2, 0]}
            renderOrder={1}
        />
    );
}

/*
 * The shared XCity body (same files and shape keys as the mobile app) when
 * the backend publishes it (GET /api/avatar/assets); the older web model
 * otherwise, so the mall still works before the assets are published.
 */
function AvatarModel({ profile, isMovingRef, shapeKeyValues }) {
    const { status, assets, measure } = useAvatarAssets(profile?.bodyType);

    if (status === "loading") return null;

    if (status === "ready" && profile) {
        return (
            <XCityAvatarModel
                profile={profile}
                assets={assets}
                measure={measure}
                isMovingRef={isMovingRef}
            />
        );
    }

    return (
        <LoadedAvatarModel
            isMovingRef={isMovingRef}
            shapeKeyValues={shapeKeyValues}
        />
    );
}

export default function Avatar({
    position = [0, 0, 22],
    isTransitioning = false,
    onPositionUpdate,
    canMove,
    joystickInput,
    shapeKeyValues,
    profile,
}) {
    const avatarRef = useRef();
    const keys = useRef({});
    const isMovingRef = useRef(false);
    const velocityRef = useRef(new THREE.Vector3());

    useEffect(() => {
        const handleKeyDown = (e) => {
            keys.current[e.key.toLowerCase()] = true;
            keys.current[e.code] = true;
        };

        const handleKeyUp = (e) => {
            keys.current[e.key.toLowerCase()] = false;
            keys.current[e.code] = false;
        };

        window.addEventListener("keydown", handleKeyDown);
        window.addEventListener("keyup", handleKeyUp);
        // a key released in another window is never reported: stop walking
        const releaseAll = () => {
            keys.current = {};
        };
        window.addEventListener("blur", releaseAll);

        return () => {
            window.removeEventListener("blur", releaseAll);
            window.removeEventListener("keydown", handleKeyDown);
            window.removeEventListener("keyup", handleKeyUp);
        };
    }, []);

    useFrame((state, frameDelta) => {
        if (!avatarRef.current) return;

        // after a stall, no step long enough to jump over a wall
        const delta = Math.min(frameDelta, 0.25);

        const pos = avatarRef.current.position;

        if (onPositionUpdate) {
            onPositionUpdate([pos.x, pos.y, pos.z], avatarRef.current);
        }

        if (isTransitioning) {
            // the escalator moves the avatar (EscalatorController) and says when it walks
            velocityRef.current.set(0, 0, 0);
            isMovingRef.current = avatarRef.current.userData.speed > 0.1;
            return;
        }

        // movement is relative to the camera: W / up always walks away from the camera,
        // A / D strafe left and right on screen. Speed eases in and out.
        const k = keys.current;
        const isUp = k["w"] || k["arrowup"] || k["KeyW"];
        const isDown = k["s"] || k["arrowdown"] || k["KeyS"];
        const isLeft = k["a"] || k["arrowleft"] || k["KeyA"];
        const isRight = k["d"] || k["arrowright"] || k["KeyD"];

        let inF = (isUp ? 1 : 0) - (isDown ? 1 : 0);   // forward / back on screen
        let inR = (isRight ? 1 : 0) - (isLeft ? 1 : 0); // right / left on screen

        if (joystickInput && (joystickInput.x !== 0 || joystickInput.z !== 0)) {
            inR = joystickInput.x;
            inF = -joystickInput.z;
        }

        const cam = state.camera;
        const fwd = new THREE.Vector3();
        cam.getWorldDirection(fwd);
        fwd.y = 0;
        if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
        fwd.normalize();
        const right = new THREE.Vector3(-fwd.z, 0, fwd.x);

        const wish = new THREE.Vector3()
            .addScaledVector(fwd, inF)
            .addScaledVector(right, inR);
        if (wish.lengthSq() > 1) wish.normalize();

        const target = wish.multiplyScalar(WALK_SPEED);
        const vel = velocityRef.current;
        const blend = 1 - Math.exp(-(target.lengthSq() > 0 ? 12 : 16) * delta);
        vel.lerp(target, blend);
        if (vel.lengthSq() < 0.0004) vel.set(0, 0, 0);

        const isMoving = vel.lengthSq() > 0.05;
        isMovingRef.current = isMoving;
        // read by the camera and by the walk animation
        avatarRef.current.userData.speed = isMoving ? vel.length() : 0;

        if (!isMoving) return;

        // turn smoothly toward the walking direction
        const wantAngle = Math.atan2(vel.x, vel.z);
        let dA = wantAngle - avatarRef.current.rotation.y;
        dA = Math.atan2(Math.sin(dA), Math.cos(dA));
        avatarRef.current.rotation.y += dA * (1 - Math.exp(-14 * delta));

        const moveX = vel.x * delta;
        const moveZ = vel.z * delta;

        // try the full step, then slide along a wall (one axis at a time)
        const tries = [
            [pos.x + moveX, pos.y, pos.z + moveZ],
            [pos.x + moveX, pos.y, pos.z],
            [pos.x, pos.y, pos.z + moveZ],
        ];

        const next = canMove ? tries.find((t) => canMove(t)) : tries[0];

        if (!next) {
            vel.multiplyScalar(0.5);
            return;
        }

        if (next !== tries[0]) {
            if (next[0] === pos.x) vel.x = 0;
            if (next[2] === pos.z) vel.z = 0;
        }

        pos.x = next[0];
        pos.y = next[1];
        pos.z = next[2];
    });

    return (
        <group ref={avatarRef} position={position}>
            <ModelErrorBoundary>
                <Suspense fallback={null}>
                    <AvatarModel
                        profile={profile}
                        isMovingRef={isMovingRef}
                        shapeKeyValues={shapeKeyValues}
                    />
                </Suspense>
            </ModelErrorBoundary>

            <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.1, 0.4, 32]} />
                <meshBasicMaterial color="#000000" transparent opacity={0.3} />
            </mesh>
        </group>
    );
}