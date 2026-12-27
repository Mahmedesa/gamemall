/*
 * Body sizing for the shared XCityBody_Male / XCityBody_Female bases.
 * Same maths as the app's BodyShape.cs (Unity), so a profile gives the same
 * body on the web and the phone:
 *   height → uniform scale; BMI → Weight / Belly keys; manual sliders;
 *   then the chest / waist / hips gap is closed with the dedicated keys, to the
 *   customer's own centimetres or else the usual ones for the height and weight.
 * Shape-key weights are 0..1.6 (glTF morph weight 1 = full delta).
 */

const FACE_STRENGTH = 0.6;
const FACE_CAP = 0.6;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function add(w, key, v) {
    if (!(v > 0)) return;
    w[key] = Math.min((w[key] || 0) + v, 1.6);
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

function fit(w, measure, part, targetCm, scale, predicted, stem) {
    if (!(targetCm > 0)) return;
    const gap = targetCm / scale - predicted;
    const key = gap >= 0 ? `${stem}_Up` : `${stem}_Down`;
    const d = measure.perKey?.[key];
    if (!d) return;
    const per = d[part] || 0;
    if (Math.abs(per) < 0.1) return;
    add(w, key, clamp(gap / per, 0, 1.5));
    // waist beyond the key's range → belly takes the rest
    const belly = measure.perKey?.Belly_Up;
    if (part === "waist" && gap > 0 && gap / per > 1.5 && belly?.waist > 0.1) {
        add(w, "Belly_Up", clamp((gap - per * 1.5) / belly.waist, 0, 1));
    }
}

// Usual body measurements as a part of the height, at the average adult BMI, and what one
// more BMI point adds. Without them the Weight key alone moves the chest by 5 cm at most,
// so a man of 105 kg was shown, and advised, a size M.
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
            add(w, "Weight_Up", clamp((bmi - refBmi) / 8, 0, 1.5));
            if (bmi > 27) add(w, "Belly_Up", clamp((bmi - 27) / 9, 0, 1.2));
        } else {
            add(w, "Weight_Down", clamp((refBmi - bmi) / 4, 0, 1.2));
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
        // the customer's own centimetres, else the usual ones for this height and weight
        const cm = (part, own) => (own > 0 || !(bmi > 0) ? own : usualCm(part, female, baseH * scale, bmi));
        fit(w, measure, "chest", cm("chest", p.chestCm), scale, pred.chest, "Bust");
        fit(w, measure, "waist", cm("waist", p.waistCm), scale, pred.waist, "Waist");
        fit(w, measure, "hips", cm("hips", p.hipsCm), scale, pred.hips, "Hips");
    }

    return { weights: w, scale };
}

/** Predicted real measurements (cm) of the solved body, for size advice. */
export function measureBody(profile, measure) {
    if (!measure?.base) return {};
    const { weights, scale } = solveBody(profile, measure);
    const m = predict(measure, weights);
    return {
        height: measure.base.height * scale,
        chest: m.chest * scale,
        waist: m.waist * scale,
        hips: m.hips * scale,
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
            infl[index] = clamp(weights[name] || 0, 0, 1.6);
        }
    });
}
