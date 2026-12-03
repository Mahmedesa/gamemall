import api from "../Api/axios";

/*
 * Where the PHP API and its uploaded files live.
 * VITE_API_BASE_URL overrides the axios base (…/server/public); files under
 * server/upload/ are served one level up, like the rest of the web app does.
 */
export const API_BASE_URL = (
    import.meta.env.VITE_API_BASE_URL || api.defaults.baseURL || ""
).replace(/\/+$/, "");

export const SERVER_BASE_URL = (
    import.meta.env.VITE_SERVER_BASE_URL || API_BASE_URL.replace(/\/public$/, "")
).replace(/\/+$/, "");

/** "upload/x.glb" → absolute URL; absolute URLs pass through. */
export function assetUrl(path) {
    if (!path) return "";
    if (/^(https?:|blob:|data:)/i.test(path)) return path;
    return `${SERVER_BASE_URL}/${String(path).replace(/^\/+/, "")}`;
}
