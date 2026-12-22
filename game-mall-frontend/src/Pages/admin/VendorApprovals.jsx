import { useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { readApiError } from "../../Api/apiError";
import { approveVendor, listVendors, rejectVendor } from "../../Api/vendorApprovalApi";
import "./VendorApprovals.css";

const PER_PAGE = 20;

const STATUS = {
    pending: "في الانتظار",
    active: "تمت الموافقة",
    rejected: "مرفوض",
    suspended: "موقوف",
    deleted: "محذوف",
};

const TABS = [
    ["pending", "في الانتظار"],
    ["active", "تمت الموافقة"],
    ["rejected", "مرفوض"],
    ["all", "الكل"],
];

const DETAILS = [
    ["username", "اسم المستخدم"],
    ["email", "البريد الإلكتروني"],
    ["phone", "الهاتف"],
    ["owner_name", "المالك"],
    ["trade_name", "الاسم التجاري"],
    ["activity_type_AR", "النشاط"],
    ["establishment_year", "سنة التأسيس"],
    ["employees", "عدد الموظفين"],
    ["capital", "رأس المال"],
    ["created_at", "تاريخ التسجيل"],
    ["about", "نبذة"],
];

/*
|--------------------------------------------------------------------------
| Vendor approvals  (route: /admin/vendors)
|--------------------------------------------------------------------------
| Shown to every "user" account; the server decides who is an admin and
| answers ADMIN_ONLY to the others (server/config/AdminRoles.php).
|--------------------------------------------------------------------------
*/
export default function VendorApprovals() {
    const { user, token } = useAuth();

    if (!token || !user) return <Navigate to="/login" replace />;
    if (user.account_type === "vendor") return <Navigate to="/vendor" replace />;
    if (user.account_type !== "user") return <Navigate to="/mall" replace />;
    return <Approvals />;
}

function Approvals() {
    const { user, logout } = useAuth();
    const [status, setStatus] = useState("pending");
    const [page, setPage] = useState(1);
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);
    const [message, setMessage] = useState(null);

    const load = useCallback(
        () =>
            listVendors(status, page, PER_PAGE)
                .then((r) => {
                    setData(r.data.data);
                    setError(null);
                })
                .catch((err) => setError(readApiError(err, "ar"))),
        [status, page]
    );

    useEffect(() => {
        load();
    }, [load]);

    const chooseTab = (next) => {
        setStatus(next);
        setPage(1);
        setData(null);
        setMessage(null);
    };

    const signOut = async () => {
        await logout();
        window.location.assign("/login");
    };

    if (error?.status === 401) return <Navigate to="/login" replace />;

    if (error?.code === "ADMIN_ONLY") {
        return (
            <div className="approvals-page" dir="rtl">
                <div className="approvals-refused" role="alert">
                    <h1>هذه الصفحة لمديري المول فقط</h1>
                    <p>
                        حسابك <bdi>{user.username}</bdi> ليس له دور مدير، لذلك لا يمكنه عرض طلبات البائعين أو الموافقة
                        عليها.
                    </p>
                    <button type="button" onClick={signOut}>
                        تسجيل الخروج والدخول بحساب آخر
                    </button>
                </div>
            </div>
        );
    }

    const pages = data ? Math.max(1, Math.ceil(data.total / PER_PAGE)) : 1;

    // The list changes after a decision; step back when it emptied the last page.
    const decided = async (text) => {
        setMessage(text);
        if (data?.vendors.length === 1 && page > 1 && status !== "all") setPage(page - 1);
        else await load();
    };

    return (
        <div className="approvals-page" dir="rtl">
            <div className="approvals-container">
                <header>
                    <div>
                        <h1>طلبات البائعين</h1>
                        <p>
                            مرحبًا <bdi>{user.username}</bdi>
                        </p>
                    </div>
                    <div className="approvals-actions">
                        <button type="button" onClick={load}>
                            تحديث
                        </button>
                        <button type="button" onClick={signOut}>
                            تسجيل الخروج
                        </button>
                    </div>
                </header>

                <nav aria-label="حالة الطلب">
                    {TABS.map(([value, label]) => (
                        <button key={value} type="button" aria-pressed={status === value} onClick={() => chooseTab(value)}>
                            {label}
                        </button>
                    ))}
                </nav>

                {message && (
                    <p className="approvals-ok" role="status">
                        {message}
                    </p>
                )}
                {error && (
                    <p className="approvals-error" role="alert">
                        {error.message}
                    </p>
                )}

                {!data ? (
                    !error && <p className="approvals-empty">جاري التحميل...</p>
                ) : data.vendors.length === 0 ? (
                    <p className="approvals-empty">لا يوجد بائعون هنا.</p>
                ) : (
                    <ul>
                        {data.vendors.map((vendor) => (
                            <VendorRow key={`${vendor.vendor_id}-${vendor.status}`} vendor={vendor} onDecided={decided} onStale={load} />
                        ))}
                    </ul>
                )}

                {data && pages > 1 && (
                    <div className="approvals-pages">
                        <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                            السابق
                        </button>
                        <span>
                            صفحة {page} من {pages}
                        </span>
                        <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                            التالي
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

function VendorRow({ vendor, onDecided, onStale }) {
    const [open, setOpen] = useState(false);
    // null, "approve" or "reject": the decision being confirmed
    const [step, setStep] = useState(null);
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const last = vendor.last_decision;
    const name = vendor.company_name || vendor.username;
    const reasonLength = [...reason.trim()].length;

    const choose = (next) => {
        setStep(next);
        setError("");
    };

    const send = async (e) => {
        e.preventDefault();
        if (step === "reject" && (reasonLength < 3 || reasonLength > 500)) {
            setError("اكتب سبب الرفض (من 3 إلى 500 حرف)");
            return;
        }

        setBusy(true);
        setError("");
        try {
            if (step === "approve") await approveVendor(vendor.vendor_id);
            else await rejectVendor(vendor.vendor_id, reason.trim());
        } catch (err) {
            const problem = readApiError(err, "ar");
            setError(problem.fields.reason || problem.message);
            setBusy(false);
            // another admin decided first: show the vendor's real status
            if (problem.code === "STATUS_CONFLICT") onStale();
            return;
        }
        await onDecided(step === "approve" ? `تمت الموافقة على «${name}».` : `تم رفض «${name}».`);
    };

    return (
        <li className="approval-row">
            <div className="approval-head">
                <div>
                    <h2>{name}</h2>
                    <p>
                        <bdi>{vendor.email}</bdi> · <bdi>{vendor.phone || "-"}</bdi>
                    </p>
                </div>
                <span className={`approval-status ${vendor.status}`}>{STATUS[vendor.status] || vendor.status}</span>
            </div>

            {vendor.status === "rejected" && last?.reason && (
                <p className="approval-reason">
                    <strong>سبب الرفض:</strong> {last.reason}
                </p>
            )}

            {open && (
                <dl>
                    {DETAILS.map(([key, label]) => (
                        <div key={key} className={key === "about" ? "wide" : undefined}>
                            <dt>{label}</dt>
                            <dd>
                                <bdi>{vendor[key] === null || vendor[key] === "" ? "-" : vendor[key]}</bdi>
                            </dd>
                        </div>
                    ))}
                    {last && (
                        <div className="wide">
                            <dt>آخر قرار</dt>
                            <dd>
                                {last.decision === "approve" ? "موافقة" : "رفض"} بواسطة <bdi>{last.decided_by || "-"}</bdi> في{" "}
                                <bdi>{last.decided_at}</bdi>
                            </dd>
                        </div>
                    )}
                </dl>
            )}

            {step ? (
                <form onSubmit={send} noValidate>
                    {step === "approve" ? (
                        <p>الموافقة تتيح لـ «{name}» استئجار محل والبيع. تأكيد؟</p>
                    ) : (
                        <label>
                            سبب الرفض (يظهر للبائع) *
                            <textarea autoFocus rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
                        </label>
                    )}
                    {error && (
                        <p className="approvals-error" role="alert">
                            {error}
                        </p>
                    )}
                    <div className="approvals-actions">
                        <button type="submit" className={step} disabled={busy}>
                            {busy ? "جاري الحفظ..." : step === "approve" ? "تأكيد الموافقة" : "تأكيد الرفض"}
                        </button>
                        <button type="button" disabled={busy} onClick={() => choose(null)}>
                            إلغاء
                        </button>
                    </div>
                </form>
            ) : (
                <div className="approvals-actions">
                    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
                        {open ? "إخفاء التفاصيل" : "التفاصيل"}
                    </button>
                    {["pending", "rejected"].includes(vendor.status) && (
                        <button type="button" className="approve" onClick={() => choose("approve")}>
                            موافقة
                        </button>
                    )}
                    {vendor.status === "pending" && (
                        <button type="button" className="reject" onClick={() => choose("reject")}>
                            رفض
                        </button>
                    )}
                </div>
            )}
        </li>
    );
}
