import api from "./axios";

export const listVendors = (status, page, perPage = 20) => {
    return api.get("/api/user/vendors", {
        params: { status, page, per_page: perPage },
    });
};

export const restoreVendor = (vendorId) => {
    return api.post("/api/user/vendors/restore", { vendor_id: vendorId });
};

export const blockVendor = (vendorId, reason) => {
    return api.post("/api/user/vendors/block", { vendor_id: vendorId, reason });
};
