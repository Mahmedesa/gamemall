import * as THREE from "three";

/*
 * Standing still: upright, facing forward, feet side by side, arms relaxed beside the body.
 * The Idle clip inside the body files is a fighting stance (one foot 28 cm in front, knees
 * bent, body turned), which twists every garment that is tried on. This clip is made from
 * the skeleton's own rest pose, so it fits both bodies.
 */

// turns in radians around the world's x / z axis, added to the rest pose
const TURNS = {
    LeftArm: [0, -0.42], RightArm: [0, 0.42],
    LeftForeArm: [0.5, 0], RightForeArm: [0.5, 0],
    LeftUpLeg: [0, -0.07], RightUpLeg: [0, 0.07],
    LeftFoot: [0, 0.07], RightFoot: [0, -0.07],
};
const BREATH = 0.012;
const BREATH_SECONDS = 4;

const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);
const clips = new WeakMap();

export function standClip(scene) {
    if (clips.has(scene)) return clips.get(scene);
    scene.updateMatrixWorld(true);

    const tracks = [];
    const parent = new THREE.Quaternion();
    const turned = (bone, x, z) => {
        bone.parent.getWorldQuaternion(parent);
        const turn = new THREE.Quaternion().setFromAxisAngle(X, x).multiply(new THREE.Quaternion().setFromAxisAngle(Z, z));
        return parent.clone().invert().multiply(turn).multiply(parent).multiply(bone.quaternion);
    };

    scene.traverse((bone) => {
        if (!bone.isBone) return;
        const name = bone.name.replace(/^mixamorig:?/, "");
        const [x, z] = TURNS[name] || [0, 0];
        const still = turned(bone, x, z);

        if (name === "Spine1") {
            const deep = turned(bone, -BREATH, 0);
            tracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, [0, BREATH_SECONDS / 2, BREATH_SECONDS], [...still.toArray(), ...deep.toArray(), ...still.toArray()]));
        } else {
            tracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, [0], still.toArray()));
        }
        if (name === "Hips") tracks.push(new THREE.VectorKeyframeTrack(`${bone.name}.position`, [0], bone.position.toArray()));
    });

    const clip = new THREE.AnimationClip("Stand", BREATH_SECONDS, tracks);
    clips.set(scene, clip);
    return clip;
}
