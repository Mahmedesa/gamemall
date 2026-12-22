import { useState } from "react";
import "./VendorPanels.css";

/** Tells a vendor who is not approved where the account stands. */
export default function VendorApprovalCard({ status, reason, onCheck }) {
    const [checking, setChecking] = useState(false);
    const [failed, setFailed] = useState(false);
    const rejected = status === "rejected";

    const check = async () => {
        setChecking(true);
        setFailed(false);
        try {
            await onCheck();
        } catch {
            setFailed(true);
        } finally {
            setChecking(false);
        }
    };

    return (
        <section className={`vendor-approval ${status}`} dir="rtl" role="status">
            <h2>{rejected ? "✕ لم تتم الموافقة على حسابك" : "⏳ حسابك في انتظار موافقة الإدارة"}</h2>
            {rejected && reason && (
                <p className="vendor-approval-reason">
                    <strong>السبب:</strong> {reason}
                </p>
            )}
            <p>
                {rejected
                    ? "لا يمكنك استئجار محل أو إنشاؤه أو البيع بهذا الحساب. تواصل مع إدارة المول إذا كنت ترى أن هذا خطأ."
                    : "يمكنك تصفح اللوحة الآن. استئجار محل وإضافة المنتجات والبيع يفتح بعد موافقة الإدارة."}
            </p>
            <button type="button" onClick={check} disabled={checking}>
                {checking ? "جاري التحقق..." : "تحقق مرة أخرى"}
            </button>
            {failed && <p className="vendor-panel-error">تعذر التحقق الآن. حاول مرة أخرى.</p>}
        </section>
    );
}
