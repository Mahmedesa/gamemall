import { useEffect, useMemo, useState } from "react";
import { API_ROOT } from "../../Api/serverBase";
import { locale, pick, t } from "../../i18n";

const API_BASE_URL = API_ROOT;

async function apiRequest(url, token, options = {}) {
    const response = await fetch(`${API_BASE_URL}${url}`, {
        ...options,
        headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...options.headers,
        },
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok || result.success === false) {
        throw new Error(result.message || t("Request failed ({0})", response.status));
    }

    return result;
}

const fieldStyle = {
    width: "100%",
    boxSizing: "border-box",
    padding: 11,
    marginTop: 6,
    border: "1px solid #34344a",
    borderRadius: 8,
    background: "#0c0c18",
    color: "#fff",
};

const labelStyle = {
    display: "block",
    color: "#c4b5fd",
    fontSize: 14,
    marginBottom: 14,
};

export default function ProductVariantsManager({
    product,
    token,
    onClose,
}) {
    const productId = product.product_id;

    const [attributes, setAttributes] = useState([]);
    const [variants, setVariants] = useState([]);

    const [selectedValues, setSelectedValues] = useState({});
    const [price, setPrice] = useState("");
    const [stock, setStock] = useState("0");
    const [sku, setSku] = useState("");

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    // Create Attribute
const [attributeNameAr, setAttributeNameAr] = useState("");
const [attributeNameEn, setAttributeNameEn] = useState("");
const [attributeIcon, setAttributeIcon] = useState("");
const [attributeRequired, setAttributeRequired] = useState(true);
const [creatingAttribute, setCreatingAttribute] = useState(false);

// Create Attribute Value
const [valueAttributeId, setValueAttributeId] = useState("");
const [valueNameAr, setValueNameAr] = useState("");
const [valueNameEn, setValueNameEn] = useState("");
const [valueCode, setValueCode] = useState("");
const [valueSortOrder, setValueSortOrder] = useState("0");
const [creatingValue, setCreatingValue] = useState(false);

const [allAttributes, setAllAttributes] = useState([]);
const [selectedExistingAttributeId, setSelectedExistingAttributeId] = useState("");
const [assigningAttribute, setAssigningAttribute] = useState(false);

const [editingVariantId, setEditingVariantId] = useState(null);
const [editSelectedValues, setEditSelectedValues] = useState({});
const [editPrice, setEditPrice] = useState("");
const [editStock, setEditStock] = useState("0");
const [editSku, setEditSku] = useState("");
const [editSaving, setEditSaving] = useState(false);

    async function loadData() {
    try {
        setLoading(true);
        setError("");

        const [
            allAttributesResult,
            attributesResult,
            variantsResult,
        ] = await Promise.all([
            apiRequest(
                "/api/vendor/products/attributes/all",
                token
            ),
            apiRequest(
                `/api/vendor/products/attributes?product_id=${productId}`,
                token
            ),
            apiRequest(
                `/api/vendor/products/variants?product_id=${productId}`,
                token
            ),
        ]);

        setAllAttributes(
            Array.isArray(allAttributesResult.data)
                ? allAttributesResult.data
                : []
        );

        setAttributes(
            Array.isArray(attributesResult.data)
                ? attributesResult.data
                : []
        );

        setVariants(
            Array.isArray(variantsResult.data)
                ? variantsResult.data
                : []
        );
    } catch (err) {
        setError(err.message || t("Could not load product variants."));
    } finally {
        setLoading(false);
    }
}

    async function handleCreateAttribute(event) {
    event.preventDefault();

    if (!attributeNameAr.trim() && !attributeNameEn.trim()) {
        setError(t("أدخل اسم الخاصية بالعربي أو الإنجليزي."));
        return;
    }

    try {
        setCreatingAttribute(true);
        setError("");
        setMessage("");

        // إنشاء الخاصية
        const result = await apiRequest(
            "/api/vendor/products/attributes/create",
            token,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    attribute_name_ar: attributeNameAr.trim(),
                    attribute_name_en: attributeNameEn.trim(),
                    attribute_icon: attributeIcon.trim(),
                }),
            }
        );

        // مهم: نحتاج attribute_id الذي أعاده الـ Backend
        const attributeId =
            result.data?.attribute_id ??
            result.data?.id;

        if (!attributeId) {
            throw new Error(
                t("تم إنشاء الخاصية، لكن لم يتم إرجاع attribute_id. راجع استجابة الـ API.")
            );
        }

        // ربط الخاصية بالمنتج الحالي
        await apiRequest(
            "/api/vendor/products/attributes/assign",
            token,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    product_id: Number(productId),
                    attribute_id: Number(attributeId),
                    is_required: attributeRequired ? 1 : 0,
                }),
            }
        );

        setAttributeNameAr("");
        setAttributeNameEn("");
        setAttributeIcon("");
        setAttributeRequired(true);

        setMessage(t("تم إنشاء الخاصية وربطها بالمنتج بنجاح."));
        await loadData();
    } catch (err) {
        setError(err.message || t("تعذر إنشاء الخاصية."));
    } finally {
        setCreatingAttribute(false);
    }
}

async function handleAssignExistingAttribute(event) {
    event.preventDefault();

    if (!selectedExistingAttributeId) {
        setError(t("اختر الخاصية أولاً."));
        return;
    }

    try {
        setAssigningAttribute(true);
        setError("");
        setMessage("");

        await apiRequest(
            "/api/vendor/products/attributes/assign",
            token,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    product_id: Number(productId),
                    attribute_id: Number(selectedExistingAttributeId),
                    is_required: 1,
                }),
            }
        );

        setSelectedExistingAttributeId("");
        setMessage(t("تم ربط الخاصية بالمنتج بنجاح."));

        await loadData();
    } catch (err) {
        setError(err.message || t("تعذر ربط الخاصية بالمنتج."));
    } finally {
        setAssigningAttribute(false);
    }
}

async function handleCreateAttributeValue(event) {
    event.preventDefault();

    if (!valueAttributeId) {
        setError(t("اختر الخاصية أولاً."));
        return;
    }

    if (!valueNameAr.trim() || !valueNameEn.trim()) {
        setError(t("أدخل اسم القيمة بالعربي والإنجليزي."));
        return;
    }

    try {
        setCreatingValue(true);
        setError("");
        setMessage("");

        await apiRequest(
            "/api/vendor/products/attributes/values/create",
            token,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    attribute_id: Number(valueAttributeId),
                    value_name_ar: valueNameAr.trim(),
                    value_name_en: valueNameEn.trim(),
                    value_code: valueCode.trim(),
                    sort_order: Number(valueSortOrder),
                }),
            }
        );

        setValueNameAr("");
        setValueNameEn("");
        setValueCode("");
        setValueSortOrder("0");

        setMessage(t("تمت إضافة قيمة الخاصية بنجاح."));
        await loadData();
    } catch (err) {
        setError(err.message || t("تعذرت إضافة القيمة."));
    } finally {
        setCreatingValue(false);
    }
}

    useEffect(() => {
        loadData();
    }, [productId, token]);

    const selectedCombination = useMemo(() => {
        return attributes
            .map((attribute) => ({
                attribute_id: Number(attribute.attribute_id),
                value_id: Number(selectedValues[attribute.attribute_id]),
            }))
            .filter((item) => item.value_id);
    }, [attributes, selectedValues]);

    const isDuplicate = useMemo(() => {
    

        return variants.some((variant) => {
            const existing = (variant.attributes || [])
                .map((item) => ({
                    attribute_id: Number(item.attribute_id),
                    value_id: Number(item.value_id),
                }))
                .sort((a, b) => a.attribute_id - b.attribute_id);

            const selected = [...selectedCombination].sort(
                (a, b) => a.attribute_id - b.attribute_id
            );

            return (
                existing.length === selected.length &&
                existing.every(
                    (item, index) =>
                        item.attribute_id === selected[index].attribute_id &&
                        item.value_id === selected[index].value_id
                )
            );
        });
    }, [attributes, selectedCombination, variants]);

    function handleValueChange(attributeId, valueId) {
        setSelectedValues((current) => ({
            ...current,
            [attributeId]: valueId,
        }));
        setError("");
        setMessage("");
    }

    async function handleCreateVariant(event) {
        event.preventDefault();
        

        const missingRequiredAttribute = attributes.some(
    (attribute) =>
        Number(attribute.is_required) === 1 &&
        !selectedValues[attribute.attribute_id]
);

if (missingRequiredAttribute) {
    setError(t("من فضلك اختار قيمة لكل الخصائص المطلوبة."));
    return;
}

        if (isDuplicate) {
            setError(t("هذه التركيبة موجودة بالفعل."));
            return;
        }

        if (price === "" || Number(price) < 0) {
            setError(t("أدخل سعرًا صحيحًا للنسخة."));
            return;
        }

        if (stock === "" || Number(stock) < 0) {
            setError(t("أدخل كمية مخزون صحيحة."));
            return;
        }

        try {
            setSaving(true);
            setError("");
            setMessage("");

            await apiRequest(
                "/api/vendor/products/variants/create",
                token,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        product_id: Number(productId),
                        selling_price: Number(price),
                        stock_quantity: Number(stock),
                        sku: sku.trim() || null,
                        color_id: null,
                        size_label: null,
                        attributes: selectedCombination,
                    }),
                }
            );

            setMessage(t("تمت إضافة النسخة بنجاح."));

            setSelectedValues({});
            setPrice("");
            setStock("0");
            setSku("");

            await loadData();
        } catch (err) {
            setError(err.message || t("تعذرت إضافة النسخة."));
        } finally {
            setSaving(false);
        }
    }

    function handleStartEdit(variant) {
    const values = {};

    (variant.attributes || []).forEach((item) => {
        values[item.attribute_id] = String(item.value_id);
    });

    setEditingVariantId(variant.variant_id);
    setEditSelectedValues(values);
    setEditPrice(String(variant.selling_price ?? ""));
    setEditStock(String(variant.stock_quantity ?? "0"));
    setEditSku(variant.sku ?? "");

    setError("");
    setMessage("");
}

async function handleUpdateVariant(event) {
    event.preventDefault();

    const currentVariant = variants.find(
        (variant) =>
            Number(variant.variant_id) === Number(editingVariantId)
    );

    if (!currentVariant) {
        setError(t("النسخة المطلوب تعديلها غير موجودة."));
        return;
    }

    const updatedCombination = attributes
        .map((attribute) => ({
            attribute_id: Number(attribute.attribute_id),
            value_id: Number(
                editSelectedValues[attribute.attribute_id]
            ),
        }))
        .filter((item) => item.value_id);

    

    const missingRequiredAttribute = attributes.some(
        (attribute) =>
            Number(attribute.is_required) === 1 &&
            !editSelectedValues[attribute.attribute_id]
    );

    if (missingRequiredAttribute) {
        setError(t("من فضلك اختار قيمة لكل الخصائص المطلوبة."));
        return;
    }

    if (
        editPrice === "" ||
        !Number.isFinite(Number(editPrice)) ||
        Number(editPrice) < 0
    ) {
        setError(t("أدخل سعرًا صحيحًا للنسخة."));
        return;
    }

    if (
        editStock === "" ||
        !Number.isFinite(Number(editStock)) ||
        Number(editStock) < 0
    ) {
        setError(t("أدخل كمية مخزون صحيحة."));
        return;
    }

    const duplicate = variants.some((variant) => {
        if (
            Number(variant.variant_id) === Number(editingVariantId)
        ) {
            return false;
        }

        const existing = (variant.attributes || [])
            .map((item) => ({
                attribute_id: Number(item.attribute_id),
                value_id: Number(item.value_id),
            }))
            .sort((a, b) => a.attribute_id - b.attribute_id);

        const selected = [...updatedCombination].sort(
            (a, b) => a.attribute_id - b.attribute_id
        );

        return (
            existing.length === selected.length &&
            existing.every(
                (item, index) =>
                    item.attribute_id === selected[index].attribute_id &&
                    item.value_id === selected[index].value_id
            )
        );
    });

    if (duplicate) {
        setError(t("هذه التركيبة موجودة بالفعل في نسخة أخرى."));
        return;
    }

    try {
        setEditSaving(true);
        setError("");
        setMessage("");

        await apiRequest(
            "/api/vendor/products/variants/update",
            token,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    variant_id: Number(editingVariantId),
                    selling_price: Number(editPrice),
                    stock_quantity: Number(editStock),
                    sku: editSku.trim() || null,
                    color_id: currentVariant.color_id ?? null,
                    size_label: currentVariant.size_label ?? null,
                    is_active: Number(currentVariant.is_active),
                    attributes: updatedCombination,
                }),
            }
        );

        setEditingVariantId(null);
        setEditSelectedValues({});
        setEditPrice("");
        setEditStock("0");
        setEditSku("");

        setMessage(t("تم تعديل النسخة بنجاح."));
        await loadData();
    } catch (err) {
        setError(err.message || t("تعذر تعديل النسخة."));
    } finally {
        setEditSaving(false);
    }
}

async function handleToggleVariant(variant) {
    const isActive = Number(variant.is_active) === 1;

    const endpoint = isActive
        ? "/api/vendor/products/variants/deactivate"
        : "/api/vendor/products/variants/activate";

    try {
        setError("");
        setMessage("");

        await apiRequest(endpoint, token, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                variant_id: Number(variant.variant_id),
            }),
        });

        setMessage(
            isActive
                ? t("تم تعطيل النسخة بنجاح.")
                : t("تم تفعيل النسخة بنجاح.")
        );

        await loadData();
    } catch (err) {
        setError(err.message || t("تعذر تغيير حالة النسخة."));
    }
}

    return (
        <div
            onClick={onClose}
            style={{
                position: "fixed",
                inset: 0,
                zIndex: 2000,
                background: "#000c",
                display: "grid",
                placeItems: "center",
                padding: 16,
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                onClick={(event) => event.stopPropagation()}
                style={{
                    width: "min(900px, 100%)",
                    maxHeight: "92vh",
                    overflowY: "auto",
                    background: "#11111d",
                    border: "1px solid #34344a",
                    borderRadius: 14,
                    padding: 22,
                    color: "#fff",
                }}
            >
                <div
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                    }}
                >
                    <div>
                        <h2 style={{ margin: 0 }}>{t("Manage Variants")}</h2>
                        <p style={{ color: "#a1a1aa" }}>
                            {pick(product.product_name_ar, product.product_name_en)}
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        style={{
                            border: 0,
                            borderRadius: 8,
                            padding: "9px 13px",
                            background: "#27273a",
                            color: "#fff",
                            cursor: "pointer",
                        }}
                    >
                        ✕
                    </button>
                </div>

                {error && (
                    <div
                        role="alert"
                        style={{
                            padding: 12,
                            marginBottom: 14,
                            borderRadius: 8,
                            background: "#3b1111",
                            color: "#fecaca",
                        }}
                    >
                        {error}
                    </div>
                )}

                {message && (
                    <div
                        role="status"
                        style={{
                            padding: 12,
                            marginBottom: 14,
                            borderRadius: 8,
                            background: "#142b20",
                            color: "#bbf7d0",
                        }}
                    >
                        {message}
                    </div>
                )}

                {loading ? (
                    <p>{t("Loading variants...")}</p>
                ) : (
                    <>

                        <h3>{t("النسخ الموجودة ({0})", variants.length)}</h3>

                        <h3>{t("إدارة خصائص المنتج")}</h3>

<div
    style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))",
        gap: 16,
        marginBottom: 24,
    }}
>

    
    {/* Create Attribute */}
    <form
        onSubmit={handleCreateAttribute}
        style={{
            background: "#191929",
            border: "1px solid #34344a",
            borderRadius: 10,
            padding: 16,
        }}
    >
        <h4 style={{ marginTop: 0 }}>{t("إضافة خاصية جديدة")}</h4>

        <label style={labelStyle}>
            {t("اسم الخاصية بالعربي")}
            <input
                value={attributeNameAr}
                onChange={(e) => setAttributeNameAr(e.target.value)}
                placeholder={t("مثال: اللون")}
                style={fieldStyle}
            />
        </label>

        <label style={labelStyle}>
            {t("اسم الخاصية بالإنجليزي")}
            <input
                value={attributeNameEn}
                onChange={(e) => setAttributeNameEn(e.target.value)}
                placeholder={t("Example: Color")}
                style={fieldStyle}
            />
        </label>

        <label style={labelStyle}>
            {t("أيقونة الخاصية (اختياري)")}
            <input
                value={attributeIcon}
                onChange={(e) => setAttributeIcon(e.target.value)}
                placeholder={t("Icon")}
                style={fieldStyle}
            />
        </label>

        <label
            style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                color: "#ddd",
                marginBottom: 16,
            }}
        >
            <input
                type="checkbox"
                checked={attributeRequired}
                onChange={(e) => setAttributeRequired(e.target.checked)}
            />
            {t("الخاصية مطلوبة عند إنشاء النسخة")}
        </label>

        <button
            type="submit"
            disabled={creatingAttribute}
            style={actionButtonStyle}
        >
            {creatingAttribute ? t("جاري الإنشاء...") : t("إنشاء وربط الخاصية")}
        </button>
    </form>

    {/* Create Attribute Value */}
    <form
        onSubmit={handleCreateAttributeValue}
        style={{
            background: "#191929",
            border: "1px solid #34344a",
            borderRadius: 10,
            padding: 16,
        }}
    >
        <h4 style={{ marginTop: 0 }}>{t("إضافة قيمة لخاصية")}</h4>

        <label style={labelStyle}>
            {t("اختر الخاصية")}
            <select
                value={valueAttributeId}
                onChange={(e) => setValueAttributeId(e.target.value)}
                required
                style={fieldStyle}
            >
                <option value="">{t("اختر الخاصية")}</option>

                {allAttributes.map((attribute) => (
                    <option
                        key={attribute.attribute_id}
                        value={attribute.attribute_id}
                    >
                        {pick(attribute.attribute_name_ar, attribute.attribute_name_en)}
                    </option>
                ))}
            </select>
        </label>

        <label style={labelStyle}>
            {t("اسم القيمة بالعربي")}
            <input
                value={valueNameAr}
                onChange={(e) => setValueNameAr(e.target.value)}
                placeholder={t("مثال: أحمر")}
                required
                style={fieldStyle}
            />
        </label>

        <label style={labelStyle}>
            {t("اسم القيمة بالإنجليزي")}
            <input
                value={valueNameEn}
                onChange={(e) => setValueNameEn(e.target.value)}
                placeholder={t("Example: Red")}
                required
                style={fieldStyle}
            />
        </label>

        <label style={labelStyle}>
            {t("كود القيمة (اختياري)")}
            <input
                value={valueCode}
                onChange={(e) => setValueCode(e.target.value)}
                placeholder={t("مثال: #ff0000")}
                style={fieldStyle}
            />
        </label>

        <label style={labelStyle}>
            {t("ترتيب القيمة")}
            <input
                type="number"
                min="0"
                value={valueSortOrder}
                onChange={(e) => setValueSortOrder(e.target.value)}
                style={fieldStyle}
            />
        </label>

        <button
            type="submit"
            disabled={creatingValue || !valueAttributeId}
            style={actionButtonStyle}
        >
            {creatingValue ? t("جاري الإضافة...") : t("إضافة القيمة")}
        </button>
    </form>

    {/* Assign Existing Attribute */}
<form
    onSubmit={handleAssignExistingAttribute}
    style={{
        background: "#191929",
        border: "1px solid #34344a",
        borderRadius: 10,
        padding: 16,
    }}
>
    <h4 style={{ marginTop: 0 }}>{t("ربط خاصية موجودة")}</h4>

    <label style={labelStyle}>
        {t("اختر الخاصية")}

        <select
            value={selectedExistingAttributeId}
            onChange={(e) =>
                setSelectedExistingAttributeId(e.target.value)
            }
            required
            style={fieldStyle}
        >
            <option value="">{t("اختر خاصية")}</option>

            {allAttributes
                .filter(
                    (attribute) =>
                        !attributes.some(
                            (assigned) =>
                                Number(assigned.attribute_id) ===
                                Number(attribute.attribute_id)
                        )
                )
                .map((attribute) => (
                    <option
                        key={attribute.attribute_id}
                        value={attribute.attribute_id}
                    >
                        {pick(attribute.attribute_name_ar, attribute.attribute_name_en)}
                    </option>
                ))}
        </select>
    </label>

    <button
        type="submit"
        disabled={
            assigningAttribute ||
            !selectedExistingAttributeId
        }
        style={actionButtonStyle}
    >
        {assigningAttribute
            ? t("جاري الربط...")
            : t("ربط الخاصية بالمنتج")}
    </button>
</form>
</div>


{editingVariantId !== null && (
    <div
        style={{
            background: "#191929",
            border: "1px solid #7c3cff",
            borderRadius: 10,
            padding: 18,
            marginTop: 20,
        }}
    >
        <h3 style={{ marginTop: 0 }}>{t("تعديل النسخة #{0}", editingVariantId)}</h3>

        <form onSubmit={handleUpdateVariant}>
            <div
                style={{
                    display: "grid",
                    gridTemplateColumns:
                        "repeat(auto-fit, minmax(200px, 1fr))",
                    gap: 14,
                }}
            >
                {attributes.map((attribute) => (
                    <label
                        key={attribute.attribute_id}
                        style={labelStyle}
                    >
                        {pick(attribute.attribute_name_ar, attribute.attribute_name_en)}

                        {Number(attribute.is_required) === 1 && (
                            <span style={{ color: "#f87171" }}> *</span>
                        )}

                        <select
                            value={
                                editSelectedValues[attribute.attribute_id] || ""
                            }
                            onChange={(event) =>
                                setEditSelectedValues((current) => ({
                                    ...current,
                                    [attribute.attribute_id]:
                                        event.target.value,
                                }))
                            }
                            required={
                                Number(attribute.is_required) === 1
                            }
                            style={fieldStyle}
                        >
                            <option value="">{t("اختر القيمة")}</option>

                            {(attribute.values || []).map((value) => (
                                <option
                                    key={value.value_id}
                                    value={value.value_id}
                                >
                                    {pick(value.value_name_ar, value.value_name_en)}
                                </option>
                            ))}
                        </select>
                    </label>
                ))}

                <label style={labelStyle}>
                    {t("سعر النسخة")}
                    <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={editPrice}
                        onChange={(event) =>
                            setEditPrice(event.target.value)
                        }
                        style={fieldStyle}
                    />
                </label>

                <label style={labelStyle}>
                    {t("الكمية المتاحة")}
                    <input
                        type="number"
                        min="0"
                        step="1"
                        required
                        value={editStock}
                        onChange={(event) =>
                            setEditStock(event.target.value)
                        }
                        style={fieldStyle}
                    />
                </label>

                <label style={labelStyle}>
                    {t("SKU")}
                    <input
                        value={editSku}
                        onChange={(event) =>
                            setEditSku(event.target.value)
                        }
                        style={fieldStyle}
                    />
                </label>
            </div>

            <div
                style={{
                    display: "flex",
                    gap: 10,
                    marginTop: 10,
                }}
            >
                <button
                    type="submit"
                    disabled={editSaving}
                    style={{
                        padding: "11px 18px",
                        border: 0,
                        borderRadius: 8,
                        background: "#7c3cff",
                        color: "#fff",
                        cursor: editSaving ? "not-allowed" : "pointer",
                    }}
                >
                    {editSaving ? t("جاري الحفظ...") : t("حفظ التعديلات")}
                </button>

                <button
                    type="button"
                    disabled={editSaving}
                    onClick={() => {
                        setEditingVariantId(null);
                        setEditSelectedValues({});
                        setError("");
                    }}
                    style={{
                        padding: "11px 18px",
                        border: 0,
                        borderRadius: 8,
                        background: "#34344a",
                        color: "#fff",
                        cursor: "pointer",
                    }}
                >
                    {t("إلغاء")}
                </button>
            </div>
        </form>
    </div>
)}

<hr
    style={{
        border: 0,
        borderTop: "1px solid #34344a",
        margin: "24px 0",
    }}
/>

                        {variants.length === 0 ? (
                            <p style={{ color: "#a1a1aa" }}>
                                {t("لا توجد نسخ لهذا المنتج حتى الآن.")}
                            </p>
                        ) : (
                            <div style={{ overflowX: "auto" }}>
                                <table
                                    style={{
                                        width: "100%",
                                        borderCollapse: "collapse",
                                        minWidth: 550,
                                    }}
                                >
                                    <thead>
                                        <tr style={{ color: "#c4b5fd" }}>
                                            <th style={cellStyle}>{t("المواصفات")}</th>
                                            <th style={cellStyle}>{t("SKU")}</th>
                                            <th style={cellStyle}>{t("السعر")}</th>
                                            <th style={cellStyle}>{t("المخزون")}</th>
                                            <th style={cellStyle}>{t("الحالة")}</th>
                                            <th style={cellStyle}>{t("إجراءات")}</th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {variants.map((variant) => (
                                            <tr key={variant.variant_id}>
                                                <td style={cellStyle}>
                                                    {(variant.attributes || [])
                                                        .map(
                                                            (item) =>
                                                                `${pick(item.attribute_name_ar, item.attribute_name_en)}: ${pick(item.value_name_ar, item.value_name_en)}`
                                                        )
                                                        .join(" | ")}
                                                </td>

                                                <td style={cellStyle}>
                                                    {variant.sku || "—"}
                                                </td>

                                                <td style={cellStyle}>
    {Number(variant.discount_amount || 0) > 0 ? (
        <div>
            <div
                style={{
                    color: "#4ade80",
                    fontWeight: 700,
                    fontSize: 15,
                }}
            >{t("{0} EGP", Number(variant.final_price).toLocaleString(locale()))}</div>

            <div
                style={{
                    color: "#a1a1aa",
                    textDecoration: "line-through",
                    fontSize: 12,
                }}
            >{t("{0} EGP", Number(variant.selling_price).toLocaleString(locale()))}</div>

            <div style={{ color: "#fbbf24", fontSize: 11 }}>{t("توفير {0} EGP", Number(variant.discount_amount).toLocaleString(locale()))}</div>
        </div>
    ) : (
        <span>{t("{0} EGP", Number(variant.selling_price).toLocaleString(locale()))}</span>
    )}
</td>

                                                <td style={cellStyle}>
                                                    {variant.stock_quantity}
                                                </td>

                                                <td style={cellStyle}>
                                                    {Number(variant.is_active) === 1
                                                        ? t("نشط")
                                                        : t("غير نشط")}
                                                </td>

                                                <td style={cellStyle}>
    <div
        style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 6,
        }}
    >
        <button
            type="button"
            onClick={() => handleStartEdit(variant)}
            style={{
                padding: "7px 12px",
                border: 0,
                borderRadius: 7,
                background: "#7c3cff",
                color: "#fff",
                cursor: "pointer",
            }}
        >
            {t("تعديل")}
        </button>

        <button
            type="button"
            onClick={() => handleToggleVariant(variant)}
            style={{
                padding: "7px 12px",
                border: 0,
                borderRadius: 7,
                background:
                    Number(variant.is_active) === 1
                        ? "#92400e"
                        : "#166534",
                color: "#fff",
                cursor: "pointer",
            }}
        >
            {Number(variant.is_active) === 1
                ? t("تعطيل")
                : t("تفعيل")}
        </button>
    </div>
</td>

                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        <hr
                            style={{
                                border: 0,
                                borderTop: "1px solid #34344a",
                                margin: "24px 0",
                            }}
                        />

                        <h3>{t("إضافة نسخة جديدة")}</h3>

                            <form onSubmit={handleCreateVariant}>
                                <div
                                    style={{
                                        display: "grid",
                                        gridTemplateColumns:
                                            "repeat(auto-fit, minmax(200px, 1fr))",
                                        gap: 14,
                                    }}
                                >
                                    {attributes.map((attribute) => (
                                        <label
                                            key={attribute.attribute_id}
                                            style={labelStyle}
                                        >
                                            {pick(attribute.attribute_name_ar, attribute.attribute_name_en)}

                                            {Number(attribute.is_required) ===
                                                1 && (
                                                <span
                                                    style={{
                                                        color: "#f87171",
                                                    }}
                                                >
                                                    {" "}
                                                    *
                                                </span>
                                            )}

                                            <select
                                                value={
                                                    selectedValues[
                                                        attribute.attribute_id
                                                    ] || ""
                                                }
                                                onChange={(event) =>
                                                    handleValueChange(
                                                        attribute.attribute_id,
                                                        event.target.value
                                                    )
                                                }
                                                required={
                                                    Number(
                                                        attribute.is_required
                                                    ) === 1
                                                }
                                                style={fieldStyle}
                                            >
                                                <option value="">
                                                    {t("اختر القيمة")}
                                                </option>

                                                {(attribute.values || []).map(
                                                    (value) => (
                                                        <option
                                                            key={value.value_id}
                                                            value={value.value_id}
                                                        >
                                                            {pick(value.value_name_ar, value.value_name_en)}
                                                        </option>
                                                    )
                                                )}
                                            </select>
                                        </label>
                                    ))}

                                    <label style={labelStyle}>
                                        {t("سعر النسخة")}
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            required
                                            value={price}
                                            onChange={(event) =>
                                                setPrice(event.target.value)
                                            }
                                            style={fieldStyle}
                                        />
                                    </label>

                                    <label style={labelStyle}>
                                        {t("الكمية المتاحة")}
                                        <input
                                            type="number"
                                            min="0"
                                            step="1"
                                            required
                                            value={stock}
                                            onChange={(event) =>
                                                setStock(event.target.value)
                                            }
                                            style={fieldStyle}
                                        />
                                    </label>

                                    <label style={labelStyle}>
                                        {t("SKU (اختياري)")}
                                        <input
                                            value={sku}
                                            onChange={(event) =>
                                                setSku(event.target.value)
                                            }
                                            style={fieldStyle}
                                        />
                                    </label>
                                </div>

                                {isDuplicate && (
                                    <p style={{ color: "#fca5a5" }}>
                                        {t("هذه التركيبة موجودة بالفعل.")}
                                    </p>
                                )}

                                <button
                                    type="submit"
                                    disabled={saving || isDuplicate}
                                    style={{
                                        padding: "12px 20px",
                                        border: 0,
                                        borderRadius: 8,
                                        background:
                                            saving || isDuplicate
                                                ? "#4b3b69"
                                                : "#7c3cff",
                                        color: "#fff",
                                        cursor:
                                            saving || isDuplicate
                                                ? "not-allowed"
                                                : "pointer",
                                    }}
                                >
                                    {saving
                                        ? t("جاري الحفظ...")
                                        : t("إضافة النسخة")}
                                </button>
                            </form>
                        
                    </>
                )}
            </div>
        </div>
    );
}

const actionButtonStyle = {
    width: "100%",
    padding: "11px 16px",
    border: 0,
    borderRadius: 8,
    background: "#7c3cff",
    color: "#fff",
    cursor: "pointer",
    fontWeight: 600,
};

const cellStyle = {
    padding: 11,
    borderBottom: "1px solid #34344a",
    textAlign: "start",
    verticalAlign: "top",
    fontSize: 13,
};