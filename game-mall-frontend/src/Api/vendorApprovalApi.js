import api from "./axios";

export const listVendors = (status, page, perPage = 20) => {
    return api.get("/api/user/vendors", {
        params: { status, page, per_page: perPage },
    });
};

export const approveVendor = (vendorId) => {
    return api.post("/api/user/vendors/approve", { vendor_id: vendorId });
};

export const rejectVendor = (vendorId, reason) => {
    return api.post("/api/user/vendors/reject", { vendor_id: vendorId, reason });
};
