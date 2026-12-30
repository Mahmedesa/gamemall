import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { readApiError } from "../../Api/apiError";
import { listPaymentsToCheck } from "../../Api/paymentReviewApi";
import "./VendorApprovals.css";
import { dir, pick, t } from "../../i18n";
import LangSwitch from "../../i18n/LangSwitch";

const PER_PAGE = 20;

const TABS = [
    ["all", "الكل"],
    ["order", "طلبات"],
    ["rent", "إيجارات"],
    ["advert", "إعلانات"],
];

const KINDS = { order: "طلب", rent: "إيجار", advert: "إعلان" };

/*
|--------------------------------------------------------------------------
| Payments that were taken but opened nothing  (route: /admin/payments)
|--------------------------------------------------------------------------
| Showing only: refunds are made in Paymob. The server decides who is an
| admin, the same as for the vendor list (server/config/AdminRoles.php).
|--------------------------------------------------------------------------
*/
export default function PaymentsToCheck() {
    const { user, token } = useAuth();

    if (!token || !user) return <Navigate to="/login" replace />;
    if (user.account_type === "vendor") return <Navigate to="/vendor" replace />;
    if (user.account_type !== "user") return <Navigate to="/mall" replace />;
    return <PaymentList />;
}

function PaymentList() {
    const { user, logout } = useAuth();
    const [kind, setKind] = useState("all");
    const [page, setPage] = useState(1);
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);

    const load = useCallback(
        () =>
            listPaymentsToCheck(kind, page, PER_PAGE)
                .then((r) => {
                    setData(r.data.data);
                    setError(null);
                })
                .catch((err) => setError(readApiError(err))),
        [kind, page]
    );

    useEffect(() => {
        load();
    }, [load]);

    const chooseTab = (next) => {
        if (next === kind) return;
        setKind(next);
        setPage(1);
        setData(null);
    };

    const signOut = async () => {
        await logout();
        window.location.assign("/login");
    };

    if (error?.status === 401) return <Navigate to="/login" replace />;

    if (error?.code === "ADMIN_ONLY") {
        return (
            <div className="approvals-page" dir={dir()}>
                <div className="approvals-refused" role="alert">
                    <h1>{t("هذه الصفحة لمديري المول فقط")}</h1>
                    <p>
                        {t("هذا الحساب ليس له دور مدير:")} <bdi>{user.username}</bdi>
                    </p>
                    <button type="button" onClick={signOut}>
                        {t("تسجيل الخروج والدخول بحساب آخر")}
                    </button>
                    <LangSwitch />
                </div>
            </div>
        );
    }

    const pages = data ? Math.max(1, Math.ceil(data.total / PER_PAGE)) : 1;

    return (
        <div className="approvals-page" dir={dir()}>
            <div className="approvals-container">
                <header>
                    <div>
                        <h1>{t("مدفوعات تحتاج إلى مراجعة")}</h1>
                        <p>
                            {t("مرحبًا")} <bdi>{user.username}</bdi>
                        </p>
                    </div>
                    <div className="approvals-actions">
                        <LangSwitch />
                        <Link className="approvals-link" to="/admin/vendors">
                            {t("البائعون")}
                        </Link>
                        <button type="button" onClick={load}>
                            {t("تحديث")}
                        </button>
                        <button type="button" onClick={signOut}>
                            {t("تسجيل الخروج")}
                        </button>
                    </div>
                </header>

                <p className="approvals-note">
                    {t("تم دفع هذه المبالغ دون أن يُفتح أي شيء مقابلها. هذه الصفحة للعرض فقط: رد المبلغ يتم من حسابكم في Paymob، ويبقى السجل هنا بعد ردّه.")}
                </p>

                <nav aria-label={t("نوع الدفعة")}>
                    {TABS.map(([value, label]) => (
                        <button key={value} type="button" aria-pressed={kind === value} onClick={() => chooseTab(value)}>
                            {t(label)}
                        </button>
                    ))}
                </nav>

                {error && (
                    <p className="approvals-error" role="alert">
                        {error.message}
                    </p>
                )}

                {!data ? (
                    !error && <p className="approvals-empty">{t("جاري التحميل...")}</p>
                ) : data.payments.length === 0 ? (
                    <p className="approvals-empty">{t("لا توجد مدفوعات تحتاج إلى مراجعة.")}</p>
                ) : (
                    <ul>
                        {data.payments.map((payment) => (
                            <PaymentRow key={payment.id} payment={payment} />
                        ))}
                    </ul>
                )}

                {data && pages > 1 && (
                    <div className="approvals-pages">
                        <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                            {t("السابق")}
                        </button>
                        <span>{t("صفحة {0} من {1}", page, pages)}</span>
                        <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                            {t("التالي")}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

function PaymentRow({ payment }) {
    const details = [
        [payment.kind === "order" ? "العميل" : "البائع", payment.payer],
        ["المحل", payment.store],
        ["التاريخ", payment.created_at],
        ["المرجع لدينا", payment.reference],
        ["رقم العملية في Paymob", payment.paymob_transaction_id],
    ];

    return (
        <li className="approval-row">
            <div className="approval-head">
                <h2>
                    <bdi>
                        {payment.amount} {payment.currency}
                    </bdi>
                </h2>
                <span className="approval-status">{KINDS[payment.kind] ? t(KINDS[payment.kind]) : payment.kind}</span>
            </div>
            <p className="approval-reason">{pick(payment.reason_AR, payment.reason_EN)}</p>
            <dl className="payment-details">
                {details.map(([label, value]) => (
                    <div key={label}>
                        <dt>{t(label)}</dt>
                        <dd>
                            <bdi>{value || "-"}</bdi>
                        </dd>
                    </div>
                ))}
            </dl>
        </li>
    );
}
