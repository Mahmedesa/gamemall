import { useEffect, useState } from "react";
import { isCardReady } from "../../Api/payment";
import { dir, t } from "../../i18n";
import "./PayBox.css";

/**
 * Everything a vendor should know before paying: what, how much, how, and what happens next.
 * While cards can't be used yet it says so instead of letting them try.
 */
export default function PayBox({ what, price, after, button, busyText, busy, disabled, error, onPay }) {
    const [ready, setReady] = useState(null);

    useEffect(() => {
        let alive = true;
        isCardReady().then((ok) => alive && setReady(ok));
        return () => { alive = false; };
    }, []);

    return (
        <div className="pay-box" dir={dir()}>
            <dl>
                <div><dt>{t("ماذا تدفع")}</dt><dd>{what}</dd></div>
                <div><dt>{t("المبلغ")}</dt><dd className="pay-price"><bdi>{price}</bdi></dd></div>
                <div><dt>{t("طريقة الدفع")}</dt><dd>{t("بطاقة بنكية عن طريق Paymob")}</dd></div>
            </dl>
            <ol>
                <li>{t("اضغط زر الدفع، وستفتح صفحة Paymob الآمنة. بيانات بطاقتك تكتبها هناك فقط، ولا تصل إلينا.")}</li>
                <li>{t("بعد الدفع ترجع إلى هنا ونعرض لك النتيجة.")}</li>
                <li>{after}</li>
            </ol>
            <p className="pay-note">{t("لو رفض البنك العملية فلن يتغير شيء، ويمكنك المحاولة مرة أخرى.")}</p>
            {ready === false && (
                <p className="pay-closed" role="status">{t("الدفع بالبطاقة لم يفتح بعد. ستدفع من هنا بمجرد فتحه، ولن يضيع شيء من بياناتك.")}</p>
            )}
            {error && <p className="pay-error" role="alert">{error}</p>}
            <button type="button" onClick={onPay} disabled={busy || disabled || ready !== true}>
                {busy ? busyText : button}
            </button>
        </div>
    );
}
