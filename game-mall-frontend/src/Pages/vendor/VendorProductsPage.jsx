import { useCallback, useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import ProductVariantsManager from "./ProductVariantsManager";
import ProductTryOnManager from "./ProductTryOnManager";
import { classifyTryOn, TRYON_STATUS, TRYON_TYPES, TRYON_TYPE_LABEL } from "../../avatar/tryonTypes";
import { useAuth } from "../../context/AuthContext";
import { API_ROOT, SERVER_ROOT } from "../../Api/serverBase";
import { dir, locale, pick, t } from "../../i18n";


const API_BASE_URL = API_ROOT;
const SERVER_BASE_URL = SERVER_ROOT;

const EMPTY_FORM = {
    product_name_ar: "",
    product_name_en: "",
    description_ar: "",
    description_en: "",
    selling_price: "",
    stock_quantity: "0",
    discount_enabled: "0",
    discount_type: "percentage",
    discount_value: "",
    images: [],
    // "" = keep the product's current try-on type; "auto" / "none" / a type
    tryon_type: "",
};

async function apiRequest(url, token, options = {}) {

    const headers = {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,

    };



    const response = await fetch(`${API_BASE_URL}${url}`, {
        ...options,
        headers,
    });



    const result = await response.json().catch(() => ({}));



    if (!response.ok || result.success === false) {

        throw new Error(

            result.message || t("Request failed ({0})", response.status)

        );

    }



    return result;

}

function getImageUrl(imagePath) {
    if (!imagePath) return "";
    if (/^https?:\/\//i.test(imagePath)) return imagePath;
    return `${SERVER_BASE_URL}/${String(imagePath).replace(/^\/+/, "")}`;
}

export default function VendorProductsPage() {

    const { storeId } = useParams();
    const { token } = useAuth();
    const [products, setProducts] = useState([]);
    const [form, setForm] = useState(EMPTY_FORM);
    const [editingId, setEditingId] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [previewImages, setPreviewImages] = useState([]);
    const [selectedImageIndexes, setSelectedImageIndexes] = useState({});
    const [selectedProduct, setSelectedProduct] = useState(null);
    const [detailImageIndex, setDetailImageIndex] = useState(0);
    const [variantsProduct, setVariantsProduct] = useState(null);
    const [tryOnProduct, setTryOnProduct] = useState(null);
    const [reviewsProduct, setReviewsProduct] = useState(null);
const [reviewsData, setReviewsData] = useState(null);
const [reviewsLoading, setReviewsLoading] = useState(false);
const [reviewsError, setReviewsError] = useState("");

    useEffect(() => {
        const previews = (form.images || []).map((file) => ({
            name: file.name,
            url: URL.createObjectURL(file),
        }));
        setPreviewImages(previews);
        return () => {
            previews.forEach((preview) => URL.revokeObjectURL(preview.url));
        };
    }, [form.images]);

    const loadProducts = useCallback(async () => {

        if (!storeId) {
            setError(t("Store ID is missing."));
            setLoading(false);
            return;
        }

        try {
            setLoading(true);
            setError("");

            const result = await apiRequest(
                `/api/vendor/products?store_id=${encodeURIComponent(storeId)}`,
                token
            );

            const data = result.data;
            setProducts(Array.isArray(data) ? data : data?.products || []);
        } catch (err) {
            setError(err.message || t("Failed to load products."));
        } finally {
            setLoading(false);
        }
    }, [storeId, token]);

    const openProductReviews = async (product) => {
    setReviewsProduct(product);
    setReviewsData(null);
    setReviewsError("");
    setReviewsLoading(true);

    try {
        const result = await apiRequest(
            `/api/reviews/product?product_id=${encodeURIComponent(
                product.product_id
            )}`,
            token
        );

        setReviewsData(result.data);
    } catch (err) {
        setReviewsError(
            err.message || t("Could not load product reviews.")
        );
    } finally {
        setReviewsLoading(false);
    }
};

const closeProductReviews = () => {
    setReviewsProduct(null);
    setReviewsData(null);
    setReviewsError("");
};

    useEffect(() => {
        loadProducts();
    }, [loadProducts]);

    function handleChange(event) {
        const { name, value, files } = event.target;
        setForm((current) => ({
            ...current,
            [name]: name === "images" ? Array.from(files || []) : value,
        }));
    }

    function resetForm() {
        setForm(EMPTY_FORM);
        setEditingId(null);
    }



    function startEdit(product) {
        setEditingId(product.product_id);
        setForm({
            product_name_ar: product.product_name_ar || "",
            product_name_en: product.product_name_en || "",
            description_ar: product.description_ar || "",
            description_en: product.description_en || "",
            selling_price: product.selling_price ?? "",
            stock_quantity: String(product.stock_quantity ?? 0),
            images: [],
            tryon_type: "",
            discount_enabled: String(product.discount_enabled ?? 0),
discount_type: product.discount_type || "percentage",
discount_value: product.discount_value ?? "",
        });



        setError("");

        setMessage("");

        window.scrollTo({ top: 0, behavior: "smooth" });

    }



    async function handleSubmit(event) {

        event.preventDefault();



        if (!form.product_name_ar.trim() && !form.product_name_en.trim()) {

            setError(t("Enter the product name in Arabic or English."));

            return;

        }



        if (form.selling_price === "" || Number(form.selling_price) < 0) {

            setError(t("Enter a valid product price."));

            return;

        }

        if (form.discount_enabled === "1") {
    const discountValue = Number(form.discount_value);
    const sellingPrice = Number(form.selling_price);

    if (!Number.isFinite(discountValue) || discountValue <= 0) {
        setError(t("Enter a valid discount value."));
        return;
    }

    if (
        form.discount_type === "percentage" &&
        discountValue > 100
    ) {
        setError(t("Percentage discount cannot exceed 100%."));
        return;
    }

    if (
        form.discount_type === "fixed" &&
        discountValue >= sellingPrice
    ) {
        setError(t("Fixed discount must be less than the product price."));
        return;
    }
}



        try {

            setSaving(true);

            setError("");

            setMessage("");



            const body = new FormData();



            body.append("store_id", storeId);

            body.append("product_name_ar", form.product_name_ar.trim());

            body.append("product_name_en", form.product_name_en.trim());

            body.append("description_ar", form.description_ar);

            body.append("description_en", form.description_en);

            body.append("selling_price", form.selling_price);

            body.append(
    "discount_enabled",
    form.discount_enabled
);

body.append(
    "discount_type",
    form.discount_type
);

body.append(
    "discount_value",
    form.discount_enabled === "1"
        ? form.discount_value
        : "0"
);

            body.append("stock_quantity", form.stock_quantity || "0");



            (form.images || []).forEach((imageFile) => {
                body.append("images[]", imageFile);
            });

            // نوع تجربة الـ 3D (يتبعت بس لو البائع غيّره)
            if (form.tryon_type) {
                body.append("tryon_type", form.tryon_type);
            }



            if (editingId) {

                body.append("product_id", String(editingId));

            }



            await apiRequest(

                editingId

                    ? "/api/vendor/products/update"

                    : "/api/vendor/products",

                token,

                {

                    method: "POST",

                    body,

                }

            );



            setMessage(editingId ? t("Product updated.") : t("Product created."));

            resetForm();

            await loadProducts();

        } catch (err) {

            setError(err.message || t("Could not save the product."));

        } finally {

            setSaving(false);

        }

    }

    



    async function handleDelete(product) {

        const confirmed = window.confirm(

            t('Delete "{0}"?', pick(product.product_name_ar, product.product_name_en))

        );



        if (!confirmed) return;



        try {

            setError("");

            setMessage("");



            await apiRequest("/api/vendor/products/delete", token, {

                method: "POST",

                headers: { "Content-Type": "application/json" },

                body: JSON.stringify({

                    product_id: product.product_id,

                }),

            });



            setProducts((current) =>

                current.filter(

                    (item) => item.product_id !== product.product_id

                )

            );



            if (editingId === product.product_id) resetForm();



            setMessage(t("Product deleted."));

        } catch (err) {

            setError(err.message || t("Could not delete the product."));

        }

    }

    function calculateDiscountPreview(price, enabled, type, value) {
    const originalPrice = Number(price) || 0;
    const discountValue = Number(value) || 0;

    if (!enabled || originalPrice <= 0 || discountValue <= 0) {
        return {
            originalPrice,
            discountAmount: 0,
            finalPrice: originalPrice,
        };
    }

    let discountAmount = 0;

    if (type === "percentage") {
        discountAmount = originalPrice * (discountValue / 100);
    } else if (type === "fixed") {
        discountAmount = discountValue;
    }

    discountAmount = Math.min(discountAmount, originalPrice);

    return {
        originalPrice,
        discountAmount,
        finalPrice: Math.max(0, originalPrice - discountAmount),
    };
}


    const inputStyle = {

        width: "100%",

        boxSizing: "border-box",

        padding: "11px 12px",

        border: "1px solid #34344a",

        borderRadius: 8,

        background: "#0c0c18",

        color: "#fff",

        marginTop: 6,

    };



    const labelStyle = {

        display: "block",

        color: "#c4b5fd",

        fontSize: 14,

        marginBottom: 14,

    };



    return (

        <main

            dir={dir()}

            style={{

                minHeight: "100vh",

                padding: 28,

                background: "#080812",

                color: "#fff",

                fontFamily: "Arial, sans-serif",

            }}

        >

            <header

                style={{

                    display: "flex",

                    justifyContent: "space-between",

                    alignItems: "center",

                    flexWrap: "wrap",

                    gap: 12,

                    marginBottom: 24,

                }}

            >

                <div>

                    <h1 style={{ margin: 0 }}>{t("Product Management")}</h1>

                    <p style={{ color: "#a1a1aa" }}>{t("Store ID: {0}", storeId)}</p>

                </div>



                <Link

                    to={`/vendor/store/${storeId}`}

                    style={{ color: "#c4b5fd" }}

                >

                    {t("Back to Store Editor")}

                </Link>

            </header>



            {error && (

                <div

                    role="alert"

                    style={{

                        background: "#3b1111",

                        color: "#fecaca",

                        padding: 12,

                        borderRadius: 8,

                        marginBottom: 16,

                    }}

                >

                    {error}

                </div>

            )}



            {message && (

                <div

                    role="status"

                    style={{

                        background: "#142b20",

                        color: "#bbf7d0",

                        padding: 12,

                        borderRadius: 8,

                        marginBottom: 16,

                    }}

                >

                    {message}

                </div>

            )}



            <section

                style={{

                    background: "#11111d",

                    border: "1px solid #27273a",

                    borderRadius: 12,

                    padding: 22,

                    marginBottom: 28,

                    maxWidth: 850,

                }}

            >

                <h2 style={{ marginTop: 0 }}>

                    {editingId ? t("Edit Product") : t("Add Product")}

                </h2>



                <form onSubmit={handleSubmit}>

                    <div

                        style={{

                            display: "grid",

                            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",

                            gap: 16,

                        }}

                    >

                        <label style={labelStyle}>

                            {t("اسم المنتج بالعربي")}

                            <input

                                style={inputStyle}

                                name="product_name_ar"

                                value={form.product_name_ar}

                                onChange={handleChange}

                                dir={dir()}

                            />

                        </label>



                        <label style={labelStyle}>

                            {t("Product Name (English)")}

                            <input

                                style={inputStyle}

                                name="product_name_en"

                                value={form.product_name_en}

                                onChange={handleChange}

                            />

                        </label>



                        <label style={labelStyle}>

                            {t("السعر")}

                            <input

                                style={inputStyle}

                                type="number"

                                name="selling_price"

                                min="0"

                                step="0.01"

                                value={form.selling_price}

                                onChange={handleChange}

                                required

                            />

                        </label>


                        {/* Product Discount */}
<div
    style={{
        gridColumn: "1 / -1",
        background: "#090912",
        border: "1px solid #34344a",
        borderRadius: 12,
        padding: 18,
        marginBottom: 8,
    }}
>
    <div
        style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
        }}
    >
        <div>
            <h3 style={{ margin: "0 0 6px", color: "#e9d5ff" }}>
                {t("Product Discount")}
            </h3>

            <small style={{ color: "#a1a1aa" }}>
                {t("Set an optional discount for this product and all its variants.")}
            </small>
        </div>

        <label
            style={{
                display: "flex",
                alignItems: "center",
                gap: 9,
                color: "#fff",
                cursor: "pointer",
                margin: 0,
            }}
        >
            <input
                type="checkbox"
                checked={form.discount_enabled === "1"}
                onChange={(event) =>
                    setForm((current) => ({
                        ...current,
                        discount_enabled: event.target.checked ? "1" : "0",
                    }))
                }
                style={{
                    width: 18,
                    height: 18,
                    accentColor: "#a855f7",
                }}
            />

            {t("Enable Discount")}
        </label>
    </div>

    {form.discount_enabled === "1" && (
        <>
            <div
                style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                    gap: 16,
                    marginTop: 18,
                }}
            >
                <label style={labelStyle}>
                    {t("Discount Type")}

                    <select
                        name="discount_type"
                        value={form.discount_type}
                        onChange={handleChange}
                        style={inputStyle}
                    >
                        <option value="percentage">
                            {t("Percentage (%)")}
                        </option>

                        <option value="fixed">
                            {t("Fixed Amount (EGP)")}
                        </option>
                    </select>
                </label>

                <label style={labelStyle}>
                    {t("Discount Value")}

                    <input
                        type="number"
                        name="discount_value"
                        min="0"
                        step="0.01"
                        max={
                            form.discount_type === "percentage"
                                ? 100
                                : undefined
                        }
                        value={form.discount_value}
                        onChange={handleChange}
                        placeholder={
                            form.discount_type === "percentage"
                                ? t("Example: 10")
                                : t("Example: 150")
                        }
                        style={inputStyle}
                        required
                    />
                </label>
            </div>

            {(() => {
                const preview = calculateDiscountPreview(
                    form.selling_price,
                    true,
                    form.discount_type,
                    form.discount_value
                );

                return (
                    <div
                        style={{
                            marginTop: 12,
                            padding: 15,
                            borderRadius: 9,
                            background: "#171329",
                            border: "1px solid #5b21b6",
                        }}
                    >
                        <p style={{ margin: "0 0 8px", color: "#a1a1aa" }}>
                            {t("Price Preview")}
                        </p>

                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 12,
                                flexWrap: "wrap",
                            }}
                        >
                            <span
                                style={{
                                    color: "#a1a1aa",
                                    textDecoration: "line-through",
                                }}
                            >{t("{0} EGP", preview.originalPrice.toLocaleString(
                                    locale(),
                                    { maximumFractionDigits: 2 }
                                ))}</span>

                            <strong
                                style={{
                                    color: "#86efac",
                                    fontSize: 22,
                                }}
                            >{t("{0} EGP", preview.finalPrice.toLocaleString(
                                    locale(),
                                    { maximumFractionDigits: 2 }
                                ))}</strong>

                            {preview.discountAmount > 0 && (
                                <span
                                    style={{
                                        color: "#fca5a5",
                                        fontSize: 13,
                                    }}
                                >{t("You save {0} EGP", preview.discountAmount.toLocaleString(
                                        locale(),
                                        { maximumFractionDigits: 2 }
                                    ))}</span>
                            )}
                        </div>
                    </div>
                );
            })()}
        </>
    )}
</div>



                        <label style={labelStyle}>

                            {t("الكمية المتاحة")}

                            <input

                                style={inputStyle}

                                type="number"

                                name="stock_quantity"

                                min="0"

                                step="1"

                                value={form.stock_quantity}

                                onChange={handleChange}

                            />

                        </label>



                        <label style={labelStyle}>

                            {t("الوصف بالعربي")}

                            <textarea

                                style={{ ...inputStyle, minHeight: 90 }}

                                name="description_ar"

                                value={form.description_ar}

                                onChange={handleChange}

                                dir={dir()}

                            />

                        </label>



                        <label style={labelStyle}>

                            {t("Description (English)")}

                            <textarea

                                style={{ ...inputStyle, minHeight: 90 }}

                                name="description_en"

                                value={form.description_en}

                                onChange={handleChange}

                            />

                        </label>



                        <label style={labelStyle}>
                            {t("صور المنتج (يمكن اختيار أكثر من صورة)")}
                            <input
                                style={inputStyle}
                                type="file"
                                name="images"
                                multiple
                                accept="image/jpeg,image/png,image/webp"
                                onChange={handleChange}
                            />
                            <small style={{ color: "#a1a1aa" }}>
                                {t("JPG, PNG or WebP — الحد الأقصى 5 MB لكل صورة")}
                            </small>
                            <small style={{ color: "#c4b5fd", lineHeight: 1.6 }}>
                                {t("لتجربة الـ 3D: قطعة واحدة، صورة من الأمام، خلفية سادة، والقطعة كلها ظاهرة.")}
                            </small>
                        </label>

                        <label style={labelStyle}>
                            {t("نوع تجربة الـ 3D")}
                            <select
                                style={inputStyle}
                                name="tryon_type"
                                value={form.tryon_type}
                                onChange={handleChange}
                            >
                                <option value="">
                                    {editingId ? t("بدون تغيير") : t("تلقائي من الاسم")}
                                    {(() => {
                                        const detected = classifyTryOn(`${form.product_name_en} ${form.product_name_ar}`);
                                        return detected ? ` (${t(TRYON_TYPE_LABEL[detected])})` : "";
                                    })()}
                                </option>
                                {editingId && <option value="auto">{t("تلقائي من الاسم")}</option>}
                                {TRYON_TYPES.map(([value, label]) => (
                                    <option key={value} value={value}>{t(label)}</option>
                                ))}
                                <option value="none">{t("بدون تجربة 3D")}</option>
                            </select>
                            <small style={{ color: "#a1a1aa" }}>
                                {t("القطع اللي ليها نوع بتتبني 3D تلقائي بعد الحفظ وتظهر للعملاء بعد موافقتك.")}
                            </small>
                        </label>

                    </div>



                    {previewImages.length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
                            {previewImages.map((preview, index) => (
                                <div key={`${preview.name}-${index}`} style={{ width: 110 }}>
                                    <img
                                        src={preview.url}
                                        alt={preview.name}
                                        style={{
                                            width: 110,
                                            height: 90,
                                            objectFit: "cover",
                                            borderRadius: 8,
                                            border: "1px solid #34344a",
                                        }}
                                    />
                                    <small style={{ display: "block", color: "#c4b5fd", overflowWrap: "anywhere" }}>
                                        {preview.name}
                                    </small>
                                </div>
                            ))}
                        </div>
                    )}



                    <div

                        style={{

                            display: "flex",

                            gap: 10,

                            flexWrap: "wrap",

                            marginTop: 8,

                        }}

                    >

                        <button

                            type="submit"

                            disabled={saving}

                            style={{

                                padding: "12px 20px",

                                border: 0,

                                borderRadius: 8,

                                background: "#7c3cff",

                                color: "#fff",

                                cursor: saving ? "wait" : "pointer",

                            }}

                        >

                            {saving

                                ? t("Saving...")

                                : editingId

                                ? t("Save Changes")

                                : t("Add Product")}

                        </button>



                        {editingId && (

                            <button

                                type="button"

                                onClick={resetForm}

                                style={{

                                    padding: "12px 20px",

                                    border: "1px solid #34344a",

                                    borderRadius: 8,

                                    background: "#181827",

                                    color: "#fff",

                                }}

                            >

                                {t("Cancel Edit")}

                            </button>

                        )}

                    </div>

                </form>

            </section>



            <section>

                <div

                    style={{

                        display: "flex",

                        justifyContent: "space-between",

                        alignItems: "center",

                    }}

                >

                    <h2>{t("Products ({0})", products.length)}</h2>

                    <button

                        onClick={loadProducts}

                        disabled={loading}

                        style={{

                            padding: "9px 14px",

                            borderRadius: 8,

                            border: "1px solid #34344a",

                            background: "#181827",

                            color: "#fff",

                        }}

                    >

                        {t("Refresh")}

                    </button>

                </div>



                {loading ? (

                    <p>{t("Loading products...")}</p>

                ) : products.length === 0 ? (

                    <p style={{ color: "#a1a1aa" }}>

                        {t("No products found for this store yet.")}

                    </p>

                ) : (

                    <div

                        style={{

                            display: "grid",

                            gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",

                            gap: 18,

                        }}

                    >

                        {products.map((product) => {
                            const galleryImages = Array.isArray(product.images) && product.images.length
                                ? product.images
                                : (product.image ? [{ image_url: product.image, is_default: 1 }] : []);
                            const defaultIndex = Math.max(0, galleryImages.findIndex((image) => Number(image.is_default) === 1));
                            const selectedIndex = selectedImageIndexes[product.product_id] ?? defaultIndex;
                            const safeIndex = galleryImages.length ? Math.min(selectedIndex, galleryImages.length - 1) : 0;
                            const primaryImage = galleryImages[safeIndex]?.image_url;

                            const pricePreview = calculateDiscountPreview(
    product.selling_price,
    Number(product.discount_enabled) === 1,
    product.discount_type,
    product.discount_value
);

                            return (
                            <article

                                key={product.product_id}

                                style={{

                                    background: "#11111d",

                                    border: "1px solid #27273a",

                                    borderRadius: 12,

                                    padding: 16,

                                }}

                            >

                                {primaryImage ? (
                                    <div style={{ position: "relative" }}>
                                        <button
                                            type="button"
                                            onClick={() => { setSelectedProduct(product); setDetailImageIndex(safeIndex); }}
                                            aria-label={t("View product details")}
                                            style={{ display: "block", width: "100%", padding: 0, border: 0, background: "transparent", cursor: "pointer" }}
                                        >
                                            <img
                                                src={getImageUrl(primaryImage)}
                                                alt={pick(product.product_name_ar, product.product_name_en) || t("Product")}
                                                style={{ width: "100%", height: 170, objectFit: "contain", background: "#090912", borderRadius: 8 }}
                                            />
                                        </button>
                                        {galleryImages.length > 1 && (
                                            <>
                                                <button type="button" aria-label={t("Previous image")} onClick={() => setSelectedImageIndexes((old) => ({ ...old, [product.product_id]: (safeIndex - 1 + galleryImages.length) % galleryImages.length }))}
                                                    style={{ position: "absolute", left: 7, top: "50%", transform: "translateY(-50%)", border: 0, borderRadius: "50%", width: 30, height: 30, background: "#111827dd", color: "white", cursor: "pointer" }}>‹</button>
                                                <button type="button" aria-label={t("Next image")} onClick={() => setSelectedImageIndexes((old) => ({ ...old, [product.product_id]: (safeIndex + 1) % galleryImages.length }))}
                                                    style={{ position: "absolute", right: 7, top: "50%", transform: "translateY(-50%)", border: 0, borderRadius: "50%", width: 30, height: 30, background: "#111827dd", color: "white", cursor: "pointer" }}>›</button>
                                            </>
                                        )}
                                    </div>
                                ) : (

                                    <div

                                        style={{

                                            height: 170,

                                            display: "grid",

                                            placeItems: "center",

                                            background: "#090912",

                                            borderRadius: 8,

                                            color: "#71717a",

                                        }}

                                    >

                                        {t("No image")}

                                    </div>

                                )}

                                {galleryImages.length > 1 && (
                                    <div style={{ display: "flex", gap: 6, overflowX: "auto", marginTop: 8 }}>
                                        {galleryImages.map((image) => (
                                            <img
                                                key={image.image_id || image.image_url}
                                                src={getImageUrl(image.image_url)}
                                                alt={pick(product.product_name_ar, product.product_name_en) || t("Product")}
                                                title={Number(image.is_default) === 1 ? t("Default image") : t("Product image")}
                                                onClick={() => setSelectedImageIndexes((old) => ({ ...old, [product.product_id]: galleryImages.indexOf(image) }))}
                                                style={{
                                                    width: 48,
                                                    height: 42,
                                                    flex: "0 0 auto",
                                                    objectFit: "cover",
                                                    borderRadius: 5,
                                                    cursor: "pointer",
                                                    border: galleryImages.indexOf(image) === safeIndex ? "2px solid #a78bfa" : "1px solid #34344a",
                                                }}
                                            />
                                        ))}
                                    </div>
                                )}

                                <h3
                                    onClick={() => { setSelectedProduct(product); setDetailImageIndex(safeIndex); }}
                                    title={t("View product details")}
                                    style={{ cursor: "pointer", color: "#e9d5ff" }}
                                >
                                    {pick(product.product_name_ar, product.product_name_en) || t("Unnamed product")}
                                </h3>



                                {product.product_name_ar && product.product_name_en && (

                                    <p style={{ color: "#a1a1aa" }}>

                                        {product.product_name_en}

                                    </p>

                                )}



                                <div style={{ margin: "12px 0" }}>
    {pricePreview.discountAmount > 0 ? (
        <>
            <div
                style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 9,
                    flexWrap: "wrap",
                }}
            >
                <strong
                    style={{
                        color: "#86efac",
                        fontSize: 19,
                    }}
                >{t("{0} EGP", pricePreview.finalPrice.toLocaleString(locale()))}</strong>

                <span
                    style={{
                        color: "#a1a1aa",
                        textDecoration: "line-through",
                        fontSize: 13,
                    }}
                >{t("{0} EGP", pricePreview.originalPrice.toLocaleString(locale()))}</span>
            </div>

            <span
                style={{
                    display: "inline-block",
                    marginTop: 5,
                    padding: "4px 9px",
                    borderRadius: 5,
                    background: "#14532d",
                    color: "#bbf7d0",
                    fontSize: 12,
                }}
            >
                {t("Discount Active")}
            </span>
        </>
    ) : (
        <strong style={{ color: "#c4b5fd" }}>{t("{0} EGP", pricePreview.originalPrice.toLocaleString(locale()))}</strong>
    )}
</div>



                                <p style={{ color: "#a1a1aa" }}>{t("Stock: {0}", product.stock_quantity ?? 0)}</p>



                                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                                    <button
                                        type="button"
                                        onClick={() => { setSelectedProduct(product); setDetailImageIndex(safeIndex); }}
                                        style={{ flex: "1 1 100%", padding: 10, border: "1px solid #7c3aed", borderRadius: 7, background: "#2e1065", color: "#fff", cursor: "pointer" }}
                                    >
                                        {t("View details")}
                                    </button>
<button
    type="button"
    onClick={() => setTryOnProduct(product)}
    style={{
        flex: "1 1 100%",
        padding: 10,
        border: "1px solid #7c3aed",
        borderRadius: 7,
        background: "#1e1b4b",
        color: (TRYON_STATUS[product.tryon_status] || TRYON_STATUS.none).color,
        cursor: "pointer",
    }}
>{t("👕 {0} · المقاسات", (TRYON_STATUS[product.tryon_status] || TRYON_STATUS.none).text)}</button>

<button
    type="button"
    onClick={() => setVariantsProduct(product)}
    style={{
        flex: "1 1 100%",
        padding: 10,
        border: "1px solid #7c3aed",
        borderRadius: 7,
        background: "#312e81",
        color: "#fff",
        cursor: "pointer",
    }}
>
    {t("Manage Variants")}
</button>

<button
    type="button"
    onClick={() => openProductReviews(product)}
    style={{
        flex: "1 1 100%",
        padding: 10,
        border: "1px solid #d69e36",
        borderRadius: 7,
        background: "#422f0c",
        color: "#fcd34d",
        cursor: "pointer",
    }}
>
    {t("⭐ Product Reviews")}
</button>
                                    <button

                                        onClick={() => startEdit(product)}

                                        style={{

                                            flex: 1,

                                            padding: 10,

                                            border: 0,

                                            borderRadius: 7,

                                            background: "#5b21b6",

                                            color: "#fff",

                                        }}

                                    >

                                        {t("Edit")}

                                    </button>



                                    <button

                                        onClick={() => handleDelete(product)}

                                        style={{

                                            flex: 1,

                                            padding: 10,

                                            border: 0,

                                            borderRadius: 7,

                                            background: "#991b1b",

                                            color: "#fff",

                                        }}

                                    >

                                        {t("Delete")}

                                    </button>

                                </div>

                            </article>
                            );
                        })}

                    </div>

                )}

                {selectedProduct && (() => {
                    const detailImages = Array.isArray(selectedProduct.images) && selectedProduct.images.length
                        ? selectedProduct.images
                        : (selectedProduct.image ? [{ image_url: selectedProduct.image, is_default: 1 }] : []);
                    const imageIndex = detailImages.length ? ((detailImageIndex % detailImages.length) + detailImages.length) % detailImages.length : 0;
                    const detailImage = detailImages[imageIndex]?.image_url;
                    return (
                        <div role="presentation" onClick={() => setSelectedProduct(null)} style={{ position: "fixed", inset: 0, zIndex: 1000, background: "#000b", display: "grid", placeItems: "center", padding: 16 }}>
                            <div role="dialog" aria-modal="true" aria-label={t("Product details")} onClick={(event) => event.stopPropagation()} style={{ width: "min(760px, 100%)", maxHeight: "90vh", overflowY: "auto", background: "#11111d", border: "1px solid #34344a", borderRadius: 14, padding: 22, position: "relative" }}>
                                <button type="button" onClick={() => setSelectedProduct(null)} aria-label={t("Close details")} style={{ position: "absolute", top: 10, insetInlineEnd: 10, border: 0, borderRadius: 8, background: "#27273a", color: "white", padding: "8px 12px", cursor: "pointer" }}>✕</button>
                                <h2 style={{ marginTop: 4, paddingInlineEnd: 40 }}>{pick(selectedProduct.product_name_ar, selectedProduct.product_name_en) || t("Product details")}</h2>
                                {selectedProduct.product_name_ar && selectedProduct.product_name_en && <p style={{ color: "#a1a1aa" }}>{selectedProduct.product_name_en}</p>}
                                {detailImage ? (
                                    <div style={{ position: "relative", marginTop: 12 }}>
                                        <img src={getImageUrl(detailImage)} alt={pick(selectedProduct.product_name_ar, selectedProduct.product_name_en) || t("Product")} style={{ width: "100%", height: 320, objectFit: "contain", background: "#090912", borderRadius: 10 }} />
                                        {detailImages.length > 1 && <>
                                            <button type="button" onClick={() => setDetailImageIndex((imageIndex - 1 + detailImages.length) % detailImages.length)} aria-label={t("Previous detail image")} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", border: 0, borderRadius: "50%", width: 38, height: 38, background: "#111827dd", color: "white", cursor: "pointer", fontSize: 24 }}>‹</button>
                                            <button type="button" onClick={() => setDetailImageIndex((imageIndex + 1) % detailImages.length)} aria-label={t("Next detail image")} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", border: 0, borderRadius: "50%", width: 38, height: 38, background: "#111827dd", color: "white", cursor: "pointer", fontSize: 24 }}>›</button>
                                        </>}
                                    </div>
                                ) : <p style={{ color: "#a1a1aa" }}>{t("No image available.")}</p>}
                                {detailImages.length > 1 && <div style={{ display: "flex", gap: 8, overflowX: "auto", marginTop: 10 }}>{detailImages.map((image, index) => <button type="button" key={image.image_id || image.image_url || index} onClick={() => setDetailImageIndex(index)} style={{ padding: 3, borderRadius: 7, border: index === imageIndex ? "2px solid #a78bfa" : "1px solid #34344a", background: "transparent", cursor: "pointer" }}><img src={getImageUrl(image.image_url)} alt={t("Product image {0}", index + 1)} style={{ display: "block", width: 64, height: 54, objectFit: "cover", borderRadius: 4 }} /></button>)}</div>}
                               {(() => {
    const pricePreview = calculateDiscountPreview(
        selectedProduct.selling_price,
        Number(selectedProduct.discount_enabled) === 1,
        selectedProduct.discount_type,
        selectedProduct.discount_value
    );

    return (
        <div style={{ marginTop: 18, marginBottom: 12 }}>
            {pricePreview.discountAmount > 0 ? (
                <>
                    <div
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 12,
                            flexWrap: "wrap",
                        }}
                    >
                        <strong
                            style={{
                                color: "#86efac",
                                fontSize: 25,
                            }}
                        >{t("{0} EGP", pricePreview.finalPrice.toLocaleString(locale()))}</strong>

                        <span
                            style={{
                                color: "#a1a1aa",
                                textDecoration: "line-through",
                            }}
                        >{t("{0} EGP", pricePreview.originalPrice.toLocaleString(locale()))}</span>
                    </div>

                    <p style={{ color: "#86efac", fontSize: 13 }}>{t("You save {0} EGP", pricePreview.discountAmount.toLocaleString(locale()))}</p>
                </>
            ) : (
                <strong style={{ color: "#c4b5fd", fontSize: 20 }}>{t("{0} EGP", pricePreview.originalPrice.toLocaleString(locale()))}</strong>
            )}
        </div>
    );
})()}
                                <p style={{ color: "#a1a1aa" }}>{t("Stock: {0}", selectedProduct.stock_quantity ?? 0)}</p>
                                <h3>{t("Description")}</h3>
                                <p style={{ whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{pick(selectedProduct.description_ar, selectedProduct.description_en) || t("No description available.")}</p>
                            </div>
                        </div>
                    );
                })()}
{tryOnProduct && (
    <ProductTryOnManager
        product={tryOnProduct}
        token={token}
        onClose={() => setTryOnProduct(null)}
        onChanged={loadProducts}
    />
)}

{variantsProduct && (
    <ProductVariantsManager
        product={variantsProduct}
        token={token}
        onClose={() => setVariantsProduct(null)}
    />
)}


{reviewsProduct && (
    <div
        role="presentation"
        onClick={closeProductReviews}
        style={{
            position: "fixed",
            inset: 0,
            zIndex: 1200,
            background: "#000c",
            display: "grid",
            placeItems: "center",
            padding: 16,
        }}
    >
        <div
            role="dialog"
            aria-modal="true"
            aria-label={t("Product reviews")}
            onClick={(event) => event.stopPropagation()}
            style={{
                width: "min(750px, 100%)",
                maxHeight: "90vh",
                overflowY: "auto",
                background: "#11111d",
                border: "1px solid #34344a",
                borderRadius: 14,
                padding: 22,
                position: "relative",
                color: "#fff",
            }}
        >
            <button
                type="button"
                onClick={closeProductReviews}
                style={{
                    position: "absolute",
                    top: 14,
                    insetInlineEnd: 14,
                    border: 0,
                    borderRadius: 8,
                    background: "#27273a",
                    color: "#fff",
                    padding: "8px 12px",
                    cursor: "pointer",
                }}
            >
                ✕
            </button>

            <h2 style={{ marginTop: 4, paddingInlineEnd: 45 }}>
                {t("Product Reviews")}
            </h2>

            <p style={{ color: "#c4b5fd" }}>
                {pick(reviewsProduct.product_name_ar, reviewsProduct.product_name_en)}
            </p>

            {reviewsLoading && (
                <p style={{ color: "#a1a1aa" }}>
                    {t("Loading reviews...")}
                </p>
            )}

            {reviewsError && (
                <div
                    role="alert"
                    style={{
                        padding: 12,
                        borderRadius: 8,
                        background: "#3b1111",
                        color: "#fecaca",
                    }}
                >
                    {reviewsError}
                </div>
            )}

            {!reviewsLoading && !reviewsError && reviewsData && (() => {
                const summary = reviewsData.summary || {};
                const reviews = Array.isArray(summary.reviews)
                    ? summary.reviews
                    : [];

                const average = Number(summary.average_rating || 0);
                const count = Number(summary.reviews_count || 0);
                const breakdown = summary.rating_breakdown || {};

                return (
                    <>
                        {/* Rating Summary */}
                        <div
                            style={{
                                display: "grid",
                                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                                gap: 16,
                                background: "#090912",
                                border: "1px solid #34344a",
                                borderRadius: 12,
                                padding: 18,
                                marginTop: 18,
                            }}
                        >
                            <div>
                                <div
                                    style={{
                                        fontSize: 42,
                                        fontWeight: 700,
                                        color: "#fbbf24",
                                    }}
                                >
                                    {average.toFixed(1)}
                                    <span style={{ fontSize: 17, color: "#a1a1aa" }}>
                                        / 5
                                    </span>
                                </div>

                                <div style={{ color: "#fbbf24", fontSize: 22 }}>
                                    {"★".repeat(Math.round(average))}
                                    <span style={{ color: "#34344a" }}>
                                        {"★".repeat(5 - Math.round(average))}
                                    </span>
                                </div>

                                <p style={{ color: "#a1a1aa", marginBottom: 0 }}>
                                    {count} {count === 1 ? t("Review") : t("Reviews")}
                                </p>
                            </div>

                            <div>
                                {[5, 4, 3, 2, 1].map((star) => {
                                    const starCount = Number(
                                        breakdown[star] || 0
                                    );

                                    const percentage = count > 0
                                        ? (starCount / count) * 100
                                        : 0;

                                    return (
                                        <div
                                            key={star}
                                            style={{
                                                display: "flex",
                                                alignItems: "center",
                                                gap: 8,
                                                marginBottom: 7,
                                            }}
                                        >
                                            <span
                                                style={{
                                                    width: 35,
                                                    color: "#fbbf24",
                                                    fontSize: 13,
                                                }}
                                            >
                                                {star} ★
                                            </span>

                                            <div
                                                style={{
                                                    flex: 1,
                                                    height: 8,
                                                    background: "#34344a",
                                                    borderRadius: 10,
                                                    overflow: "hidden",
                                                }}
                                            >
                                                <div
                                                    style={{
                                                        width: `${percentage}%`,
                                                        height: "100%",
                                                        background: "#fbbf24",
                                                        borderRadius: 10,
                                                    }}
                                                />
                                            </div>

                                            <span
                                                style={{
                                                    width: 25,
                                                    color: "#a1a1aa",
                                                    fontSize: 12,
                                                    textAlign: "start",
                                                }}
                                            >
                                                {starCount}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Reviews List */}
                        <h3 style={{ marginTop: 25 }}>{t("Customer Feedback ({0})", reviews.length)}</h3>

                        {reviews.length === 0 ? (
                            <div
                                style={{
                                    padding: 25,
                                    textAlign: "center",
                                    background: "#090912",
                                    borderRadius: 10,
                                    color: "#a1a1aa",
                                }}
                            >
                                <div style={{ fontSize: 35 }}>☆</div>
                                {t("No reviews for this product yet.")}
                            </div>
                        ) : (
                            <div
                                style={{
                                    display: "grid",
                                    gap: 12,
                                    marginTop: 12,
                                }}
                            >
                                {reviews.map((review) => (
                                    <article
                                        key={review.review_id}
                                        style={{
                                            background: "#090912",
                                            border: "1px solid #27273a",
                                            borderRadius: 10,
                                            padding: 16,
                                        }}
                                    >
                                        <div
                                            style={{
                                                display: "flex",
                                                justifyContent: "space-between",
                                                alignItems: "center",
                                                flexWrap: "wrap",
                                                gap: 8,
                                            }}
                                        >
                                            <strong style={{ color: "#c4b5fd" }}>
                                                {t("Verified Customer")}
                                            </strong>

                                            <span
                                                style={{
                                                    color: "#a1a1aa",
                                                    fontSize: 12,
                                                }}
                                            >
                                                {review.created_at
                                                    ? new Date(
                                                        review.created_at.replace(" ", "T")
                                                    ).toLocaleDateString(locale())
                                                    : ""}
                                            </span>
                                        </div>

                                        <div
                                            style={{
                                                color: "#fbbf24",
                                                fontSize: 20,
                                                marginTop: 8,
                                            }}
                                        >
                                            {"★".repeat(
                                                Math.min(5, Math.max(0, Number(review.rating) || 0))
                                            )}
                                            <span style={{ color: "#34344a" }}>
                                                {"★".repeat(
                                                    5 - Math.min(5, Math.max(0, Number(review.rating) || 0))
                                                )}
                                            </span>
                                        </div>

                                        {review.review_title && (
                                            <h4 style={{ margin: "10px 0 5px" }}>
                                                {review.review_title}
                                            </h4>
                                        )}

                                        <p
                                            style={{
                                                color: "#d4d4d8",
                                                lineHeight: 1.7,
                                                whiteSpace: "pre-wrap",
                                                marginBottom: 8,
                                            }}
                                        >
                                            {review.review_text || t("No written comment.")}
                                        </p>

                                        {Number(review.is_verified_purchase) === 1 && (
                                            <span
                                                style={{
                                                    color: "#86efac",
                                                    fontSize: 12,
                                                }}
                                            >
                                                {t("✓ Verified Purchase")}
                                            </span>
                                        )}
                                    </article>
                                ))}
                            </div>
                        )}
                    </>
                );
            })()}
        </div>
    </div>
)}

            </section>

        </main>

    );

}
