import api from "./axios";

export const listPaymentsToCheck = (kind, page, perPage = 20) => {
    return api.get("/api/user/payments/review", {
        params: { kind, page, per_page: perPage },
    });
};
