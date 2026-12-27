import { useState } from "react";
import "./VendorPanels.css";

/** Tells a rejected vendor why the account cannot rent or sell. */
export default function VendorApprovalCard({ reason, onCheck }) {
    const [checking, setChecking] = useState(false);
    const [failed, setFailed] = useState(false);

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
        <section className="vendor-approval rejected" dir="rtl" role="status">
            <h2>✕ لم تتم الموافقة على حسابك</h2>
            {reason && (
                <p className="vendor-approval-reason">
                    <strong>السبب:</strong> {reason}
                </p>
            )}
            <p>
                لا يمكنك استئجار محل أو إنشاؤه أو البيع بهذا الحساب. تواصل مع إدارة المول إذا كنت ترى أن هذا خطأ.
            </p>
            <button type="button" onClick={check} disabled={checking}>
                {checking ? "جاري التحقق..." : "تحقق مرة أخرى"}
            </button>
            {failed && <p className="vendor-panel-error">تعذر التحقق الآن. حاول مرة أخرى.</p>}
        </section>
    );
}
