import { t } from "../i18n";
import api from "./axios";

export const getVendorRentals = () => {
    return api.get("/api/vendor/rentals");
};

export const getAvailableStores = () => {
    return api.get("/api/vendor/rentals/available");
};

/*
 * Asks to rent a store. Nothing is paid here: the request waits for the mall
 * admin, and the vendor pays after it is approved.
 * The backend takes rent by Paymob card only, so that method is looked up by
 * its code instead of a fixed id.
 */
export async function requestRental(storeId) {
    const methods = await api.get("/api/payment/methods");
    const card = (methods.data?.data || []).find(
        (m) => String(m.payment_code || "").trim().toLowerCase() === "paymob_card"
    );

    if (!card) {
        throw new Error(t("الدفع بالبطاقة غير متاح حاليًا، لذلك لا يمكن إرسال طلب الإيجار."));
    }

    return api.post("/api/vendor/rentals", {
        store_id: Number(storeId),
        payment_method_id: Number(card.payment_method_id),
    });
}
