import api from "./axios";

/**
 * Get all layout items for a vendor store
 */
export const getStoreLayout = async (storeId) => {
    const response = await api.get("/api/vendor/store-layout", {
        params: {
            store_id: storeId,
        },
    });

    return response.data;
};

/**
 * Create a new layout item
 */
export const createStoreLayoutItem = async (storeId, itemData) => {
    const response = await api.post("/api/vendor/store-layout", {
        store_id: storeId,
        ...itemData,
    });

    return response.data;
};

/**
 * Update an existing layout item
 */
export const updateStoreLayoutItem = async (
    storeId,
    itemId,
    itemData
) => {
    const response = await api.post(
        "/api/vendor/store-layout/update",
        {
            store_id: storeId,
            item_id: itemId,
            ...itemData,
        }
    );

    return response.data;
};

/**
 * Delete a layout item
 */
export const deleteStoreLayoutItem = async (
    storeId,
    itemId
) => {
    const response = await api.post(
        "/api/vendor/store-layout/delete",
        {
            store_id: storeId,
            item_id: itemId,
        }
    );

    return response.data;
};

/**
 * Get product placements for a vendor store
 */
export const getStoreProductPlacements = async (storeId) => {
    const response = await api.get(
        "/api/vendor/store-layout/products",
        {
            params: {
                store_id: storeId,
            },
        }
    );

    return response.data;
};

/**
 * Save or update a product placement
 */
export const saveStoreProductPlacement = async (
    storeId,
    placementData
) => {
    const response = await api.post(
        "/api/vendor/store-layout/products/save",
        {
            store_id: storeId,
            ...placementData,
        }
    );

    return response.data;
};

/**
 * Delete a product placement
 */
export const deleteStoreProductPlacement = async (
    storeId,
    placementId
) => {
    const response = await api.post(
        "/api/vendor/store-layout/products/delete",
        {
            store_id: storeId,
            placement_id: placementId,
        }
    );

    return response.data;
};

export const getVendorProducts = async (storeId) => {
    const response = await api.get("/api/vendor/products", {
        params: {
            store_id: storeId,
        },
    });

    return response.data;
};

/**
 * Get public reviews for a store
 */
export const getStoreReviews = async (storeId) => {
    const response = await api.get("/api/reviews/store", {
        params: {
            store_id: storeId,
        },
    });

    return response.data;
};