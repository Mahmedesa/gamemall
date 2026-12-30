import { pick, t } from "../i18n";
/*
 * What the avatar wears, with the same ids and rules as the app's
 * Wardrobe.cs / SizeFit.cs, so a saved outfit shows the same on both.
 *
 * profile.outfit is a comma list of "id" or "id|#hex|photoUrl":
 *   male_casualsuit01, m_tshirt, f_pants …   templates / default suits
 *   p_<type>_<m|f>_<key>                     built-in product garment
 *   p_<type>_<m|f>_id<productId>             garment built by the backend for a product
 */

const ALL = ["Torso", "Pelvis", "UpperArm", "ForeArm", "UpLeg", "Leg"];

const CATALOG = {
    male_casualsuit01: { kind: "full", covers: ALL },
    female_casualsuit01: { kind: "full", covers: ["Torso", "Pelvis", "UpLeg", "Leg"] }, // short sleeves: the arm stays
    shoes01: { kind: "shoes", covers: ["Foot"] },
    shoes02: { kind: "shoes", covers: ["Foot"] },
    short02: { kind: "hair", covers: [] },
    short01: { kind: "hair", covers: [] },
    ponytail01: { kind: "hair", covers: [] },
    long01: { kind: "hair", covers: [] },
    bob01: { kind: "hair", covers: [] },
    f_dress: { kind: "full", covers: ["Torso", "Sleeveless", "Pelvis", "UpLeg"] },
    f_abaya: { kind: "full", covers: ALL },
    f_skirt: { kind: "bottom", covers: ["Pelvis", "UpLeg"] },
    m_galabeya: { kind: "full", covers: ALL },
};
for (const g of ["m", "f"]) {
    CATALOG[`${g}_tshirt`] = { kind: "top", covers: ["Torso"] };
    CATALOG[`${g}_longsleeve`] = { kind: "top", covers: ["Torso", "UpperArm", "ForeArm"] };
    CATALOG[`${g}_pants`] = { kind: "bottom", covers: ["Pelvis", "UpLeg", "Leg"] };
    CATALOG[`${g}_shorts`] = { kind: "bottom", covers: ["Pelvis"] };
}

/** Covered skin and kind per product try-on type.
 * Built product garments keep the torso skin visible: the shirt is draped a little off the body, and the
 * body's torso part reaches up into the neck, so hiding it left a hole with a jagged edge inside the collar. */
const NO_TORSO = ALL.filter((r) => r !== "Torso");
const PRODUCT_TYPES = {
    tee: { kind: "top", covers: [] },
    shirt: { kind: "top", covers: ["UpperArm", "ForeArm"] },
    sweater: { kind: "top", covers: ["UpperArm", "ForeArm"] },
    dress: { kind: "full", covers: ["Pelvis", "UpLeg"] },
    pants: { kind: "bottom", covers: ["Pelvis", "UpLeg", "Leg"] },
    skirt: { kind: "bottom", covers: ["Pelvis", "UpLeg"] },
    abaya: { kind: "full", covers: NO_TORSO },
    galabeya: { kind: "full", covers: NO_TORSO },
    headphones: { kind: "acc", covers: [] },
    cap: { kind: "acc", covers: [] },
    glasses: { kind: "acc", covers: [] },
};

export const HAIR_STYLES = {
    male: ["short02", "short01", "none"],
    female: ["ponytail01", "long01", "bob01", "none"],
};

export const defaultOutfit = (male) => (male ? "male_casualsuit01" : "female_casualsuit01");
export const defaultShoes = (male) => (male ? "shoes01" : "shoes02");
export const defaultHair = (male) => (male ? "short02" : "ponytail01");

export function findItem(id) {
    if (!id) return null;
    if (CATALOG[id]) return { id, ...CATALOG[id] };
    const bits = id.split("_");
    if (bits.length < 4 || bits[0] !== "p") return null;
    const type = PRODUCT_TYPES[bits[1]];
    return type ? { id, ...type } : null;
}

export const kindOf = (id) => findItem(id)?.kind || "";

export function parseWorn(list) {
    if (!list) return [];
    return String(list)
        .split(",")
        .map((part) => part.trim().split("|"))
        .filter((bits) => bits[0])
        .map(([id, hex = "", url = ""]) => ({ id, hex, url }));
}

export const joinWorn = (items) =>
    items.map((w) => (w.hex || w.url ? `${w.id}|${w.hex || ""}|${w.url || ""}` : w.id)).join(",");

/** A lone top gets trousers, a lone bottom a tee, nothing → the default suit. */
export function completeOutfit(items, male) {
    const g = male ? "m_" : "f_";
    let top = false, bottom = false, full = false;
    for (const w of items) {
        const k = kindOf(w.id);
        top ||= k === "top";
        bottom ||= k === "bottom";
        full ||= k === "full";
    }
    const r = [...items];
    if (!top && !bottom && !full) r.push({ id: defaultOutfit(male), hex: "", url: "" });
    else if (top && !bottom && !full) r.push({ id: `${g}pants`, hex: "#2b3a55", url: "" });
    else if (bottom && !top && !full) r.push({ id: `${g}tshirt`, hex: "#e5e7eb", url: "" });
    return r;
}

/** Everything the profile puts on the body: clothes, shoes, hair. */
export function wornItems(profile) {
    const male = String(profile?.bodyType || "").toLowerCase() === "male";
    const parsed = parseWorn(profile?.outfit);
    if (parsed.length === 0 && (profile?.shirtColor || profile?.pantsColor)) {
        const g = male ? "m_" : "f_";
        parsed.push({ id: `${g}tshirt`, hex: profile.shirtColor || "#e5e7eb", url: "" });
        parsed.push({ id: `${g}pants`, hex: profile.pantsColor || "#2b3a55", url: "" });
    }
    const items = completeOutfit(parsed, male);
    items.push(...parseWorn(profile?.shoes || defaultShoes(male)));
    const hair = profile?.hairStyle || defaultHair(male);
    if (hair !== "none") items.push({ id: hair, hex: "", url: "" });
    return items.filter((w) => findItem(w.id));
}

/** Skin regions hidden under what is worn (body materials XC_Skin<Region>).
 * "Sleeveless" is no region: it keeps the skin round the armpits, which goes with the torso. */
export function coveredRegions(items) {
    const set = new Set();
    for (const w of items) for (const r of findItem(w.id)?.covers || []) set.add(r);
    return set;
}

export const productGarmentId = (type, male, productId) =>
    `p_${String(type).trim().toLowerCase()}_${male ? "m" : "f"}_id${productId}`;

/** Product id inside a "p_<type>_<g>_id<N>" garment id, or null. */
export function productIdOf(id) {
    const m = /^p_[a-z]+_[mf]_id(\d+)$/.exec(id || "");
    return m ? Number(m[1]) : null;
}

/**
 * The player's own look without tried-on store products. A try-on is worn for
 * one store visit only; older builds saved it, so it is also removed on load.
 */
export function withoutTryOn(profile) {
    if (!profile?.outfit) return profile;
    if (profile.ownOutfit) {
        const { ownOutfit, fitLoose, ...rest } = profile; // eslint-disable-line no-unused-vars
        return withoutTryOn({ ...rest, outfit: ownOutfit });
    }
    const worn = parseWorn(profile.outfit);
    const own = worn.filter((w) => productIdOf(w.id) === null);
    if (own.length === worn.length) return profile;
    const male = String(profile.bodyType || "").toLowerCase() === "male";
    const kinds = new Set(own.map((w) => kindOf(w.id)));
    const dressed = kinds.has("full") || (kinds.has("top") && kinds.has("bottom"));
    const items = dressed ? own : [...own.filter((w) => kindOf(w.id) === "acc"), { id: defaultOutfit(male), hex: "", url: "" }];
    return { ...profile, outfit: joinWorn(items) };
}

/** True when the backend has an approved 3D file of this product for the avatar's body. */
export function canTryOn(product, profile) {
    if (!product || !profile || product.tryon_status !== "ready" || !product.tryon_type) return false;
    const male = String(profile.bodyType || "").toLowerCase() === "male";
    return Boolean(male ? product.tryon_glb_m : product.tryon_glb_f);
}

/** Puts a garment on: replaces what it covers, keeps accessories. */
export function wearItem(outfit, item, male) {
    const kind = kindOf(item.id);
    const items = parseWorn(outfit).filter((w) => {
        const k = kindOf(w.id);
        if (kind === "acc") return !(k === "acc" && w.id.split("_")[1] === item.id.split("_")[1]);
        if (k === "acc") return true;
        if (kind === "full") return false;
        if (kind === "top") return k !== "top" && k !== "full";
        if (kind === "bottom") return k !== "bottom" && k !== "full";
        return true;
    });
    items.push(item);
    // the default suit is only a filler
    return joinWorn(items.filter((w) => w.id !== defaultOutfit(male) || kind === "acc"));
}

// ------------------------------------------------------------------ sizes

export const SIZES = ["XS", "S", "M", "L", "XL", "XXL"];

// upper bound (cm) of each standard size, as in SizeFit.cs
const CHARTS = {
    maleChest: [88, 96, 104, 112, 124, 136],
    maleWaist: [71, 79, 87, 97, 107, 119],
    femaleBust: [82, 88, 94, 100, 108, 118],
    femaleHips: [88, 94, 100, 106, 114, 124],
};

function indexIn(bounds, cm) {
    const i = bounds.findIndex((b) => cm <= b);
    return i < 0 ? bounds.length - 1 : i;
}

/**
 * Recommended size for a body.
 * Men: chest for tops, waist for bottoms. Women: bust for tops, hips for
 * bottoms. Full garments: the larger. With a vendor chart (rows with cm),
 * the smallest size whose value is at least the body measurement.
 */
export function recommendSize(body, male, kind, vendorChart = []) {
    const chest = body.chest || (male ? 99 : 87);
    const waist = body.waist || (male ? 76 : 66);
    const hips = body.hips || 93;
    const lowerField = male ? "waist" : "hips";
    const lowerCm = male ? waist : hips;

    if (vendorChart.length > 0) {
        const labels = vendorChart.map((r) => r.size_label);
        if (!vendorChart.some((r) => r.chest_cm != null || r.waist_cm != null || r.hips_cm != null)) {
            // only ages and weights: the size for this weight, else the standard size of that name
            const standard = recommendSize(body, male, kind);
            const n = (v, none) => (v == null ? none : Number(v));
            let index = body.weight
                ? vendorChart.findIndex((r) => (r.weight_from != null || r.weight_to != null)
                    && body.weight >= n(r.weight_from, 0) && body.weight <= n(r.weight_to, Infinity))
                : -1;
            if (index < 0) index = labels.findIndex((l) => l.trim().toUpperCase() === standard.sizes[standard.index]);
            return { ...standard, sizes: labels, index: Math.max(index, 0) };
        }
        const pick = (field, cm) => {
            const rows = vendorChart.filter((r) => r[`${field}_cm`] != null);
            if (rows.length === 0) return -1;
            const hit = rows.find((r) => Number(r[`${field}_cm`]) >= cm) || rows[rows.length - 1];
            return labels.indexOf(hit.size_label);
        };
        const top = pick("chest", chest);
        const bottom = pick(lowerField, lowerCm);
        let index = kind === "bottom" ? bottom : kind === "full" ? Math.max(top, bottom) : top;
        if (index < 0) index = Math.max(top, bottom, 0);
        const basis = kind === "bottom" || (kind === "full" && bottom > top) ? lowerField : "chest";
        return { sizes: labels, index, basis, cm: basis === "chest" ? chest : lowerCm };
    }

    const top = indexIn(male ? CHARTS.maleChest : CHARTS.femaleBust, chest);
    const bottom = indexIn(male ? CHARTS.maleWaist : CHARTS.femaleHips, lowerCm);
    if (kind === "bottom" || (kind === "full" && bottom > top)) {
        return { sizes: SIZES, index: bottom, basis: lowerField, cm: lowerCm };
    }
    return { sizes: SIZES, index: top, basis: "chest", cm: chest };
}

const range = (from, to) =>
    from != null && to != null ? t("من {0} إلى {1}", from, to) : from != null ? t("من {0}", from) : to != null ? t("حتى {0}", to) : "";

/** Whom a size fits, as the shop owner entered it: ["من 16 إلى 40 سنة", "من 60 إلى 75 كجم"]. */
export function suitsLines(row) {
    if (!row) return [];
    const age = range(row.age_from, row.age_to);
    const weight = range(row.weight_from, row.weight_to);
    return [age && t("{0} سنة", age), weight && t("{0} كجم", weight)].filter(Boolean);
}
export const suitsText = (row) => suitsLines(row).join(t("، "));

const BASIS_AR = { get chest() { return t("الصدر"); }, get waist() { return t("الوسط"); }, get hips() { return t("الأرداف"); } };

export function fitText(chosen, recommended, basis) {
    const d = chosen - recommended;
    if (d === 0) return t("مقاسك مظبوط");
    if (d === 1) return t("واسع شوية");
    if (d >= 2) return t("واسع / أوفر سايز");
    if (d === -1) return t("ضيق عند {0}", BASIS_AR[basis] || basis);
    return t("أصغر من مقاسك");
}

/** Garment ease ("Loose" shape key) for a size choice. */
export function easeFor(chosen, recommended) {
    const d = chosen - recommended;
    if (d <= -1) return 0;
    if (d === 0) return 0.15;
    return Math.min(1, 0.15 + 0.4 * d);
}
