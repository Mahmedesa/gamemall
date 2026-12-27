/** Price before and after the discount, from the names the different endpoints use. */
export function getProductPricing(item, parentProduct = null) {
    const originalPrice = Number(
        item?.selling_price ??
        item?.original_price ??
        item?.product_price ??
        item?.price ??
        0
    );

    const discountEnabled =
        Number(
            item?.discount_enabled ??
            parentProduct?.discount_enabled ??
            0
        ) === 1;

    const apiFinalPrice = Number(item?.final_price);

    if (
        item?.final_price !== undefined &&
        item?.final_price !== null &&
        Number.isFinite(apiFinalPrice) &&
        apiFinalPrice >= 0 &&
        apiFinalPrice <= originalPrice
    ) {
        return {
            ...item,
            original_price: originalPrice,
            final_price: apiFinalPrice,
            discount_amount: Number(
                item?.discount_amount ??
                originalPrice - apiFinalPrice
            ),
            has_discount: apiFinalPrice < originalPrice,
        };
    }

    if (!discountEnabled) {
        return {
            ...item,
            original_price: originalPrice,
            final_price: originalPrice,
            discount_amount: 0,
            has_discount: false,
        };
    }

    const discountType =
        item?.discount_type ??
        parentProduct?.discount_type ??
        "percentage";

    const discountValue = Number(
        item?.discount_value ??
        parentProduct?.discount_value ??
        0
    );

    let discountAmount = 0;

    if (discountType === "percentage") {
        discountAmount = originalPrice * discountValue / 100;
    } else if (discountType === "fixed") {
        discountAmount = discountValue;
    }

    discountAmount = Math.min(
        Math.max(discountAmount, 0),
        originalPrice
    );

    const finalPrice = originalPrice - discountAmount;

    return {
        ...item,
        original_price: originalPrice,
        final_price: finalPrice,
        discount_amount: discountAmount,
        has_discount: discountAmount > 0,
    };
}
