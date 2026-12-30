import { API_ROOT } from "../../Api/serverBase";

/*
 * Where the visitor stood when the mall was closed without signing out.
 * Customers: kept by the server (GET /api/mall/position), so phone and web share it, and
 * cleared by the server at logout. Vendors have no place on the server: this browser keeps it.
 *
 * A place is {scene: "mall" | "store:<id>", x, y, z, rot_y}.
 */

const isCustomer = (user) => (user?.account_type || "customer") === "customer";
const keyOf = (user) => `xcity_place_${user?.auth_id || user?.username || "me"}`;

export async function readPlace(token, user) {
    if (!token) return null;

    if (!isCustomer(user)) {
        try {
            return JSON.parse(localStorage.getItem(keyOf(user))) || null;
        } catch {
            return null;
        }
    }

    try {
        const res = await fetch(`${API_ROOT}/api/mall/position`, {
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
            cache: "no-store",
            signal: AbortSignal.timeout(4000), // a slow server must not keep the mall closed
        });
        const json = await res.json();
        return (json?.success && json.data?.position) || null;
    } catch {
        return null;
    }
}

export function keepPlace(user, place) {
    if (isCustomer(user)) return;
    try {
        localStorage.setItem(keyOf(user), JSON.stringify(place));
    } catch {
        // storage full or blocked: the next visit starts at the door
    }
}

export function forgetPlace(user) {
    localStorage.removeItem(keyOf(user));
}
