import { useEffect, useState } from "react";
import { getAvatarAssets, getMeasure } from "./avatarApi";
import { assetUrl } from "./config";

/**
 * Published avatar files + the measure file of the profile's body.
 * status: "loading" | "ready" | "unavailable" (assets not published: the
 * caller falls back to the old web avatar).
 */
export default function useAvatarAssets(bodyType) {
    const [state, setState] = useState({ status: "loading", assets: null, measures: {} });
    const g = bodyType === "female" ? "f" : "m";

    useEffect(() => {
        let alive = true;
        getAvatarAssets().then(async (assets) => {
            if (!alive) return;
            if (!assets?.bodies?.m || !assets?.bodies?.f) {
                setState({ status: "unavailable", assets: null, measures: {} });
                return;
            }
            const [m, f] = await Promise.all([
                getMeasure(assetUrl(assets.measure?.m)),
                getMeasure(assetUrl(assets.measure?.f)),
            ]);
            if (alive) setState({ status: "ready", assets, measures: { m, f } });
        });
        return () => {
            alive = false;
        };
    }, []);

    return { status: state.status, assets: state.assets, measure: state.measures[g] || null };
}
