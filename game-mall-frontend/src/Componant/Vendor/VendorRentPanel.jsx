import { useEffect, useState } from "react";
import api from "../../Api/axios";
import { readApiError } from "../../Api/apiError";
import { getAvailableStores, requestRental } from "../../Api/rentalApi";
import PayBox from "../Payment/PayBox";
import "./VendorPanels.css";
import { dir, locale, t } from "../../i18n";

const RENTAL_STATUS = {
    get PENDING() { return t("في انتظار موافقة الإدارة"); },
    get APPROVED() { return t("تمت الموافقة، ادفع الإيجار ليفتح المحل"); },
    get ACTIVE() { return t("نشط"); },
    get REJECTED() { return t("مرفوض"); },
    get CANCELLED() { return t("ملغي"); },
    get SUSPENDED() { return t("موقوف"); },
    get EXPIRED() { return t("منتهي"); },
};

const errorText = (err) => (err.response ? readApiError(err).message : err.message);

/** Where a vendor gets a store: by renting a vacant one. */
export default function VendorRentPanel({ rentals, onRentalsChanged }) {
    const [vacant, setVacant] = useState(null);
    const [currencies, setCurrencies] = useState({});
    const [busy, setBusy] = useState(0);
    const [message, setMessage] = useState(null);
    const [payError, setPayError] = useState(null); // { rentalId, text }

    useEffect(() => {
        let alive = true;

        getAvailableStores()
            .then((r) => alive && setVacant(r.data?.data || []))
            .catch((err) => {
                if (!alive) return;
                setVacant([]);
                setMessage({ error: true, text: errorText(err) });
            });

        api.get("/api/currencies")
            .then((r) => {
                const list = Array.isArray(r.data?.data) ? r.data.data : [];
                if (alive) setCurrencies(Object.fromEntries(list.map((c) => [c.currency_type_id, c.currency_abbre])));
            })
            .catch(() => {}); // the price still shows, without its currency

        return () => {
            alive = false;
        };
    }, []);

    const waiting = new Set(
        rentals.filter((r) => ["PENDING", "APPROVED"].includes(r.rental_status)).map((r) => Number(r.store_id))
    );
    // Only stores with a price can be requested; the server refuses the others.
    const offers = (vacant || []).filter((s) => Number(s.monthly_rent) > 0);
    const names = Object.fromEntries((vacant || []).map((s) => [s.store_id, s.shop_name]));

    const rent = async (storeId) => {
        setBusy(storeId);
        setMessage(null);
        try {
            await requestRental(storeId);
            setMessage({ text: t("تم إرسال طلب الإيجار. تدفع بعد موافقة الإدارة عليه، وسيصلك إشعار.") });
            await onRentalsChanged();
        } catch (err) {
            setMessage({ error: true, text: errorText(err) });
        } finally {
            setBusy(0);
        }
    };

    const pay = async (rentalId) => {
        setBusy(-rentalId); // below zero: a payment, not a request for a store
        setMessage(null);
        setPayError(null);
        try {
            const r = await api.post("/api/vendor/rentals/paymob/start", { rental_id: rentalId });
            const url = r.data?.data?.checkout_url;
            if (!url) throw new Error(t("تعذر فتح صفحة الدفع. حاول مرة أخرى."));
            window.location.assign(url);
        } catch (err) {
            setPayError({ rentalId, text: errorText(err) });
            setBusy(0);
        }
    };

    return (
        <section id="vendor-rent" className="vendor-rent" dir={dir()}>
            {message && (
                <p className={message.error ? "vendor-panel-error" : "vendor-panel-ok"} role="status">
                    {message.text}
                </p>
            )}

            {rentals.length > 0 && (
                <>
                    <h2>{t("طلبات الإيجار")}</h2>
                    <ul className="vendor-rentals">
                        {rentals.map((r) => (
                            <li key={r.rental_id}>
                                <span>{names[r.store_id] || t("محل رقم {0}", r.store_id)}</span>
                                <span className={`rental-${String(r.rental_status).toLowerCase()}`}>
                                    {RENTAL_STATUS[r.rental_status] || r.rental_status}
                                </span>
                                {r.rental_status === "APPROVED" && (
                                    <PayBox
                                        what={t("إيجار {0} لمدة شهر", names[r.store_id] || t("محل رقم {0}", r.store_id))}
                                        price={`${Number(r.monthly_rent).toLocaleString(locale())} ${r.currency_abbre || ""}`}
                                        after={t("يبدأ عقدك ويفتح محلك من يوم الدفع، وسيصلك إشعار.")}
                                        button={t("ادفع الإيجار")}
                                        busyText={t("جاري فتح صفحة الدفع...")}
                                        busy={busy === -r.rental_id}
                                        disabled={busy !== 0}
                                        error={payError?.rentalId === r.rental_id ? payError.text : ""}
                                        onPay={() => pay(r.rental_id)}
                                    />
                                )}
                            </li>
                        ))}
                    </ul>
                </>
            )}

            <h2>{t("استأجر محلًا في المول")}</h2>
            <p className="vendor-panel-hint">{t("اختر محلًا وأرسل الطلب. تراجع إدارة المول كل طلب إيجار: تدفع ويفتح المحل بعد الموافقة فقط، ولا يوجد دفع الآن.")}</p>

            {vacant === null ? (
                <p className="vendor-panel-hint">{t("جاري تحميل المحلات المتاحة...")}</p>
            ) : offers.length === 0 ? (
                <p className="vendor-panel-hint">{t("لا توجد محلات متاحة للإيجار الآن.")}</p>
            ) : (
                <div className="vendor-vacant">
                    {offers.map((s) => {
                        const sent = waiting.has(Number(s.store_id));
                        return (
                            <article key={s.store_id}>
                                <h3>{s.shop_name || s.store_code || t("محل رقم {0}", s.store_id)}</h3>
                                <p>{t("الدور:")} {s.floor_num ?? "-"}</p>
                                <p>
                                    {t("الإيجار الشهري:")}{" "}
                                    <strong>
                                        <bdi>
                                            {Number(s.monthly_rent).toLocaleString(locale())} {currencies[s.rent_currency_type_id]}
                                        </bdi>
                                    </strong>
                                </p>
                                <button type="button" onClick={() => rent(s.store_id)} disabled={busy !== 0 || sent}>
                                    {sent ? t("تم إرسال الطلب") : busy === s.store_id ? t("جاري الإرسال...") : t("اطلب الإيجار")}
                                </button>
                            </article>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
