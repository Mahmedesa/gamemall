import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";

import XCityAvatarModel, { AvatarPartBoundary } from "../../avatar/XCityAvatarModel";
import useAvatarAssets from "../../avatar/useAvatarAssets";
import { getSizeChart, saveProfile } from "../../avatar/avatarApi";
import { measureBody } from "../../avatar/bodyShape";
import { assetUrl } from "../../avatar/config";
import {
    easeFor,
    fitText,
    kindOf,
    productGarmentId,
    recommendSize,
    wearItem,
} from "../../avatar/wardrobe";

/*
|--------------------------------------------------------------------------
| تجربة المنتج على الشخصية (Try on)
|--------------------------------------------------------------------------
| بيظهر لما الباك إند يكون عامل ملف 3D للمنتج ومتوافق عليه
| (tryon_status = "ready") لنفس جسم الشخصية. الشخصية بتلبس القطعة،
| بنقترح المقاس من مقاسات الجسم (أو جدول مقاسات البائع)، و"خليه عليا"
| بيحفظه في البروفايل فيظهر كمان على تطبيق الموبايل.
|--------------------------------------------------------------------------
*/

function Turntable({ children }) {
    const group = useRef();
    useFrame((_, delta) => {
        if (group.current) group.current.rotation.y += delta * 0.4;
    });
    return <group ref={group}>{children}</group>;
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
    const [saving, setSaving] = useState(false);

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
        return recommendSize(measureBody(profile, measure), male, kind, chart);
    }, [kind, measure, profile, male, chart]);

    const picked = chosen ?? size?.index ?? 0;

    const trial = useMemo(() => {
        const next = {
            ...profile,
            outfit: wearItem(profile.outfit, { id: garmentId, hex: "", url: "" }, male),
        };
        if (size) next.fitLoose = easeFor(picked, size.index);
        return next;
    }, [profile, garmentId, male, size, picked]);

    const keepWearing = async () => {
        setSaving(true);
        try {
            const saved = await saveProfile(trial, user);
            onSaved?.(saved);
            onClose();
        } finally {
            setSaving(false);
        }
    };

    const name = product.product_name_ar || product.product_name_en || "";

    return (
        <div
            dir="rtl"
            style={{
                position: "absolute",
                inset: 0,
                zIndex: 600,
                background: "rgba(10,12,18,0.96)",
                display: "flex",
                flexDirection: "column",
                color: "#fff",
            }}
        >
            <div style={{ textAlign: "center", padding: "14px 10px 4px" }}>
                <h2 style={{ margin: 0, fontSize: "20px" }}>جرّب: {name}</h2>
            </div>

            <div style={{ flex: 1, minHeight: 280 }}>
                <Canvas camera={{ position: [0, 1.1, 3.2], fov: 35 }}>
                    <ambientLight intensity={0.9} />
                    <directionalLight position={[3, 5, 3]} intensity={1.2} />
                    <directionalLight position={[-3, 2, -2]} intensity={0.4} />
                    {status === "ready" && (
                        <Turntable>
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
                        </Turntable>
                    )}
                    <OrbitControls enablePan={false} minDistance={1.2} maxDistance={5} target={[0, 0.95, 0]} />
                </Canvas>
            </div>

            <div style={{ padding: "12px 20px", display: "flex", flexDirection: "column", gap: "10px" }}>
                {status === "unavailable" && (
                    <p style={{ margin: 0, color: "#fbbf24", fontSize: "13px" }}>
                        ملفات الشخصية مش منشورة على السيرفر لسه، التجربة مش متاحة.
                    </p>
                )}
                {size && (
                    <>
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                            <span style={{ fontSize: "13px", color: "#d1d5db" }}>المقاس:</span>
                            {size.sizes.map((s, i) => (
                                <button key={s} type="button" style={chip(i === picked)} onClick={() => setChosen(i)}>
                                    {s}
                                    {i === size.index ? " ✓" : ""}
                                </button>
                            ))}
                        </div>
                        <div style={{ fontSize: "13px", color: "#a7f3d0" }}>
                            {fitText(picked, size.index, size.basis)} · المقترح {size.sizes[size.index]}
                            {chart.length > 0 ? " (جدول مقاسات المحل)" : ""}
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
                    رجوع
                </button>
                <button
                    type="button"
                    disabled={saving || status !== "ready"}
                    onClick={keepWearing}
                    style={{ flex: 2, padding: "13px", borderRadius: "10px", border: "none", background: "#7c3cff", color: "#fff", fontWeight: "bold", cursor: saving ? "wait" : "pointer" }}
                >
                    {saving ? "جاري الحفظ..." : "خليه عليا"}
                </button>
            </div>
        </div>
    );
}
