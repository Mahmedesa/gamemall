
import { useCallback, useEffect, useState } from "react";
import "./MyOrders.css";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Suspense } from "react";
import ProductDisplay from "../ProductDisplay";
import { API_ROOT } from "../../../Api/serverBase";

const API_BASE_URL = API_ROOT;

const SERVER_BASE_URL = API_BASE_URL.replace(/\/public\/?$/, "");

const getAssetUrl = (path) => {
    if (!path) return null;

    if (/^https?:\/\//i.test(path)) {
        return path;
    }

    const cleanPath = String(path)
        .replace(/\\/g, "/")
        .replace(/^\/+/, "")
        .replace(/^server\//i, "");

    return `${SERVER_BASE_URL}/${cleanPath}`;
};

export default function MyOrders({ token, onClose }) {
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [selectedOrder, setSelectedOrder] = useState(null);
    const [detailsLoading, setDetailsLoading] = useState(false);
    const [detailsError, setDetailsError] = useState("");

    const [myReviews, setMyReviews] = useState([]);
const [reviewingProductId, setReviewingProductId] = useState(null);
const [reviewRating, setReviewRating] = useState(5);
const [reviewTitle, setReviewTitle] = useState("");
const [reviewText, setReviewText] = useState("");
const [reviewSubmitting, setReviewSubmitting] = useState(false);
const [reviewError, setReviewError] = useState("");
const [reviewSuccess, setReviewSuccess] = useState("");
const [myStoreReviews, setMyStoreReviews] = useState([]);
const [storeReviewRating, setStoreReviewRating] = useState(5);
const [storeReviewText, setStoreReviewText] = useState("");
const [storeReviewSubmitting, setStoreReviewSubmitting] = useState(false);
const [storeReviewError, setStoreReviewError] = useState("");
const [storeReviewSuccess, setStoreReviewSuccess] = useState("");

    const request = async (endpoint) => {
        const response = await fetch(`${API_BASE_URL}${endpoint}`, {
            headers: {
                Accept: "application/json",
                Authorization: `Bearer ${token}`,
            },
        });

        const result = await response.json();

        if (!response.ok || result.success === false) {
            throw new Error(result.message || "حدث خطأ أثناء تحميل الطلبات");
        }

        return result;
    };

    const loadOrders = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const result = await request("/api/customer/orders");
            setOrders(result.data || []);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [token]);

    const loadMyReviews = useCallback(async () => {
    try {
        const result = await request("/api/customer/reviews");

        const reviews = Array.isArray(result.data)
            ? result.data
            : result.data?.reviews || [];

        setMyReviews(reviews);
    } catch (err) {
        console.error("Failed to load customer reviews:", err);
    }
}, [token]);

const loadMyStoreReviews = useCallback(async () => {
    try {
        const result = await request("/api/customer/store-reviews");

        const reviews = Array.isArray(result.data)
            ? result.data
            : result.data?.reviews || [];

        setMyStoreReviews(reviews);
    } catch (err) {
        console.error("Failed to load store reviews:", err);
    }
}, [token]);

    useEffect(() => {
    loadOrders();
    loadMyReviews();
    loadMyStoreReviews();
}, [loadOrders, loadMyReviews, loadMyStoreReviews]);
    const openOrderDetails = async (orderId) => {
        try {
            setDetailsLoading(true);
            setSelectedOrder(null);
            setDetailsError("");

            const result = await request(
                `/api/orders/show?order_id=${orderId}`
            );

            setSelectedOrder(result.data);
        } catch (err) {
            setError(err.message);
            setDetailsError(err.message);
        } finally {
            setDetailsLoading(false);
        }
    };

    const [cancelLoading, setCancelLoading] = useState(false);

const cancelOrder = async () => {
    if (!selectedOrder) return;

    const confirmed = window.confirm(
        "هل أنت متأكد من إلغاء هذا الطلب؟ لا يمكن التراجع عن هذا الإجراء."
    );

    if (!confirmed) return;

    try {
        setCancelLoading(true);
        setDetailsError("");

        const response = await fetch(
            `${API_BASE_URL}/api/customer/orders/cancel`,
            {
                method: "POST",
                headers: {
                    Accept: "application/json",
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    order_id: selectedOrder.order_id,
                }),
            }
        );

        const result = await response.json();

        if (!response.ok || result.success === false) {
            throw new Error(result.message || "تعذر إلغاء الطلب");
        }

        // تحديث قائمة الطلبات
        await loadOrders();

        // إعادة تحميل التفاصيل بالحالة الجديدة
        const details = await request(
            `/api/orders/show?order_id=${selectedOrder.order_id}`
        );

        setSelectedOrder(details.data);
    } catch (err) {
        setDetailsError(err.message);
    } finally {
        setCancelLoading(false);
    }
};

    const formatPrice = (value) =>
        `${Number(value || 0).toFixed(2)} EGP`;

    const statusLabels = {
        PENDING: "في انتظار التأكيد",
        CONFIRMED: "تم تأكيد الطلب",
        PROCESSING: "جاري التجهيز",
        SHIPPED: "تم الشحن",
        DELIVERED: "تم التوصيل",
        CANCELLED: "ملغي",
    };

    const paymentLabels = {
        PAID: "مدفوع",
        UNPAID: "غير مدفوع",
    };

    const submitReview = async (productId, storeId) => {
    if (!productId || !storeId) {
        setReviewError("بيانات المنتج أو المتجر غير متاحة");
        return;
    }

    if (reviewRating < 1 || reviewRating > 5) {
        setReviewError("اختار تقييم من نجمة إلى خمس نجوم");
        return;
    }

    try {
        setReviewSubmitting(true);
        setReviewError("");
        setReviewSuccess("");

        const response = await fetch(
            `${API_BASE_URL}/api/customer/reviews`,
            {
                method: "POST",
                headers: {
                    Accept: "application/json",
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    product_id: Number(productId),
                    rating: Number(reviewRating),
                    title: reviewTitle.trim(),
                    text: reviewText.trim(),
                }),
            }
        );

        const result = await response.json();

        if (!response.ok || result.success === false) {
            throw new Error(result.message || "تعذر إرسال التقييم");
        }

        setReviewSuccess("تم إرسال تقييمك بنجاح");

        await loadMyReviews();

        setReviewingProductId(null);
        setReviewRating(5);
        setReviewTitle("");
        setReviewText("");

    } catch (err) {
        setReviewError(err.message);
    } finally {
        setReviewSubmitting(false);
    }
};

const submitStoreReview = async () => {
    if (!selectedOrder || selectedOrder.order_status !== "DELIVERED") {
        setStoreReviewError("يمكنك تقييم المتجر بعد استلام الطلب فقط");
        return;
    }

    try {
        setStoreReviewSubmitting(true);
        setStoreReviewError("");
        setStoreReviewSuccess("");

        const response = await fetch(
            `${API_BASE_URL}/api/customer/store-reviews`,
            {
                method: "POST",
                headers: {
                    Accept: "application/json",
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    order_id: Number(selectedOrder.order_id),
                    rating: Number(storeReviewRating),
                    review_text: storeReviewText.trim(),
                }),
            }
        );

        const result = await response.json();

        if (!response.ok || result.success === false) {
            throw new Error(result.message || "تعذر إرسال تقييم المتجر");
        }

        await loadMyStoreReviews();

        setStoreReviewSuccess("تم إرسال تقييم المتجر بنجاح");
        setStoreReviewRating(5);
        setStoreReviewText("");

    } catch (err) {
        setStoreReviewError(err.message);
    } finally {
        setStoreReviewSubmitting(false);
    }
};

    return (
        <div className="my-orders-overlay" onClick={onClose}>
            <section
                className="my-orders-panel"
                dir="rtl"
                onClick={(e) => e.stopPropagation()}
            >
                <header className="my-orders-header">
                    <div>
                        <h2>📦 طلباتي</h2>
                        <span>{orders.length} طلب</span>
                    </div>

                    <button onClick={onClose}>✕</button>
                </header>

                {loading ? (
                    <div className="my-orders-message">
                        جاري تحميل طلباتك...
                    </div>
                ) : error ? (
                    <div className="my-orders-message my-orders-error">
                        {error}
                        <button onClick={loadOrders}>إعادة المحاولة</button>
                    </div>
                ) : orders.length === 0 ? (
                    <div className="my-orders-empty">
                        <div>🛍️</div>
                        <h3>لا توجد طلبات حتى الآن</h3>
                        <p>ابدأ التسوق واستمتع بتجربة XCity Mall</p>
                    </div>
                ) : (
                    <div className="my-orders-list">
                        {orders.map((order) => (
                            <article
                                className="my-order-card"
                                key={order.order_id}
                            >
                                <div className="my-order-top">
                                    <div>
                                        <span>رقم الطلب</span>
                                        <strong>{order.order_code}</strong>
                                    </div>

                                    <span className={`order-status status-${order.order_status?.toLowerCase()}`}>
                                        {statusLabels[order.order_status] || order.order_status}
                                    </span>
                                </div>

                                <div className="my-order-info">
                                    <div>
                                        <span>تاريخ الطلب</span>
                                        <strong>{order.order_date}</strong>
                                    </div>

                                    <div>
                                        <span>الإجمالي</span>
                                        <strong>{formatPrice(order.total_amount)}</strong>
                                    </div>

                                    <div>
                                        <span>حالة الدفع</span>
                                        <strong>{paymentLabels[order.payment_status] || order.payment_status}</strong>
                                    </div>
                                </div>

                                <button
                                    className="my-order-details-btn"
                                    onClick={() => openOrderDetails(order.order_id)}
                                >
                                    عرض تفاصيل الطلب
                                </button>
                            </article>
                        ))}
                    </div>
                )}

                {detailsLoading && (
                    <div className="my-order-details-overlay">
                        جاري تحميل تفاصيل الطلب...
                    </div>
                )}

                {selectedOrder && (
                    <div
                        className="my-order-details-overlay"
                        onClick={() => setSelectedOrder(null)}
                    >
                        <div
                            className="my-order-details"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <button
                                className="my-order-details-close"
                                onClick={() => setSelectedOrder(null)}
                            >
                                ✕
                            </button>

                            <h3>تفاصيل الطلب</h3>

                            <p>
                                رقم الطلب: <strong>{selectedOrder.order_code}</strong>
                            </p>

                            {["PENDING", "CONFIRMED", "PROCESSING"].includes(
    selectedOrder.order_status
) && selectedOrder.payment_status === "UNPAID" && (
    <button
        className="cancel-order-btn"
        onClick={cancelOrder}
        disabled={cancelLoading}
    >
        {cancelLoading ? "جاري إلغاء الطلب..." : "إلغاء الطلب"}
    </button>
)}

{detailsError && (
    <p className="my-orders-error">
        {detailsError}
    </p>
)}

                            <div className="order-tracking">
    <h4>متابعة حالة الطلب</h4>

    {selectedOrder.order_status === "CANCELLED" ? (
        <div className="tracking-cancelled">
            <span>✕</span>
            <strong>تم إلغاء الطلب</strong>
        </div>
    ) : (
        <div className="tracking-steps">
            {[
                { key: "PENDING", label: "تم إنشاء الطلب", icon: "📝" },
                { key: "CONFIRMED", label: "تم التأكيد", icon: "✓" },
                { key: "PROCESSING", label: "جاري التجهيز", icon: "📦" },
                { key: "SHIPPED", label: "تم الشحن", icon: "🚚" },
                { key: "DELIVERED", label: "تم التوصيل", icon: "🏠" },
            ].map((step, index, steps) => {
                const currentIndex = steps.findIndex(
                    (item) => item.key === selectedOrder.order_status
                );

                const completed = index <= currentIndex;

                return (
                    <div
                        className={`tracking-step ${completed ? "completed" : ""}`}
                        key={step.key}
                    >
                        <div className="tracking-icon">
                            {step.icon}
                        </div>

                        <div className="tracking-label">
                            {step.label}
                        </div>

                        {index !== steps.length - 1 && (
                            <div className={`tracking-line ${index < currentIndex ? "active" : ""}`} />
                        )}
                    </div>
                );
            })}
        </div>
    )}
</div>

                            <p>
                                طريقة الدفع:{" "}
                                <strong>
                                    {selectedOrder.payment_method?.payment_name_AR || "غير محدد"}
                                </strong>
                            </p>

                            <p>
                                العنوان:{" "}
                                <strong>
                                    {selectedOrder.shipping_address?.full_address || "غير متاح"}
                                </strong>
                            </p>
                            {selectedOrder.order_status === "DELIVERED" && (() => {
    const alreadyReviewed = myStoreReviews.some(
        (review) =>
            Number(review.order_id) === Number(selectedOrder.order_id)
    );

    return (
        <div className="store-review-section">
            <h4>⭐ قيّم تجربتك مع المتجر</h4>

            {alreadyReviewed ? (
    <div className="review-completed">
        <span>✓</span>
        {storeReviewSuccess || "تم تقييم هذا المتجر لهذا الطلب بالفعل"}
    </div>
) : (
                <div className="store-review-form">
                    <p>
                        شاركنا رأيك في تجربة الشراء والتعامل مع المتجر
                    </p>

                    <label>تقييم المتجر</label>

                    <div className="store-review-stars">
                        {[1, 2, 3, 4, 5].map((star) => (
                            <button
                                type="button"
                                key={star}
                                className={
                                    star <= storeReviewRating ? "active" : ""
                                }
                                onClick={() => setStoreReviewRating(star)}
                                disabled={storeReviewSubmitting}
                            >
                                ★
                            </button>
                        ))}
                    </div>

                    <label>اكتب رأيك (اختياري)</label>

                    <textarea
                        value={storeReviewText}
                        onChange={(e) => setStoreReviewText(e.target.value)}
                        placeholder="كيف كانت تجربتك مع المتجر؟"
                        rows={4}
                        maxLength={2000}
                        disabled={storeReviewSubmitting}
                    />

                    {storeReviewError && (
                        <p className="review-error">
                            {storeReviewError}
                        </p>
                    )}

                    {storeReviewSuccess && (
                        <p className="store-review-success">
                            {storeReviewSuccess}
                        </p>
                    )}

                    <button
                        className="submit-review-btn"
                        onClick={submitStoreReview}
                        disabled={storeReviewSubmitting}
                    >
                        {storeReviewSubmitting
                            ? "جاري إرسال التقييم..."
                            : "إرسال تقييم المتجر"}
                    </button>
                </div>
            )}
        </div>
    );
})()}

                            <h4>المنتجات</h4>

                            {selectedOrder.items?.map((item) => {
    const imageUrl = getAssetUrl(item.image);
    const modelUrl = getAssetUrl(item.model_url);

    const alreadyReviewed = myReviews.some(
        (review) =>
            Number(review.product_id) === Number(item.product_id) &&
            Number(review.store_id) === Number(selectedOrder.store_id)
    );

    return (
        <div
            className="my-order-product"
            key={item.order_item_id}
        >
            <strong>
                {item.product_name_ar ||
                    item.product_name_en ||
                    `منتج #${item.product_id}`}
            </strong>

            {(imageUrl || modelUrl) && (
                <div className="my-order-product-media">
                    {imageUrl && (
                        <div className="my-order-product-image">
                            <img
                                src={imageUrl}
                                alt={item.product_name_ar || "Product"}
                                onError={(e) => {
                                    e.currentTarget.style.display = "none";
                                }}
                            />
                        </div>
                    )}

                    {modelUrl && (
                        <div className="my-order-product-model">
                            <Canvas
                                camera={{
                                    position: [1.5, 1.2, 2],
                                    fov: 45,
                                }}
                            >
                                <ambientLight intensity={1.5} />
                                <directionalLight
                                    position={[3, 4, 5]}
                                    intensity={2}
                                />

                                <Suspense fallback={null}>
                                    <ProductDisplay
                                        modelUrl={modelUrl}
                                        name=""
                                    />
                                </Suspense>

                                <OrbitControls
                                    enablePan={false}
                                    minDistance={1}
                                    maxDistance={5}
                                />
                            </Canvas>
                        </div>
                    )}
                </div>
            )}

            {Array.isArray(item.attributes) &&
                item.attributes.length > 0 && (
                    <div className="my-order-product-attributes">
                        {item.attributes.map((attribute, index) => (
                            <span
                                key={`${attribute.attribute_id}-${attribute.value_id ?? index}`}
                            >
                                <strong>
                                    {attribute.attribute_name_ar ||
                                        attribute.attribute_name_en}
                                </strong>
                                {" : "}
                                {attribute.value_name_ar ||
                                    attribute.value_name_en}
                            </span>
                        ))}
                    </div>
                )}

            {item.color_name_snapshot && (
                <span>
                    اللون: {item.color_name_snapshot}
                </span>
            )}

            {item.size_snapshot && (
                <span>
                    المقاس: {item.size_snapshot}
                </span>
            )}

           <span>الكمية: {Number(item.quantity)}</span>

<span>{formatPrice(item.total_amount)}</span>

{/* Product Review */}
{selectedOrder.order_status === "DELIVERED" && (
    <div className="product-review-section">

        {alreadyReviewed ? (
            <div className="review-completed">
                <span>✓</span>
                تم التقييم
            </div>
        ) : (
            <>
                <button
                    className="review-product-btn"
                    onClick={() => {
                        setReviewingProductId(
                            reviewingProductId === item.product_id
                                ? null
                                : item.product_id
                        );

                        setReviewRating(5);
                        setReviewTitle("");
                        setReviewText("");
                        setReviewError("");
                        setReviewSuccess("");
                    }}
                >
                    ⭐ قيّم المنتج
                </button>

                {reviewingProductId === item.product_id && (
                    <div className="product-review-form">

                        <h4>قيّم تجربتك مع المنتج</h4>

                        <label>التقييم</label>

                        <div className="review-stars">
                            {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                    type="button"
                                    key={star}
                                    className={
                                        star <= reviewRating
                                            ? "active"
                                            : ""
                                    }
                                    onClick={() => setReviewRating(star)}
                                >
                                    ★
                                </button>
                            ))}
                        </div>

                        <label>عنوان التقييم</label>

                        <input
                            type="text"
                            value={reviewTitle}
                            onChange={(e) =>
                                setReviewTitle(e.target.value)
                            }
                            placeholder="مثلاً: منتج ممتاز"
                            maxLength={255}
                        />

                        <label>اكتب رأيك</label>

                        <textarea
                            value={reviewText}
                            onChange={(e) =>
                                setReviewText(e.target.value)
                            }
                            placeholder="شارك تجربتك مع المنتج..."
                            rows={4}
                        />

                        {reviewError && (
                           <p className="store-review-error">
                                {reviewError}
                            </p>
                        )}

                        <button
                            className="submit-review-btn"
                            disabled={reviewSubmitting}
                            onClick={() =>
                                submitReview(
                                    item.product_id,
                                    selectedOrder.store_id
                                )
                            }
                        >
                            {reviewSubmitting
                                ? "جاري إرسال التقييم..."
                                : "إرسال التقييم"}
                        </button>

                    </div>
                )}
            </>
        )}
    </div>
)}

            
        </div>
    );
})}
                            <div className="my-order-total">
                                <span>الإجمالي النهائي</span>
                                <strong>{formatPrice(selectedOrder.total_amount)}</strong>
                            </div>

                            {selectedOrder.notes && (
                                <p className="my-order-notes">
                                    ملاحظات: {selectedOrder.notes}
                                </p>
                            )}
                        </div>
                    </div>
                )}
            </section>
        </div>
    );
}
