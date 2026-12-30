import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";

import XCityAvatarModel, { AvatarPartBoundary } from "../../avatar/XCityAvatarModel";
import useAvatarAssets from "../../avatar/useAvatarAssets";
import { getSizeChart } from "../../avatar/avatarApi";
import { measureBody } from "../../avatar/bodyShape";
import { assetUrl } from "../../avatar/config";
import {
    easeFor,
    fitText,
    kindOf,
    productGarmentId,
    recommendSize,
    suitsLines,
    suitsText,
    wearItem,
} from "../../avatar/wardrobe";
import { dir, pick, t } from "../../i18n";

/*
|--------------------------------------------------------------------------
| تجربة المنتج على الشخصية (Try on)
|--------------------------------------------------------------------------
| بيظهر لما الباك إند يكون عامل ملف 3D للمنتج ومتوافق عليه
| (tryon_status = "ready") لنفس جسم الشخصية. الشخصية بتلبس القطعة،
| بنقترح المقاس من مقاسات الجسم (أو جدول مقاسات البائع)، و"خليه عليا جوه
| المحل" بيلبّسه في زيارة المحل دي بس، ومش بيتحفظ في البروفايل.
|--------------------------------------------------------------------------
*/

// starts facing the viewer; turns slowly by itself only after a few idle seconds,
// and stops as soon as the customer drags to rotate
function useIdleSpin(delayMs = 3500) {
    const [spin, setSpin] = useState(false);
    const timer = useRef(null);
    const wait = () => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setSpin(true), delayMs);
    };
    useEffect(() => {
        wait();
        return () => clearTimeout(timer.current);
    }, []);
    return {
        spin,
        onStart: () => { clearTimeout(timer.current); setSpin(false); },
        onEnd: wait,
    };
}

const chip = (active) => ({
    minWidth: 44,
    padding: "8px 12px",
    borderRadius: "8px",
    border: active ? "2px solid #a78bfa" : "1px solid rgba(255,255,255,0.25)",
    background: active ? "rgba(124,60,255,0.35)" : "transparent",
    color: "#fff",
    cursor: "pointer",
    fontWeight: "bold",
});

export default function TryOnPanel({ product, profile, user, onClose, onSaved }) {
    const male = profile.bodyType === "male";
    const { status, assets, measure } = useAvatarAssets(profile.bodyType);
    const [chart, setChart] = useState([]);
    const [chosen, setChosen] = useState(null);
    const saving = false;
    const idle = useIdleSpin();

    const garmentId = productGarmentId(product.tryon_type, male, product.product_id);
    const kind = kindOf(garmentId);
    const garmentUrl = assetUrl(male ? product.tryon_glb_m : product.tryon_glb_f);

    useEffect(() => {
        let alive = true;
        getSizeChart(product.product_id).then((rows) => {
            if (alive) setChart(rows);
        });
        return () => {
            alive = false;
        };
    }, [product.product_id]);

    const size = useMemo(() => {
        if (kind === "acc" || !measure) return null;
        return recommendSize({ ...measureBody(profile, measure), weight: Number(profile.weightKg) || 0 }, male, kind, chart);
    }, [kind, measure, profile, male, chart]);

    const picked = chosen ?? size?.index ?? 0;
    const suits = suitsText(chart[picked]);

    const trial = useMemo(() => {
        const next = {
            ...profile,
            outfit: wearItem(profile.outfit, { id: garmentId, hex: "", url: "" }, male),
        };
        if (size) next.fitLoose = easeFor(picked, size.index);
        return next;
    }, [profile, garmentId, male, size, picked]);

    // Worn in the mall for this store visit only: never saved to the avatar
    // profile, so leaving the store or reloading brings the player's own look back.
    const keepWearing = () => {
        onSaved?.({ ...trial, ownOutfit: profile.ownOutfit || profile.outfit }); // to change back at the door
        onClose();
    };

    const name = pick(product.product_name_ar, product.product_name_en) || "";

    return (
        <div
            dir={dir()}
            style={{
                position: "absolute",
                inset: 0,
                zIndex: 600,
                background: "#0a0c12",
                display: "flex",
                flexDirection: "column",
                color: "#fff",
            }}
        >
            <div style={{ textAlign: "center", padding: "14px 10px 4px" }}>
                <h2 style={{ margin: 0, fontSize: "20px" }}>{t("جرّب: {0}", name)}</h2>
            </div>

            <div
                style={{
                    flex: 1,
                    minHeight: 280,
                    margin: "0 16px",
                    borderRadius: "16px",
                    overflow: "hidden",
                    background: "radial-gradient(ellipse at 50% 40%, #f6f7fb 0%, #dfe2ea 55%, #c4c8d4 100%)",
                }}
            >
                <Canvas camera={{ position: [0, 1.1, 3.7], fov: 35 }} shadows>
                    <hemisphereLight args={["#ffffff", "#b9bfcc", 0.9]} />
                    <directionalLight position={[1.5, 3, 4]} intensity={1.8} />
                    <directionalLight position={[-3, 2.5, 1]} intensity={0.7} />
                    <directionalLight position={[0, 3, -4]} intensity={0.6} />
                    <ContactShadows position={[0, 0.001, 0]} opacity={0.45} scale={3} blur={2.4} far={1.5} />
                    {status === "ready" && (
                        <group>
                            <AvatarPartBoundary label="try-on">
                                <Suspense fallback={null}>
                                    <XCityAvatarModel
                                        profile={trial}
                                        assets={assets}
                                        measure={measure}
                                        extraUrls={{ [garmentId]: garmentUrl }}
                                    />
                                </Suspense>
                            </AvatarPartBoundary>
                        </group>
                    )}
                    <OrbitControls
                        enablePan={false}
                        minDistance={1.2}
                        maxDistance={5}
                        target={[0, 0.9, 0]}
                        minPolarAngle={0.35}
                        maxPolarAngle={Math.PI / 1.9}
                        autoRotate={idle.spin}
                        autoRotateSpeed={1.6}
                        onStart={idle.onStart}
                        onEnd={idle.onEnd}
                    />
                </Canvas>
            </div>

            <div style={{ padding: "12px 20px", display: "flex", flexDirection: "column", gap: "10px" }}>
                {status === "unavailable" && (
                    <p style={{ margin: 0, color: "#fbbf24", fontSize: "13px" }}>
                        {t("ملفات الشخصية مش منشورة على السيرفر لسه، التجربة مش متاحة.")}
                    </p>
                )}
                {size && (
                    <>
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                            <span style={{ fontSize: "13px", color: "#d1d5db" }}>{t("المقاس:")}</span>
                            {size.sizes.map((s, i) => (
                                <button key={s} type="button" style={chip(i === picked)} onClick={() => setChosen(i)}>
                                    {s}
                                    {i === size.index ? " ✓" : ""}
                                    {suitsText(chart[i]) && (
                                        <small style={{ display: "block", marginTop: 3, fontSize: 11, fontWeight: "normal", color: "#d1d5db" }}>
                                            {suitsLines(chart[i]).map((line) => <span key={line} style={{ display: "block" }}>{line}</span>)}
                                        </small>
                                    )}
                                </button>
                            ))}
                        </div>
                        {suits && <div style={{ fontSize: "14px" }}>{t("مقاس {0} مناسب لـ: {1}", size.sizes[picked], suits)}</div>}
                        <div style={{ fontSize: "13px", color: "#a7f3d0" }}>
                            {fitText(picked, size.index, size.basis)} {t("· المقترح")} {size.sizes[size.index]}
                            {chart.length > 0 ? t(" (جدول مقاسات المحل)") : ""}
                        </div>
                    </>
                )}
            </div>

            <div style={{ display: "flex", gap: "12px", padding: "12px 20px 18px", borderTop: "1px solid rgba(255,255,255,0.1)" }}>
                <button
                    type="button"
                    onClick={onClose}
                    style={{ flex: 1, padding: "13px", borderRadius: "10px", border: "1px solid rgba(255,255,255,0.25)", background: "transparent", color: "#fff", fontWeight: "bold", cursor: "pointer" }}
                >
                    {t("رجوع")}
                </button>
                <button
                    type="button"
                    disabled={saving || status !== "ready"}
                    onClick={keepWearing}
                    style={{ flex: 2, padding: "13px", borderRadius: "10px", border: "none", background: "#7c3cff", color: "#fff", fontWeight: "bold", cursor: saving ? "wait" : "pointer" }}
                >
                    {saving ? t("جاري الحفظ...") : t("خليه عليا جوه المحل")}
                </button>
            </div>
        </div>
    );
}
