import api from "./axios";

/** false only when the server says that cards can't be used yet; the pay button gives the reason otherwise. */
export const isCardReady = () => {
    return api.get("/api/payment/availability").then((r) => r.data?.data?.card !== false, () => true);
};

export const getPaymentMethods = () => {
    return api.get("/api/payment/methods");
};

export const createPaymentTransaction = (data) => {
    return api.post("/api/payment/transactions", data);
};

export const getOrderPayment = (orderId) => {
    return api.get(`/api/payment/orders/${orderId}`);
};