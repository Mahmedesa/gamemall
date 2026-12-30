import { useCallback, useEffect, useState } from "react";

import { API_BASE_URL, assetUrl } from "../../avatar/config";
import { TRYON_STATUS, TRYON_TYPES, TRYON_TYPE_LABEL } from "../../avatar/tryonTypes";
import { dir, pick, t } from "../../i18n";

/*
|--------------------------------------------------------------------------
| تجربة 3D + جدول المقاسات لمنتج واحد (لوحة البائع)
|--------------------------------------------------------------------------
| - حالة الـ 3D (في الانتظار / جاري / مراجعة / جاهز / فشل)
| - مراجعة الموديل: صورتين معاينة (راجل/ست) + موافقة أو رفض
| - إعادة البناء مع اختيار نوع القطعة
| - جدول مقاسات اختياري بالسنتيمتر (الصدر / الوسط / الأرداف / الطول)
|--------------------------------------------------------------------------
*/

async function call(url, token, options = {}) {
    const response = await fetch(`${API_BASE_URL}${url}`, {
        ...options,
        headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(options.body ? { "Content-Type": "application/json" } : {}),
            ...options.headers,
        },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success === false) {
        throw new Error(result.message || t("Request failed ({0})", response.status));
    }
    return result.data;
}

const box = { background: "#151522", border: "1px solid #34344a", borderRadius: 10, padding: 16 };
const btn = (bg, border = bg) => ({
    padding: "9px 14px",
    borderRadius: 7,
    border: `1px solid ${border}`,
    background: bg,
    color: "#fff",
    cursor: "pointer",
    fontWeight: "bold",
});
const cell = { width: "100%", boxSizing: "border-box", padding: 7, borderRadius: 6, border: "1px solid #34344a", background: "#0b0b14", color: "#fff" };
const EMPTY_ROW = { size_label: "", chest_cm: "", waist_cm: "", hips_cm: "", length_cm: "", age_from: "", age_to: "", weight_from: "", weight_to: "" };
const CM_FIELDS = [
    ["chest_cm", "الصدر"],
    ["waist_cm", "الوسط"],
    ["hips_cm", "الأرداف"],
    ["length_cm", "الطول"],
];
const FIT_FIELDS = [
    ["age_from", "العمر من", 0, 120, 1],
    ["age_to", "العمر إلى", 0, 120, 1],
    ["weight_from", "الوزن من", 1, 300, 0.5],
    ["weight_to", "الوزن إلى", 1, 300, 0.5],
];
const number = (value) => (value === "" || value == null ? null : Number(value));

export default function ProductTryOnManager({ product, token, onClose, onChanged }) {
    const productId = product.product_id;
    const [status, setStatus] = useState(null);
    const [type, setType] = useState("auto");
    const [note, setNote] = useState("");
    const [rows, setRows] = useState([]);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const applyStatus = useCallback((s) => {
        setStatus(s);
        setType(s.tryon_type_manual ? s.tryon_type || "none" : "auto");
    }, []);

    const loadStatus = useCallback(
        () =>
            call(`/api/vendor/products/tryon/status?product_id=${productId}`, token)
                .then(applyStatus)
                .catch((e) => setError(e.message)),
        [productId, token, applyStatus]
    );

    useEffect(() => {
        let alive = true;
        call(`/api/vendor/products/tryon/status?product_id=${productId}`, token)
            .then((s) => alive && applyStatus(s))
            .catch((e) => alive && setError(e.message));
        call(`/api/products/size-chart?product_id=${productId}`, token)
            .then((data) => alive && setRows((data || []).map((r) => ({ ...EMPTY_ROW, ...r, variant_id: r.variant_id ?? "" }))))
            .catch(() => alive && setRows([]));
        return () => {
            alive = false;
        };
    }, [productId, token, applyStatus]);

    // refresh while a build is waiting or running
    useEffect(() => {
        if (!["queued", "running"].includes(status?.tryon_status)) return undefined;
        const timer = setInterval(loadStatus, 15000);
        return () => clearInterval(timer);
    }, [status?.tryon_status, loadStatus]);

    const run = async (key, fn, done) => {
        setBusy(key);
        setError("");
        setMessage("");
        try {
            await fn();
            if (done) setMessage(done);
            onChanged?.();
        } catch (e) {
            setError(e.message);
        } finally {
            setBusy("");
        }
    };

    const rebuild = () =>
        run("rebuild", async () => {
            setStatus(await call("/api/vendor/products/tryon/rebuild", token, {
                method: "POST",
                body: JSON.stringify({ product_id: productId, tryon_type: type }),
            }));
        }, t("تم إرسال المنتج لبناء الـ 3D"));

    const review = (approve) =>
        run(approve ? "approve" : "reject", async () => {
            setStatus(await call("/api/vendor/products/tryon/approve", token, {
                method: "POST",
                body: JSON.stringify({ product_id: productId, approve, note }),
            }));
        }, approve ? t("تمت الموافقة: العملاء يقدروا يجربوه دلوقتي") : t("تم الرفض"));

    const saveChart = () =>
        run("chart", async () => {
            const clean = rows
                .filter((r) => String(r.size_label).trim() !== "")
                .map((r, i) => ({
                    size_label: String(r.size_label).trim(),
                    variant_id: r.variant_id === "" ? null : r.variant_id,
                    ...Object.fromEntries([...CM_FIELDS, ...FIT_FIELDS].map(([key]) => [key, number(r[key])])),
                    sort_order: i,
                }));
            const saved = await call("/api/vendor/products/size-chart/save", token, {
                method: "POST",
                body: JSON.stringify({ product_id: productId, rows: clean }),
            });
            setRows((saved || []).map((r) => ({ ...EMPTY_ROW, ...r, variant_id: r.variant_id ?? "" })));
        }, t("تم حفظ جدول المقاسات"));

    const setCell = (i, key, value) =>
        setRows((old) => old.map((r, j) => (j === i ? { ...r, [key]: value } : r)));

    const st = TRYON_STATUS[status?.tryon_status || "none"] || TRYON_STATUS.none;

    return (
        <div
            role="presentation"
            onClick={onClose}
            style={{ position: "fixed", inset: 0, zIndex: 1200, background: "#000c", display: "grid", placeItems: "center", padding: 16 }}
        >
            <div
                dir={dir()}
                role="dialog"
                aria-label={t("3D try-on and size chart")}
                onClick={(e) => e.stopPropagation()}
                style={{ width: "min(760px, 100%)", maxHeight: "92vh", overflowY: "auto", background: "#0f0f1a", color: "#fff", borderRadius: 12, padding: 20, display: "flex", flexDirection: "column", gap: 16 }}
            >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <h2 style={{ margin: 0, fontSize: 20 }}>{t("تجربة 3D والمقاسات: {0}", pick(product.product_name_ar, product.product_name_en))}</h2>
                    <button type="button" onClick={onClose} style={btn("transparent", "#34344a")}>✕</button>
                </div>

                {error && <div style={{ color: "#f87171" }}>{error}</div>}
                {message && <div style={{ color: "#34d399" }}>{message}</div>}

                <section style={box}>
                    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                        <strong>{t("حالة الـ 3D:")}</strong>
                        <span style={{ color: st.color, fontWeight: "bold" }}>{st.text}</span>
                        {status?.tryon_type && <span style={{ color: "#a1a1aa" }}>({t(TRYON_TYPE_LABEL[status.tryon_type] || status.tryon_type)})</span>}
                        {status?.tryon_version > 0 && <span style={{ color: "#71717a" }}>v{status.tryon_version}</span>}
                    </div>
                    {status?.tryon_error && (
                        <p style={{ color: "#fca5a5", margin: "10px 0 0", fontSize: 13, overflowWrap: "anywhere" }}>{t("السبب: {0}", status.tryon_error)}</p>
                    )}

                    {status?.tryon_status === "review" && (
                        <div style={{ marginTop: 14 }}>
                            <p style={{ margin: "0 0 8px", color: "#d4d4d8" }}>
                                {t("راجع شكل القطعة على الجسمين قبل ما تظهر للعملاء:")}
                            </p>
                            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                                {["m", "f"].map((g) =>
                                    status[`preview_${g}`] ? (
                                        <figure key={g} style={{ margin: 0 }}>
                                            <img src={assetUrl(status[`preview_${g}`])} alt={g === "m" ? t("Male preview") : t("Female preview")} style={{ width: 200, height: 260, objectFit: "contain", background: "#fff", borderRadius: 8 }} />
                                            <figcaption style={{ textAlign: "center", fontSize: 12, color: "#a1a1aa" }}>{g === "m" ? t("راجل") : t("ست")}</figcaption>
                                        </figure>
                                    ) : null
                                )}
                                {!status.preview_m && !status.preview_f && <span style={{ color: "#a1a1aa" }}>{t("مفيش صور معاينة.")}</span>}
                            </div>
                            <input
                                placeholder={t("ملاحظة عند الرفض (اختياري)")}
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                style={{ ...cell, marginTop: 10 }}
                            />
                            <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
                                <button type="button" disabled={!!busy} onClick={() => review(true)} style={btn("#047857")}>{t("موافقة")}</button>
                                <button type="button" disabled={!!busy} onClick={() => review(false)} style={btn("#7f1d1d")}>{t("رفض")}</button>
                            </div>
                        </div>
                    )}

                    <div style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap", marginTop: 16 }}>
                        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                            {t("نوع القطعة")}
                            <select value={type} onChange={(e) => setType(e.target.value)} style={{ ...cell, width: 220, maxWidth: "100%" }}>
                                <option value="auto">
                                    {t("تلقائي من الاسم")}{status?.detected_type ? ` (${t(TRYON_TYPE_LABEL[status.detected_type] || status.detected_type)})` : ""}
                                </option>
                                {TRYON_TYPES.map(([value, label]) => (
                                    <option key={value} value={value}>{t(label)}</option>
                                ))}
                                <option value="none">{t("بدون تجربة 3D")}</option>
                            </select>
                        </label>
                        <button type="button" disabled={!!busy} onClick={rebuild} style={btn("#4c1d95", "#7c3aed")}>
                            {busy === "rebuild" ? "..." : t("إعادة بناء الـ 3D")}
                        </button>
                    </div>
                    <p style={{ margin: "12px 0 0", fontSize: 12, color: "#a1a1aa", lineHeight: 1.7 }}>
                        {t("للحصول على أفضل نتيجة: صورة لقطعة واحدة، من الأمام، على خلفية سادة، والقطعة كلها ظاهرة في الصورة. السماعات والكابات والنظارات محتاجة موديل 3D للقطعة نفسها.")}
                    </p>
                </section>

                <section style={box}>
                    <strong>{t("جدول المقاسات (اختياري)")}</strong>
                    <p style={{ margin: "6px 0 12px", fontSize: 12, color: "#a1a1aa" }}>
                        {t("مين يناسبه كل مقاس: مقاسات الجسم بالسنتيمتر، والعمر بالسنين، والوزن بالكيلو. العمر والوزن بيظهروا للعميل تحت المقاس. اكتب اللي تعرفه بس، ولو سبت الجدول فاضي بنستخدم الجدول القياسي.")}
                    </p>
                    <div style={{ overflowX: "auto" }}>
                        <div style={{ display: "grid", gridTemplateColumns: "80px repeat(8, 1fr) 36px", minWidth: 760, gap: 6, alignItems: "center", fontSize: 12 }}>
                            <span>{t("المقاس")}</span>
                            {[...CM_FIELDS, ...FIT_FIELDS].map(([, label]) => <span key={label}>{t(label)}</span>)}
                            <span />
                            {rows.map((row, i) => (
                                <div key={row.id || `new-${i}`} style={{ display: "contents" }}>
                                    <input aria-label={t("size")} value={row.size_label} maxLength={16} onChange={(e) => setCell(i, "size_label", e.target.value)} style={cell} />
                                    {CM_FIELDS.map(([key]) => (
                                        <input key={key} aria-label={key} type="number" min={10} max={300} step="0.5" value={row[key] ?? ""} onChange={(e) => setCell(i, key, e.target.value)} style={cell} />
                                    ))}
                                    {FIT_FIELDS.map(([key, label, min, max, step]) => (
                                        <input key={key} aria-label={t(label)} type="number" min={min} max={max} step={step} value={row[key] ?? ""} onChange={(e) => setCell(i, key, e.target.value)} style={cell} />
                                    ))}
                                    <button type="button" aria-label={t("remove size")} onClick={() => setRows((old) => old.filter((_, j) => j !== i))} style={btn("transparent", "#34344a")}>✕</button>
                                </div>
                            ))}
                        </div>
                    </div>
                    <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
                        <button type="button" onClick={() => setRows((old) => [...old, { ...EMPTY_ROW }])} style={btn("transparent", "#7c3aed")}>{t("+ مقاس")}</button>
                        <button type="button" disabled={!!busy} onClick={saveChart} style={btn("#4c1d95", "#7c3aed")}>
                            {busy === "chart" ? "..." : t("حفظ الجدول")}
                        </button>
                    </div>
                </section>
            </div>
        </div>
    );
}
