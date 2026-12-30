import { Suspense, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";

import XCityAvatarModel, { AvatarPartBoundary } from "../../avatar/XCityAvatarModel";
import useAvatarAssets from "../../avatar/useAvatarAssets";
import { defaultProfile } from "../../avatar/avatarApi";
import { HAIR_STYLES } from "../../avatar/wardrobe";
import { dir, t } from "../../i18n";

/*
|--------------------------------------------------------------------------
| Avatar Customizer
|--------------------------------------------------------------------------
| بيعدّل نفس "بروفايل الأفاتار" اللي بيستخدمه تطبيق الموبايل:
| الجسم (راجل/ست)، الطول والوزن والمقاسات بالسنتيمتر، شكل الجسم،
| لون البشرة والشعر. الحفظ بيروح للسيرفر (PUT /api/customer/avatar)
| فيظهر نفس الشكل على الويب والموبايل.
|--------------------------------------------------------------------------
*/

// same palettes as the app (AvatarProfile.cs)
const SKIN_TONES = ["#ffe0bd", "#f5d0b0", "#e8b895", "#c68642", "#8d5524", "#4a2c17"];
const HAIR_COLORS = ["#1c1c1c", "#2b1b12", "#4a2f1c", "#7a4a24", "#c9a227", "#8b0000", "#e5e5e5"];

const HAIR_LABELS = {
    get short02() { return t("قصير 1"); },
    get short01() { return t("قصير 2"); },
    get ponytail01() { return t("ديل حصان"); },
    get long01() { return t("طويل"); },
    get bob01() { return t("بوب"); },
    get none() { return t("بدون"); },
};

const SHAPE_SLIDERS = [
    ["muscle", "العضلات"],
    ["shoulders", "الأكتاف"],
    ["belly", "البطن"],
    ["arms", "الذراعين"],
    ["thighs", "الفخذين"],
    ["buttocks", "الأرداف"],
    ["hipShape", "عرض الحوض"],
];

function Turntable({ children }) {
    const group = useRef();
    useFrame((_, delta) => {
        if (group.current) group.current.rotation.y += delta * 0.5;
    });
    return <group ref={group}>{children}</group>;
}

function Placeholder() {
    return (
        <mesh position={[0, 0.9, 0]}>
            <capsuleGeometry args={[0.3, 1.1, 8, 16]} />
            <meshStandardMaterial color="#7c3cff" />
        </mesh>
    );
}

const label = { fontSize: "13px", fontWeight: "bold", color: "#e5e7eb" };
const section = { display: "flex", flexDirection: "column", gap: "10px" };
const chip = (active) => ({
    padding: "8px 14px",
    borderRadius: "999px",
    border: active ? "2px solid #a78bfa" : "1px solid rgba(255,255,255,0.25)",
    background: active ? "rgba(124,60,255,0.35)" : "transparent",
    color: "#fff",
    cursor: "pointer",
    fontSize: "13px",
});

function Swatches({ colors, value, onChange }) {
    return (
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button type="button" onClick={() => onChange("")} style={chip(!value)}>
                {t("الأصلي")}
            </button>
            {colors.map((c) => (
                <button
                    key={c}
                    type="button"
                    aria-label={c}
                    onClick={() => onChange(c)}
                    style={{
                        width: 32,
                        height: 32,
                        borderRadius: "50%",
                        background: c,
                        cursor: "pointer",
                        border: value === c ? "3px solid #a78bfa" : "2px solid rgba(255,255,255,0.3)",
                    }}
                />
            ))}
        </div>
    );
}

function NumberRow({ name, text, unit, min, max, value, onChange, optional }) {
    return (
        <div>
            <div style={{ display: "flex", justifyContent: "space-between", ...label }}>
                <span>{text}</span>
                <span style={{ color: "#9ca3af", fontSize: "12px" }}>
                    {optional && !value ? t("تلقائي") : `${value} ${unit}`}
                </span>
            </div>
            <input
                type="range"
                name={name}
                min={optional ? 0 : min}
                max={max}
                step={1}
                value={value || (optional ? 0 : min)}
                onChange={(e) => {
                    const v = Number(e.target.value);
                    onChange(optional && v < min ? 0 : v);
                }}
                style={{ width: "100%", accentColor: "#7c3cff" }}
            />
        </div>
    );
}

export default function AvatarCustomizer({
    initialProfile,
    onConfirm,
    onCancel,
    saving,
    title = t("شكل شخصيتك"),
    subtitle = t("نفس الشخصية بتظهر في المول على الويب وعلى تطبيق الموبايل"),
    confirmLabel = t("حفظ ودخول المول"),
    cancelLabel = t("إلغاء"),
    notice = "",
}) {
    const [profile, setProfile] = useState(() => ({
        ...defaultProfile(initialProfile?.bodyType || "male"),
        ...(initialProfile || {}),
    }));
    const { status, assets, measure } = useAvatarAssets(profile.bodyType);
    const female = profile.bodyType === "female";

    const set = (key, value) => setProfile((p) => ({ ...p, [key]: value, source: "manual" }));

    const switchBody = (bodyType) => {
        if (bodyType === profile.bodyType) return;
        const d = defaultProfile(bodyType);
        // a new body starts from its own defaults; colours carry over
        setProfile((p) => ({
            ...p,
            bodyType,
            heightCm: d.heightCm,
            weightKg: d.weightKg,
            chestCm: 0,
            waistCm: 0,
            hipsCm: 0,
            cup: 0,
            hairStyle: "",
            outfit: "",
            shoes: "",
            source: "manual",
        }));
    };

    const hairOptions = HAIR_STYLES[female ? "female" : "male"];

    return (
        <div
            dir={dir()}
            style={{
                position: "absolute",
                inset: 0,
                zIndex: 500,
                background: "rgba(10,12,18,0.97)",
                display: "flex",
                flexDirection: "column",
                color: "#fff",
            }}
        >
            <div style={{ textAlign: "center", padding: "16px 10px 6px" }}>
                <h2 style={{ margin: 0, fontSize: "22px" }}>{title}</h2>
                <p style={{ margin: "4px 0 0", color: "#9ca3af", fontSize: "13px" }}>
                    {subtitle}
                </p>
            </div>

            <div style={{ height: "320px", flexShrink: 0 }}>
                <Canvas camera={{ position: [0, 1.1, 3.2], fov: 35 }}>
                    <ambientLight intensity={0.9} />
                    <directionalLight position={[3, 5, 3]} intensity={1.2} />
                    <directionalLight position={[-3, 2, -2]} intensity={0.4} />

                    <Turntable>
                        {status === "ready" ? (
                            <AvatarPartBoundary label="body" fallback={<Placeholder />}>
                                <Suspense fallback={<Placeholder />}>
                                    <XCityAvatarModel profile={profile} assets={assets} measure={measure} />
                                </Suspense>
                            </AvatarPartBoundary>
                        ) : (
                            <Placeholder />
                        )}
                    </Turntable>

                    <OrbitControls enablePan={false} minDistance={1.2} maxDistance={5} target={[0, 0.95, 0]} />
                </Canvas>
                {status === "unavailable" && (
                    <p style={{ textAlign: "center", color: "#fbbf24", fontSize: "12px", marginTop: "-28px" }}>
                        {t("معاينة الـ 3D مش متاحة لسه على السيرفر، الإعدادات هتتحفظ برضه")}
                    </p>
                )}
            </div>

            <div
                style={{
                    flex: 1,
                    overflowY: "auto",
                    padding: "20px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "22px",
                }}
            >
                <div style={section}>
                    <span style={label}>{t("الجسم")}</span>
                    <div style={{ display: "flex", gap: "8px" }}>
                        <button type="button" style={chip(!female)} onClick={() => switchBody("male")}>
                            {t("راجل")}
                        </button>
                        <button type="button" style={chip(female)} onClick={() => switchBody("female")}>
                            {t("ست")}
                        </button>
                    </div>
                </div>

                <div style={section}>
                    <NumberRow name="heightCm" text={t("الطول")} unit={t("سم")} min={140} max={210} value={profile.heightCm} onChange={(v) => set("heightCm", v)} />
                    <NumberRow name="weightKg" text={t("الوزن")} unit={t("كجم")} min={35} max={200} value={profile.weightKg} onChange={(v) => set("weightKg", v)} />
                    <NumberRow name="chestCm" text={female ? t("محيط الصدر (البست)") : t("محيط الصدر")} unit={t("سم")} min={60} max={170} value={profile.chestCm} onChange={(v) => set("chestCm", v)} optional />
                    <NumberRow name="waistCm" text={t("محيط الوسط")} unit={t("سم")} min={50} max={170} value={profile.waistCm} onChange={(v) => set("waistCm", v)} optional />
                    <NumberRow name="hipsCm" text={t("محيط الأرداف")} unit={t("سم")} min={60} max={170} value={profile.hipsCm} onChange={(v) => set("hipsCm", v)} optional />
                </div>

                <div style={section}>
                    <span style={label}>{t("شكل الجسم")}</span>
                    {[...SHAPE_SLIDERS, ...(female ? [["cup", t("حجم الصدر")]] : [])].map(([key, text]) => (
                        <div key={key}>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", color: "#d1d5db" }}>
                                <span>{t(text)}</span>
                                <span style={{ color: "#9ca3af", fontSize: "12px" }}>{(profile[key] || 0).toFixed(2)}</span>
                            </div>
                            <input
                                type="range"
                                min={-1}
                                max={1}
                                step={0.05}
                                value={profile[key] || 0}
                                onChange={(e) => set(key, Number(e.target.value))}
                                style={{ width: "100%", accentColor: "#7c3cff" }}
                            />
                        </div>
                    ))}
                </div>

                <div style={section}>
                    <span style={label}>{t("لون البشرة")}</span>
                    <Swatches colors={SKIN_TONES} value={profile.skinColor} onChange={(c) => set("skinColor", c)} />
                </div>

                <div style={section}>
                    <span style={label}>{t("الشعر")}</span>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                        {hairOptions.map((h, i) => {
                            const active = (profile.hairStyle || hairOptions[0]) === h || (!profile.hairStyle && i === 0);
                            return (
                                <button key={h} type="button" style={chip(active)} onClick={() => set("hairStyle", h)}>
                                    {HAIR_LABELS[h] || h}
                                </button>
                            );
                        })}
                    </div>
                    <Swatches colors={HAIR_COLORS} value={profile.hairColor} onChange={(c) => set("hairColor", c)} />
                </div>
            </div>

            {notice && (
                <p role="alert" style={{ margin: 0, padding: "12px 20px", background: "rgba(239,68,68,0.15)", color: "#fca5a5", fontSize: "13px", lineHeight: 1.7 }}>
                    {notice}
                </p>
            )}

            <div style={{ display: "flex", gap: "12px", padding: "16px 20px", borderTop: "1px solid rgba(255,255,255,0.1)" }}>
                {onCancel && (
                    <button
                        type="button"
                        onClick={onCancel}
                        style={{
                            flex: 1,
                            padding: "14px",
                            borderRadius: "10px",
                            border: "1px solid rgba(255,255,255,0.25)",
                            background: "transparent",
                            color: "#fff",
                            fontWeight: "bold",
                            cursor: "pointer",
                        }}
                    >
                        {cancelLabel}
                    </button>
                )}

                <button
                    type="button"
                    disabled={saving}
                    onClick={() => onConfirm(profile)}
                    style={{
                        flex: 2,
                        padding: "14px",
                        borderRadius: "10px",
                        border: "none",
                        background: "#7c3cff",
                        color: "#fff",
                        fontWeight: "bold",
                        cursor: saving ? "wait" : "pointer",
                        boxShadow: "0 0 15px rgba(124,60,255,0.5)",
                    }}
                >
                    {saving ? t("جاري الحفظ...") : confirmLabel}
                </button>
            </div>
        </div>
    );
}
