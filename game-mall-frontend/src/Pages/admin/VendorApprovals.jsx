import { useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { readApiError } from "../../Api/apiError";
import { blockVendor, listVendors, restoreVendor } from "../../Api/vendorApprovalApi";
import "./VendorApprovals.css";

const PER_PAGE = 20;

// All words of this page are here, in STATUS, TABS and DETAILS, ready for translation.
const TEXT = {
    title: "البائعون",
    hello: "مرحبًا",
    refresh: "تحديث",
    signOut: "تسجيل الخروج",
    tabsLabel: "حالة البائع",
    loading: "جاري التحميل...",
    empty: "لا يوجد بائعون هنا.",
    previous: "السابق",
    next: "التالي",
    pageOf: (page, pages) => `صفحة ${page} من ${pages}`,
    adminOnly: "هذه الصفحة لمديري المول فقط",
    adminOnlyMore: "هذا الحساب ليس له دور مدير، لذلك لا يمكنه عرض البائعين أو إيقافهم:",
    otherAccount: "تسجيل الخروج والدخول بحساب آخر",
    block: "إيقاف",
    restore: "إعادة التفعيل",
    confirmBlock: "تأكيد الإيقاف",
    confirmRestore: "تأكيد إعادة التفعيل",
    blockNote: "لن يستطيع البائع تسجيل الدخول. محلاته وإيجاراته تبقى كما هي.",
    restoreNote: (name) => `سيتمكن «${name}» من الدخول وطلب الإيجار والبيع. تأكيد؟`,
    reason: "سبب الإيقاف (للإدارة فقط، لا يظهر للبائع) *",
    reasonLength: "اكتب سبب الإيقاف (من 3 إلى 500 حرف)",
    blocked: (name) => `تم إيقاف «${name}».`,
    restored: (name) => `تمت إعادة تفعيل «${name}».`,
    saving: "جاري الحفظ...",
    cancel: "إلغاء",
    details: "التفاصيل",
    hideDetails: "إخفاء التفاصيل",
    lastReason: { suspended: "سبب الإيقاف:", rejected: "سبب الرفض:" },
    lastDecision: "آخر قرار",
    decidedBy: "بواسطة",
    bySystem: "النظام",
    decisions: {
        approve: "موافقة",
        reject: "رفض",
        block: "إيقاف",
        restore: "إعادة تفعيل",
        auto_active: "تفعيل تلقائي بعد إلغاء موافقة التسجيل",
    },
};

const STATUS = {
    pending: "غير مفعل",
    active: "نشط",
    rejected: "مرفوض",
    suspended: "موقوف",
    deleted: "محذوف",
};

const TABS = [
    ["all", "الكل"],
    ["active", "نشط"],
    ["suspended", "موقوف"],
    ["rejected", "مرفوض"],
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
| Vendor list, block and restore  (route: /admin/vendors)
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
    return <VendorList />;
}

function VendorList() {
    const { user, logout } = useAuth();
    const [status, setStatus] = useState("all");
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
                    <h1>{TEXT.adminOnly}</h1>
                    <p>
                        {TEXT.adminOnlyMore} <bdi>{user.username}</bdi>
                    </p>
                    <button type="button" onClick={signOut}>
                        {TEXT.otherAccount}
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
                        <h1>{TEXT.title}</h1>
                        <p>
                            {TEXT.hello} <bdi>{user.username}</bdi>
                        </p>
                    </div>
                    <div className="approvals-actions">
                        <button type="button" onClick={load}>
                            {TEXT.refresh}
                        </button>
                        <button type="button" onClick={signOut}>
                            {TEXT.signOut}
                        </button>
                    </div>
                </header>

                <nav aria-label={TEXT.tabsLabel}>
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
                    !error && <p className="approvals-empty">{TEXT.loading}</p>
                ) : data.vendors.length === 0 ? (
                    <p className="approvals-empty">{TEXT.empty}</p>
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
                            {TEXT.previous}
                        </button>
                        <span>{TEXT.pageOf(page, pages)}</span>
                        <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                            {TEXT.next}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

function VendorRow({ vendor, onDecided, onStale }) {
    const [open, setOpen] = useState(false);
    // null, "block" or "restore": the decision being confirmed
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
        if (step === "block" && (reasonLength < 3 || reasonLength > 500)) {
            setError(TEXT.reasonLength);
            return;
        }

        setBusy(true);
        setError("");
        try {
            if (step === "restore") await restoreVendor(vendor.vendor_id);
            else await blockVendor(vendor.vendor_id, reason.trim());
        } catch (err) {
            const problem = readApiError(err, "ar");
            setError(problem.fields.reason || problem.message);
            setBusy(false);
            // another admin decided first: show the vendor's real status
            if (problem.code === "STATUS_CONFLICT") onStale();
            return;
        }
        await onDecided(step === "restore" ? TEXT.restored(name) : TEXT.blocked(name));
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

            {TEXT.lastReason[vendor.status] && last?.reason && (
                <p className="approval-reason">
                    <strong>{TEXT.lastReason[vendor.status]}</strong> {last.reason}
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
                            <dt>{TEXT.lastDecision}</dt>
                            <dd>
                                {TEXT.decisions[last.decision] || last.decision} · {TEXT.decidedBy}{" "}
                                <bdi>{last.decided_by || TEXT.bySystem}</bdi> · <bdi>{last.decided_at}</bdi>
                            </dd>
                        </div>
                    )}
                </dl>
            )}

            {step ? (
                <form onSubmit={send} noValidate>
                    <p>{step === "restore" ? TEXT.restoreNote(name) : TEXT.blockNote}</p>
                    {step === "block" && (
                        <label>
                            {TEXT.reason}
                            <textarea autoFocus rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
                        </label>
                    )}
                    {error && (
                        <p className="approvals-error" role="alert">
                            {error}
                        </p>
                    )}
                    <div className="approvals-actions">
                        <button type="submit" className={step === "restore" ? "approve" : "reject"} disabled={busy}>
                            {busy ? TEXT.saving : step === "restore" ? TEXT.confirmRestore : TEXT.confirmBlock}
                        </button>
                        <button type="button" disabled={busy} onClick={() => choose(null)}>
                            {TEXT.cancel}
                        </button>
                    </div>
                </form>
            ) : (
                <div className="approvals-actions">
                    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
                        {open ? TEXT.hideDetails : TEXT.details}
                    </button>
                    {["suspended", "rejected", "pending"].includes(vendor.status) && (
                        <button type="button" className="approve" onClick={() => choose("restore")}>
                            {TEXT.restore}
                        </button>
                    )}
                    {vendor.status === "active" && (
                        <button type="button" className="reject" onClick={() => choose("block")}>
                            {TEXT.block}
                        </button>
                    )}
                </div>
            )}
        </li>
    );
}
