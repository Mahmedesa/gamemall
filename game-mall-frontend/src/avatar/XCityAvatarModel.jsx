import { Component, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { useAnimations, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";

import { applyWeights, isFemale, solveBody } from "./bodyShape";
import { standClip } from "./standPose";
import { layerClothes, splitSkin, toMetres } from "./wornLayers";
import { coveredRegions, kindOf, productIdOf, wornItems } from "./wardrobe";
import { assetPathFor, getProduct } from "./avatarApi";
import { assetUrl } from "./config";
import { WALK_SPEED } from "../Componant/Mall/mallPlan";

// how fast the feet of the Walk animation push the ground back (m/s at normal playback):
// played at WALK_SPEED / this, the feet do not slide
const WALK_CLIP_SPEED = 1.44;
const MAX_WALK_RATE = 2.4;

/*
 * The shared XCity avatar (same body files, shape keys, outfit rules as the
 * app). Garments and hair are skinned to the same skeleton (Mixamo bone
 * names), so each one is re-bound to this body's bones and follows its
 * shape keys and animation.
 */

class Quiet extends Component {
    constructor(props) {
        super(props);
        this.state = { failed: false };
    }

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error) {
        console.warn("XCity avatar part failed to load:", this.props.label, error?.message || error);
        this.props.onFail?.();
    }

    render() {
        return this.state.failed ? this.props.fallback ?? null : this.props.children;
    }
}

function tintFromHex(hex, strength = 0.85) {
    const c = new THREE.Color(hex);
    return new THREE.Color(1, 1, 1).lerp(c, strength);
}

/** Clones a material per mesh so tints never leak to other avatars. */
function ownMaterial(mesh) {
    if (!mesh.userData.xcOwnMaterial) {
        mesh.material = Array.isArray(mesh.material)
            ? mesh.material.map((m) => m.clone())
            : mesh.material.clone();
        mesh.userData.xcOwnMaterial = true;
    }
    return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

// The clear front of the eye was drawn as a solid pale surface over the iris, and the brows
// were cut so hard that little was left of them.
const SEE_THROUGH = { XC_Eyes: 0.5, XC_Brows: 0.3, XC_Lashes: 0.2 };

function clearFace(mesh) {
    for (const m of ownMaterial(mesh)) {
        const cut = SEE_THROUGH[m.name];
        if (cut) m.alphaTest = cut;
    }
}

/** Hides body skin parts under clothes and tints the rest. */
function dressSkin(skinMeshes, covered, skin) {
    for (const mesh of skinMeshes) {
        const region = mesh.userData.xcRegion;
        if (!region) continue;
        // the skin round the armpits shows only where the arm is bare to the shoulder
        mesh.visible = region === "Armholes" ? !covered.has("Torso") || covered.has("Sleeveless") : !covered.has(region);
        for (const m of ownMaterial(mesh)) {
            if (!m.userData.xcBaseColor) m.userData.xcBaseColor = m.color.clone();
            m.color.copy(skin ? tintFromHex(skin, 0.6) : m.userData.xcBaseColor);
        }
    }
}

/** One garment / hair GLB, bound to the body skeleton. */
function WornPart({ id, url, bones, inverses, anchor, weights, hex, isHair, hairColor, onReady, onMeshes }) {
    const gltf = useGLTF(url);

    const meshes = useMemo(() => {
        const copy = cloneSkinned(gltf.scene);
        const found = [];
        copy.traverse((o) => {
            if (o.isSkinnedMesh) found.push(o);
        });
        for (const mesh of found) {
            const newBones = mesh.skeleton.bones.map((b) => bones.get(b.name) || b);
            mesh.skeleton = new THREE.Skeleton(newBones, mesh.skeleton.boneInverses);
            toMetres(mesh, inverses);
            mesh.frustumCulled = false;
            mesh.castShadow = true;
            ownMaterial(mesh);
        }
        return found;
    }, [gltf, bones, inverses]);

    // before the avatar shows: how it lies under and over the other clothes
    useLayoutEffect(() => {
        onMeshes(id, meshes);
        onReady(url);
        return () => onMeshes(id, null);
    }, [onMeshes, onReady, id, url, meshes]);

    useEffect(() => {
        if (!anchor) return undefined;
        for (const mesh of meshes) anchor.add(mesh);
        return () => {
            for (const mesh of meshes) anchor.remove(mesh);
        };
    }, [meshes, anchor]);

    useEffect(() => {
        for (const mesh of meshes) applyWeights(mesh, weights);
    }, [meshes, weights]);

    useEffect(() => {
        const color = isHair ? hairColor : hex;
        for (const mesh of meshes) {
            for (const m of ownMaterial(mesh)) {
                if (!m.userData.xcBaseColor) m.userData.xcBaseColor = m.color.clone();
                m.color.copy(color ? tintFromHex(color, isHair ? 0.85 : 1) : m.userData.xcBaseColor);
            }
        }
    }, [meshes, hex, isHair, hairColor]);

    return null;
}

/** Resolves "p_<type>_<g>_id<N>" garments to the backend file of product N. */
function useProductGarmentUrls(items, male) {
    const [urls, setUrls] = useState({});
    const ids = items.map((w) => w.id).filter((id) => productIdOf(id) && !(id in urls));
    const key = ids.join(",");

    useEffect(() => {
        if (!key) return;
        let alive = true;
        Promise.all(
            key.split(",").map(async (id) => {
                try {
                    const p = await getProduct(productIdOf(id));
                    const path = p?.tryon_status === "ready" ? (male ? p.tryon_glb_m : p.tryon_glb_f) : null;
                    return [id, path ? assetUrl(path) : null];
                } catch {
                    return [id, null];
                }
            })
        ).then((pairs) => {
            if (alive) setUrls((old) => ({ ...old, ...Object.fromEntries(pairs) }));
        });
        return () => {
            alive = false;
        };
    }, [key, male]);

    return urls;
}

/**
 * props:
 *   profile        avatar profile document
 *   assets         GET /api/avatar/assets result
 *   measure        the body's *_measure.json
 *   isMovingRef    ref(bool): walk while true (optional)
 *   speedRef       ref(m/s): how fast, so the steps match the way made (optional)
 *   onDressed      called once, when the clothes have arrived and the avatar shows (optional)
 *   extraUrls      {garmentId: url} for garments not in the published assets (try-on)
 */
export default function XCityAvatarModel({ profile, assets, measure, isMovingRef, speedRef, extraUrls, onDressed }) {
    const female = isFemale(profile);
    const bodyUrl = assetUrl(assets.bodies[female ? "f" : "m"]);
    const items = useMemo(() => wornItems(profile), [profile]);

    // the clothes download beside the body, not after it
    for (const w of items) {
        const path = assetPathFor(assets, w.id);
        if (path) useGLTF.preload(assetUrl(path));
    }

    const gltf = useGLTF(bodyUrl);
    const group = useRef();

    const scene = useMemo(() => {
        const s = cloneSkinned(gltf.scene);
        s.traverse((o) => {
            if (o.isMesh) {
                o.frustumCulled = false;
                o.castShadow = true;
                clearFace(o);
            }
        });
        return s;
    }, [gltf]);

    const { bones, inverses, anchor, skinMeshes } = useMemo(() => {
        const map = new Map();
        let anchorNode = null;
        const skins = [];
        scene.traverse((o) => {
            if (o.isBone) map.set(o.name, o);
            if (o.isSkinnedMesh) {
                anchorNode ??= o.parent;
                skins.push(o);
            }
        });
        for (const mesh of [...skins]) {
            for (const part of splitSkin(mesh)) {
                part.frustumCulled = false;
                part.castShadow = true;
                ownMaterial(part);
                mesh.parent.add(part);
                skins.push(part);
            }
        }
        const rest = new Map();
        const skeleton = skins[0]?.skeleton;
        skeleton?.bones.forEach((b, i) => rest.set(b.name, skeleton.boneInverses[i]));
        return { bones: map, inverses: rest, anchor: anchorNode, skinMeshes: skins };
    }, [scene]);

    const { weights, scale } = useMemo(() => solveBody(profile, measure), [profile, measure]);

    useEffect(() => {
        applyWeights(scene, weights);
    }, [scene, weights]);

    const productUrls = useProductGarmentUrls(items, !female);

    // hide skin under clothes, tint skin
    useEffect(() => {
        dressSkin(skinMeshes, coveredRegions(items), profile?.skinColor);
    }, [skinMeshes, items, profile?.skinColor]);

    // Stand / Walk
    const clips = useMemo(() => [...gltf.animations, standClip(gltf.scene)], [gltf]);
    const { actions } = useAnimations(clips, group);
    const current = useRef(null);

    useEffect(() => {
        const idle = actions.Stand;
        idle?.reset().play();
        current.current = idle;
        return () => {
            Object.values(actions).forEach((a) => a?.stop());
        };
    }, [actions]);

    useFrame(() => {
        if (!isMovingRef) return;
        const want = isMovingRef.current ? actions.Walk : actions.Stand;
        if (want && want !== current.current) {
            want.reset().setEffectiveTimeScale(1).fadeIn(0.2).play();
            current.current?.fadeOut(0.2);
            current.current = want;
        }
        if (want && want === actions.Walk) {
            want.timeScale = Math.min(Math.max(speedRef?.current || WALK_SPEED, 0.6) / WALK_CLIP_SPEED, MAX_WALK_RATE);
        }
    });

    const parts = items
        .map((w) => {
            const path = assetPathFor(assets, w.id);
            const url = extraUrls?.[w.id] || productUrls[w.id] || (path ? assetUrl(path) : null);
            return url ? { ...w, url } : null;
        })
        .filter(Boolean);

    // The skin under the clothes is hidden, so before they arrive only a head and hands would
    // float there: the avatar appears once it is dressed, also after a change of clothes.
    // A part that fails counts as arrived.
    const [arrived, setArrived] = useState([]);
    const [dressed, setDressed] = useState(false);
    const worn = useRef(new Map());
    const wornMeshes = useCallback((id, meshes) => {
        if (meshes) worn.current.set(id, { kind: kindOf(id), meshes });
        else worn.current.delete(id);
        layerClothes([...worn.current.values()], skinMeshes);
    }, [skinMeshes]);
    const partReady = useCallback((url) => setArrived((old) => (old.includes(url) ? old : [...old, url])), []);
    const asking = items.some((w) => productIdOf(w.id) && !extraUrls?.[w.id] && !(w.id in productUrls));
    const complete = !asking && parts.every((w) => arrived.includes(w.url));
    if (!dressed && complete) setDressed(true);

    useEffect(() => {
        if (dressed) onDressed?.();
    }, [dressed, onDressed]);

    return (
        <group ref={group} scale={scale} visible={complete}>
            <primitive object={scene} />
            {anchor &&
                parts.map((w) => (
                    <Quiet key={`${w.id}|${w.url}`} label={w.id} onFail={() => partReady(w.url)}>
                        <Suspense fallback={null}>
                            <WornPart
                                id={w.id}
                                url={w.url}
                                bones={bones}
                                inverses={inverses}
                                anchor={anchor}
                                weights={weights}
                                hex={w.hex}
                                isHair={kindOf(w.id) === "hair"}
                                hairColor={profile?.hairColor}
                                onReady={partReady}
                                onMeshes={wornMeshes}
                            />
                        </Suspense>
                    </Quiet>
                ))}
        </group>
    );
}

export { Quiet as AvatarPartBoundary };
