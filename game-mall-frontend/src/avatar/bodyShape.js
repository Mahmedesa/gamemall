/*
 * Body sizing for the shared XCityBody_Male / XCityBody_Female bases.
 * Same maths as the app's BodyShape.cs (Unity), so a profile gives the same
 * body on the web and the phone:
 *   height → uniform scale; BMI → the whole body (BUILD); manual sliders;
 *   then, only for centimetres the customer typed, the chest / waist / hips gap is
 *   closed with the dedicated keys.
 * Shape-key weights are 0..1 (1 = the full shape the body was made with). Past 1 the
 * belly turned into a cone and the back got lumps, so nothing goes further.
 */

const FACE_STRENGTH = 0.6;
const FACE_CAP = 0.6;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// these two push almost only forwards: at their full shape a body looks pregnant
const MOST = { Waist_Up: 0.6, Belly_Up: 0.5 };

function add(w, key, v) {
    if (!(v > 0)) return;
    w[key] = Math.min((w[key] || 0) + v, MOST[key] || 1);
}

function pair(w, stem, v) {
    if (!v || Math.abs(v) < 0.01) return;
    add(w, v > 0 ? `${stem}_Up` : `${stem}_Down`, Math.min(Math.abs(v), 1.2));
}

function face(w, pos, neg, v) {
    // the web has no selfie face fit, so sliders use the full face strength
    const s = clamp(v || 0, -1, 1) * FACE_STRENGTH;
    if (Math.abs(s) < 0.01) return;
    w[s > 0 ? pos : neg] = Math.min(Math.abs(s), FACE_CAP);
}

export function isFemale(profile) {
    return String(profile?.bodyType || "").toLowerCase() === "female";
}

export function baseHeightCm(measure, female) {
    return measure?.base?.height > 0 ? measure.base.height : female ? 160 : 173;
}

function predict(measure, w) {
    const b = measure.base;
    const m = {
        chest: b.chest, waist: b.waist, hips: b.hips, thigh: b.thigh,
        neck: b.neck, upperarm: b.upperarm, height: b.height,
    };
    for (const [key, value] of Object.entries(w)) {
        const d = measure.perKey?.[key];
        if (!d) continue;
        for (const k of ["chest", "waist", "hips", "thigh", "neck", "upperarm"]) {
            m[k] += (d[k] || 0) * value;
        }
    }
    return m;
}

function fit(w, measure, part, ownCm, scale, predicted, stem) {
    if (!(ownCm > 0)) return;
    let gap = ownCm / scale - predicted;
    // first take back what the weight added, so that no key works against its opposite
    const up = measure.perKey?.[`${stem}_Up`]?.[part] || 0;
    if (gap < 0 && up > 0.1 && w[`${stem}_Up`] > 0) {
        const back = Math.min(w[`${stem}_Up`], -gap / up);
        w[`${stem}_Up`] -= back;
        gap += back * up;
    }
    const key = gap >= 0 ? `${stem}_Up` : `${stem}_Down`;
    const per = measure.perKey?.[key]?.[part] || 0;
    if (Math.abs(per) < 0.1) return;
    add(w, key, clamp(gap / per, 0, 1));
}

// How a heavier body grows, from the reference BMI up to 16 points more: everywhere, not only
// at the front. The waist and belly keys push mostly forwards, so they stay low.
const BUILD = {
    male: { Weight_Up: 1, Thigh_Up: 0.75, UpperArm_Up: 0.6, Buttocks_Up: 0.5, Hips_Up: 0.4, Bust_Up: 0.5, Waist_Up: 0.5, Belly_Up: 0.2 },
    female: { Weight_Up: 1, Thigh_Up: 0.8, UpperArm_Up: 0.5, Buttocks_Up: 0.5, Hips_Up: 0.45, Bust_Up: 0.45, Waist_Up: 0.35, Belly_Up: 0.1 },
};

// Usual body measurements as a part of the height, at the average adult BMI, and what one
// more BMI point adds. For the size advice only: the body itself follows BUILD.
const USUAL = {
    male: { bmi: 27.7, chest: [0.603, 0.0127], waist: [0.536, 0.0167], hips: [0.582, 0.0115] },
    female: { bmi: 25.6, chest: [0.582, 0.0135], waist: [0.529, 0.015], hips: [0.627, 0.0125] },
};

function usualCm(part, female, heightCm, bmi) {
    const u = USUAL[female ? "female" : "male"];
    return heightCm * (u[part][0] + u[part][1] * (clamp(bmi, 16, 42) - u.bmi));
}

/**
 * Shape-key weights and uniform scale for a profile.
 * measure = the body's *_measure.json ({base, perKey}); may be null.
 */
export function solveBody(profile, measure) {
    const p = profile || {};
    const female = isFemale(p);
    const w = {};
    const baseH = baseHeightCm(measure, female);

    const scale = p.heightCm > 0
        ? clamp(p.heightCm / baseH, 0.82, 1.18)
        : clamp(p.height || 1, 0.85, 1.15);

    // weight from BMI (height + weight), or the older 0.85..1.25 build slider
    let bmi = 0;
    if (p.weightKg > 0) {
        const hm = (p.heightCm > 0 ? p.heightCm : baseH) / 100;
        bmi = p.weightKg / (hm * hm);
    }
    const refBmi = female ? 21 : 22;
    if (bmi > 0) {
        if (bmi >= refBmi) {
            const more = clamp((bmi - refBmi) / 16, 0, 1);
            for (const [key, most] of Object.entries(BUILD[female ? "female" : "male"])) add(w, key, more * most);
        } else {
            add(w, "Weight_Down", clamp((refBmi - bmi) / 5, 0, 1));
        }
    } else if (p.weight && Math.abs(p.weight - 1) > 0.01) {
        if (p.weight > 1) add(w, "Weight_Up", (p.weight - 1) / 0.25);
        else add(w, "Weight_Down", (1 - p.weight) / 0.15);
    }

    pair(w, "Muscle", p.muscle);
    pair(w, "Shoulders", p.shoulders);
    pair(w, "Belly", p.belly);
    pair(w, "UpperArm", p.arms);
    pair(w, "Thigh", p.thighs);
    pair(w, "Buttocks", p.buttocks);
    pair(w, "Hips", p.hipShape);
    if (female) pair(w, "Cup", p.cup);

    face(w, "Head_Wide", "Head_Narrow", p.headWidth);
    face(w, "Face_Long", "Face_Short", p.faceLength);
    face(w, "Jaw_Wide", "Jaw_Narrow", p.jaw);
    face(w, "Chin_Long", "Chin_Short", p.chin);
    face(w, "Nose_Wide", "Nose_Narrow", p.nose);
    face(w, "Cheeks_Full", "Cheeks_Thin", p.cheeks);

    if (p.fitLoose > 0.001) w.Loose = p.fitLoose;

    if (measure?.base) {
        const pred = predict(measure, w);
        fit(w, measure, "chest", p.chestCm, scale, pred.chest, "Bust");
        fit(w, measure, "waist", p.waistCm, scale, pred.waist, "Waist");
        fit(w, measure, "hips", p.hipsCm, scale, pred.hips, "Hips");
    }

    return { weights: w, scale, bmi };
}

/**
 * Measurements (cm) for size advice: the customer's own, else the usual ones for the height
 * and weight, else those of the shown body.
 */
export function measureBody(profile, measure) {
    if (!measure?.base) return {};
    const { weights, scale, bmi } = solveBody(profile, measure);
    const m = predict(measure, weights);
    const height = measure.base.height * scale;
    const cm = (part, own) => (own > 0 ? own : bmi > 0 ? usualCm(part, isFemale(profile), height, bmi) : m[part] * scale);
    return {
        height,
        chest: cm("chest", profile?.chestCm),
        waist: cm("waist", profile?.waistCm),
        hips: cm("hips", profile?.hipsCm),
        thigh: m.thigh * scale,
    };
}

/**
 * Sets the weights on every morphed mesh under root (body, garments, hair).
 * Keys a mesh does not have are skipped; keys not in weights go to 0.
 */
export function applyWeights(root, weights) {
    root?.traverse((obj) => {
        const dict = obj.morphTargetDictionary;
        const infl = obj.morphTargetInfluences;
        if (!dict || !infl) return;
        for (const [name, index] of Object.entries(dict)) {
            if (name.startsWith("XC_")) continue; // runtime face-fit shapes belong to the app
            infl[index] = clamp(weights[name] || 0, 0, 1);
        }
    });
}
