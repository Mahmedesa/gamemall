import { useEffect, useState } from "react";
import api from "../../Api/axios";
import { readApiError } from "../../Api/apiError";
import { getAvailableStores, requestRental } from "../../Api/rentalApi";
import "./VendorPanels.css";
import { dir, locale, t } from "../../i18n";

const RENTAL_STATUS = {
    get PENDING() { return t("في انتظار موافقة الإدارة"); },
    get APPROVED() { return t("تمت الموافقة، ادفع من الإشعارات 🔔"); },
    get ACTIVE() { return t("نشط"); },
    get REJECTED() { return t("مرفوض"); },
    get CANCELLED() { return t("ملغي"); },
    get SUSPENDED() { return t("موقوف"); },
    get EXPIRED() { return t("منتهي"); },
};

const errorText = (err) => (err.response ? readApiError(err).message : err.message);

/** Where a vendor gets a store: rent a vacant one, or create one. */
export default function VendorRentPanel({ rentals, onRentalsChanged, onStoresChanged }) {
    const [vacant, setVacant] = useState(null);
    const [currencies, setCurrencies] = useState({});
    const [busy, setBusy] = useState(0);
    const [message, setMessage] = useState(null);
    const [store, setStore] = useState({ shop_name: "", floor_num: "1", shop_specializes: "" });
    const [creating, setCreating] = useState(false);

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

    const create = async (e) => {
        e.preventDefault();
        setCreating(true);
        setMessage(null);
        try {
            await api.post("/api/vendor/stores", {
                shop_name: store.shop_name.trim(),
                floor_num: Number(store.floor_num),
                shop_specializes: store.shop_specializes.trim() || null,
            });
            setStore({ shop_name: "", floor_num: "1", shop_specializes: "" });
            setMessage({ text: t("تم إنشاء المحل.") });
            await onStoresChanged();
        } catch (err) {
            setMessage({ error: true, text: errorText(err) });
        } finally {
            setCreating(false);
        }
    };

    return (
        <section className="vendor-rent" dir={dir()}>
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
                                <button type="button" onClick={() => rent(s.store_id)} disabled={busy > 0 || sent}>
                                    {sent ? t("تم إرسال الطلب") : busy === s.store_id ? t("جاري الإرسال...") : t("اطلب الإيجار")}
                                </button>
                            </article>
                        );
                    })}
                </div>
            )}

            <h2>{t("أو أنشئ محلًا جديدًا")}</h2>
            <form className="vendor-create" onSubmit={create}>
                <label>
                    {t("اسم المحل")}
                    <input required maxLength={500} value={store.shop_name} onChange={(e) => setStore({ ...store, shop_name: e.target.value })} />
                </label>
                <label>
                    {t("الدور")}
                    <select value={store.floor_num} onChange={(e) => setStore({ ...store, floor_num: e.target.value })}>
                        <option value="1">1</option>
                        <option value="2">2</option>
                    </select>
                </label>
                <label>
                    {t("التخصص (اختياري)")}
                    <input maxLength={500} value={store.shop_specializes} onChange={(e) => setStore({ ...store, shop_specializes: e.target.value })} />
                </label>
                <button type="submit" disabled={creating || !store.shop_name.trim()}>
                    {creating ? t("جاري الإنشاء...") : t("إنشاء المحل")}
                </button>
            </form>
        </section>
    );
}
