import { useState } from "react";
import { dir, t } from "../../i18n";

/**
 * The visitor reached the mall's main door from the inside. A customer signs out by
 * leaving, a vendor goes back to the dashboard (its logout button is there).
 */
export default function ExitDoor({ kind, onLeave, onStay }) {
    const [leaving, setLeaving] = useState(false);
    const text = {
        customer: { title: t("الخروج من المول"), body: t("الخروج من باب المول هيسجّل خروجك من حسابك."), yes: t("تسجيل الخروج") },
        vendor: { title: t("الخروج من المول"), body: t("هترجع للوحة تحكم البائع."), yes: t("لوحة التحكم") },
        guest: { title: t("الخروج من المول"), body: t("هترجع للصفحة الرئيسية."), yes: t("خروج") },
    }[kind];

    const button = {
        flex: 1,
        padding: "13px 18px",
        borderRadius: "10px",
        color: "#fff",
        fontWeight: "bold",
        fontSize: "15px",
        cursor: "pointer",
    };

    return (
        <div style={{ position: "absolute", inset: 0, zIndex: 400, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" }}>
            <div role="dialog" aria-modal="true" aria-label={text.title} dir={dir()} style={{ width: "min(380px, 100%)", boxSizing: "border-box", padding: "24px", borderRadius: "18px", background: "#151b2b", border: "1px solid rgba(124,60,255,0.6)", color: "#fff", textAlign: "center", fontFamily: "Arial, sans-serif" }}>
                <h2 style={{ margin: "0 0 10px", fontSize: "21px" }}>{text.title}</h2>
                <p style={{ margin: "0 0 20px", color: "#cbd5e1", lineHeight: 1.7 }}>{text.body}</p>
                <div style={{ display: "flex", gap: "10px" }}>
                    <button
                        type="button"
                        disabled={leaving}
                        onClick={() => {
                            setLeaving(true);
                            onLeave();
                        }}
                        style={{ ...button, border: 0, background: leaving ? "#555" : "#7c3cff" }}
                    >
                        {leaving ? t("جاري الخروج...") : text.yes}
                    </button>
                    <button type="button" autoFocus disabled={leaving} onClick={onStay} style={{ ...button, border: "1px solid rgba(255,255,255,0.25)", background: "transparent" }}>
                        {t("البقاء في المول")}
                    </button>
                </div>
            </div>
        </div>
    );
}
