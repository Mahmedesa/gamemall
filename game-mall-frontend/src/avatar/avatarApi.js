import api from "../Api/axios";
import { API_BASE_URL } from "./config";

/*
 * Server avatar profile + shared avatar files (backend parity endpoints).
 * The browser keeps a copy so the avatar shows at once and works signed out;
 * the newest updatedAt wins between the browser copy and the server copy,
 * the same rule the app uses.
 */

const PROFILE_CACHE_KEY = "xcity_avatar_profile";
const LEGACY_KEY = "mall_avatar_customization";
// customer_id whose avatar the browser copy is; missing = made while signed out
const OWNER_KEY = "xcity_avatar_owner";

const req = (config) => api.request({ baseURL: API_BASE_URL, ...config });

let assetsPromise = null;

/** {version, bodies:{m,f}, measure:{m,f}, garments:[…], hair:[…]} or null when not published. */
export function getAvatarAssets() {
    if (!assetsPromise) {
        assetsPromise = req({ url: "/api/avatar/assets" })
            .then((r) => r.data?.data || null)
            .catch(() => null);
    }
    return assetsPromise;
}

const measureCache = new Map();

export function getMeasure(url) {
    if (!url) return Promise.resolve(null);
    if (!measureCache.has(url)) {
        measureCache.set(
            url,
            fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null)
        );
    }
    return measureCache.get(url);
}

/** Path of a garment / hair GLB inside the published assets, or null. */
export function assetPathFor(assets, id) {
    if (!assets) return null;
    const hair = (assets.hair || []).find((p) => p.endsWith(`/XCityHair_${id}.glb`));
    if (hair) return hair;
    return (assets.garments || []).find((p) => p.endsWith(`/XCityGarment_${id}.glb`)) || null;
}

export function defaultProfile(bodyType = "male") {
    return {
        schema: 1,
        bodyType,
        heightCm: bodyType === "female" ? 163 : 175,
        weightKg: bodyType === "female" ? 58 : 75,
        chestCm: 0,
        waistCm: 0,
        hipsCm: 0,
        muscle: 0, shoulders: 0, belly: 0, arms: 0, thighs: 0, buttocks: 0, cup: 0, hipShape: 0,
        headWidth: 0, faceLength: 0, jaw: 0, chin: 0, nose: 0, cheeks: 0,
        skinColor: "", hairColor: "", hairStyle: "",
        hat: false, beard: true,
        shirtColor: "", pantsColor: "",
        outfit: "", shoes: "",
        fitLoose: 0,
        source: "manual",
        updatedAt: 0,
    };
}

export function readCachedProfile() {
    try {
        const saved = localStorage.getItem(PROFILE_CACHE_KEY);
        if (saved) return JSON.parse(saved);

        // older web customizer (bodyType / colours / height 0.85-1.15 / weight)
        const legacy = localStorage.getItem(LEGACY_KEY);
        if (legacy) {
            const old = JSON.parse(legacy);
            if (old && !Array.isArray(old) && old.bodyType) {
                const p = defaultProfile(old.bodyType === "female" ? "female" : "male");
                const base = p.bodyType === "female" ? 160 : 173;
                if (old.height) p.heightCm = Math.round(base * old.height);
                p.weightKg = 0;
                p.weight = old.weight || 1;
                for (const k of ["skinColor", "hairColor", "shirtColor", "pantsColor"]) {
                    if (/^#[0-9a-f]{6}$/i.test(old[k] || "")) p[k] = old[k].toLowerCase();
                }
                return p;
            }
        }
    } catch {
        // unreadable cache: start fresh
    }
    return null;
}

export function writeCachedProfile(profile) {
    try {
        localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile));
    } catch {
        // storage full or blocked: the server copy still has it
    }
}

const isCustomer = (user) => user?.account_type === "customer";

/** False when the browser copy belongs to another customer, so it never moves between accounts. */
function cacheIsMine(user) {
    const owner = localStorage.getItem(OWNER_KEY);
    return !isCustomer(user) || !owner || owner === String(user.customer_id);
}

function claimCache(user) {
    if (isCustomer(user)) localStorage.setItem(OWNER_KEY, String(user.customer_id));
    else localStorage.removeItem(OWNER_KEY);
}

/**
 * Loads the profile for this browser and account.
 * Returns {profile, isNew}. A newer browser copy is pushed to the server.
 */
export async function loadProfile(user) {
    const local = cacheIsMine(user) ? readCachedProfile() : null;
    let server = null;

    if (isCustomer(user)) {
        try {
            const r = await req({ url: "/api/customer/avatar" });
            server = r.data?.data || null;
        } catch {
            server = null; // offline / not migrated yet: use the browser copy
        }
    }

    let pick = local;
    if (server && (!local || (server.updatedAt || 0) >= (local.updatedAt || 0))) pick = server;

    if (pick) {
        writeCachedProfile(pick);
        if (isCustomer(user)) claimCache(user);
    }
    if (pick && pick === local && isCustomer(user) && (local.updatedAt || 0) > (server?.updatedAt || 0)) {
        saveProfile(local, user, { keepTime: true }).catch(() => {});
    }

    return { profile: pick || defaultProfile(), isNew: !pick };
}

/**
 * Saves locally and (for customers) on the server.
 * When the server holds a newer copy (409) that copy is returned instead.
 * A failed server save is only logged, unless throwOnFail is set; the browser
 * copy is kept either way and loadProfile sends it later.
 */
export async function saveProfile(profile, user, { keepTime = false, throwOnFail = false } = {}) {
    const doc = { ...profile, schema: profile.schema || 1 };
    if (!keepTime || !doc.updatedAt) doc.updatedAt = Date.now();
    writeCachedProfile(doc);
    claimCache(user);

    if (!isCustomer(user)) return doc;

    try {
        const r = await req({ method: "put", url: "/api/customer/avatar", data: doc });
        return r.data?.data || doc;
    } catch (err) {
        if (err?.response?.status === 409 && err.response.data?.data) {
            writeCachedProfile(err.response.data.data);
            return err.response.data.data;
        }
        if (throwOnFail) throw err;
        console.warn("Avatar save to server failed, kept in this browser:", err?.message || err);
        return doc;
    }
}

/** Public product row (for garments built by the backend). */
export async function getProduct(productId) {
    const r = await req({ url: "/api/products/show", params: { product_id: productId } });
    return r.data?.data || null;
}

export async function getSizeChart(productId) {
    try {
        const r = await req({ url: "/api/products/size-chart", params: { product_id: productId } });
        return Array.isArray(r.data?.data) ? r.data.data : [];
    } catch {
        return [];
    }
}
