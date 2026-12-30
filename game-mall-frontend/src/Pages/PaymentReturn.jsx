import { useSearchParams } from "react-router-dom";
import { dir, t } from "../i18n";
import LangSwitch from "../i18n/LangSwitch";
import "../Componant/Auth/PasswordForms.css";
import "./auth/Login.css";

/*
 * Paymob brings the browser back to /vendor with the result in the address, for rent, adverts
 * and orders (the app's orders too, so there may be nobody signed in here).
 * It is shown only as Paymob's answer: what opens the store is the message from Paymob to our
 * server, never this address.
 */
export default function PaymentReturn({ children }) {
    const [params, setParams] = useSearchParams();
    const success = params.get("success");
    if (success === null || !params.get("id")) return children;

    const paid = success === "true";
    const waiting = !paid && params.get("pending") === "true";
    const reference = params.get("merchant_order_id") || "";
    const forVendor = /^(RENT|AD)-/.test(reference);

    const next = reference.startsWith("RENT-")
        ? t("سيفتح محلك خلال لحظات من تأكيد البنك، وسيصلك إشعار.")
        : reference.startsWith("AD-")
            ? t("سيبدأ اشتراكك الإعلاني خلال لحظات من تأكيد البنك، ثم يمكنك إضافة إعلانك.")
            : t("سيظهر الطلب مدفوعًا في صفحة طلباتك خلال لحظات. يمكنك الرجوع إلى التطبيق.");

    return (
        <div className="login-page" style={{ display: "grid", placeItems: "center", padding: 16 }}>
            <div className="pw-card" dir={dir()} style={{ position: "relative", zIndex: 5 }} role="status">
                <LangSwitch both />
                <h2>{paid ? t("✅ تم الدفع") : waiting ? t("⏳ الدفع قيد التأكيد") : t("❌ لم يتم الدفع")}</h2>
                {paid || waiting ? (
                    <>
                        <p>{next}</p>
                        <p>{t("لا تدفع مرة أخرى. لو لم يتغير شيء بعد عدة دقائق، تواصل مع إدارة المول واذكر الرقم التالي.")}</p>
                    </>
                ) : (
                    <p>{t("رفض البنك أو Paymob العملية، ولم يتغير شيء في طلبك. يمكنك المحاولة مرة أخرى أو استخدام بطاقة أخرى.")}</p>
                )}
                <p>{t("رقم العملية:")} <bdi>{params.get("id")}</bdi></p>
                {forVendor && (
                    <div className="pw-row">
                        <button type="button" className="pw-main" onClick={() => setParams({}, { replace: true })}>{t("الرجوع إلى لوحة التاجر")}</button>
                    </div>
                )}
            </div>
        </div>
    );
}
