
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import api from "../../Api/axios";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Suspense } from "react";
import ProductDisplay from "../../Componant/Mall/ProductDisplay";
import "./VendorOrdersPage.css";

const STATUS_LABELS = {
    PENDING: "قيد الانتظار",
    CONFIRMED: "تم التأكيد",
    PROCESSING: "قيد التجهيز",
    SHIPPED: "تم الشحن",
    DELIVERED: "تم التوصيل",
    CANCELLED: "ملغي",
};

const STATUS_ACTIONS = {
    PENDING: [
        { value: "CONFIRMED", label: "تأكيد الطلب" },
        { value: "CANCELLED", label: "إلغاء الطلب", danger: true },
    ],
    CONFIRMED: [
        { value: "PROCESSING", label: "بدء التجهيز" },
        { value: "CANCELLED", label: "إلغاء الطلب", danger: true },
    ],
    PROCESSING: [
        { value: "SHIPPED", label: "تم الشحن" },
        { value: "CANCELLED", label: "إلغاء الطلب", danger: true },
    ],
    SHIPPED: [
        { value: "DELIVERED", label: "تأكيد التوصيل" },
    ],
};

const SERVER_BASE_URL = api.defaults.baseURL.replace(/\/public\/?$/, "");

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

const PAYMENT_LABELS = {
    PAID: "مدفوع",
    UNPAID: "غير مدفوع",
};

function getOrdersFromResponse(responseData) {
    const data = responseData?.data;

    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.orders)) return data.orders;
    if (Array.isArray(data?.data)) return data.data;

    return [];
}

function isCashPayment(order) {
    return (
        Number(order.payment_method_id) === 1 ||
        String(order.payment_method || "").toLowerCase() === "cash"
    );
}

function formatDate(date) {
    if (!date) return "غير متاح";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return date;

    return parsedDate.toLocaleString("ar-EG");
}

function VendorOrdersPage() {
    const { storeId } = useParams();

    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [actionLoading, setActionLoading] = useState(null);
    const [selectedOrder, setSelectedOrder] = useState(null);
const [detailsLoading, setDetailsLoading] = useState(false);
const [shippingAmount, setShippingAmount] = useState("0");
const [shippingLoading, setShippingLoading] = useState(false);
const [shippingMessage, setShippingMessage] = useState("");

    const fetchOrders = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const response = await api.get(
                `/api/vendor/orders?store_id=${storeId}`
            );

            setOrders(getOrdersFromResponse(response.data));
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "حدث خطأ أثناء تحميل الطلبات"
            );
        } finally {
            setLoading(false);
        }
    }, [storeId]);

    const openOrderDetails = async (orderId) => {
    try {
        setDetailsLoading(true);
        setSelectedOrder(null);
        setError("");
        setShippingMessage("");

        const response = await api.get(
            `/api/orders/show?order_id=${orderId}`
        );

        const order = response.data?.data || null;

        setSelectedOrder(order);
        setShippingAmount(
            String(order?.shipping_amount ?? 0)
        );

    } catch (err) {
        setError(
            err.response?.data?.message ||
            "حدث خطأ أثناء تحميل تفاصيل الطلب"
        );
    } finally {
        setDetailsLoading(false);
    }
};

const updateShipping = async () => {
    if (!selectedOrder) return;

    const amount = Number(shippingAmount);

    if (!Number.isFinite(amount) || amount < 0 || amount > 1000000) {
        setShippingMessage("أدخل قيمة شحن صحيحة");
        return;
    }

    try {
        setShippingLoading(true);
        setShippingMessage("");
        setError("");

        await api.post("/api/vendor/orders/update-shipping", {
            order_id: selectedOrder.order_id,
            shipping_amount: amount,
        });

        const response = await api.get(
            `/api/orders/show?order_id=${selectedOrder.order_id}`
        );

        const updatedOrder = response.data?.data || null;

        setSelectedOrder(updatedOrder);

        setShippingAmount(
            String(updatedOrder?.shipping_amount ?? amount)
        );

        setShippingMessage("تم حفظ مصاريف الشحن وتحديث الإجمالي بنجاح");

        await fetchOrders();

    } catch (err) {
        setShippingMessage(
            err.response?.data?.message ||
            "حدث خطأ أثناء حفظ مصاريف الشحن"
        );
    } finally {
        setShippingLoading(false);
    }
};

    useEffect(() => {
        fetchOrders();
    }, [fetchOrders]);

    const updateOrderStatus = async (orderId, status) => {
        try {
            setActionLoading(orderId);
            setError("");

            await api.post("/api/vendor/orders/update-status", {
                order_id: orderId,
                status,
            });

            await fetchOrders();
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "لم نتمكن من تحديث حالة الطلب"
            );
        } finally {
            setActionLoading(null);
        }
    };

    const confirmCashPayment = async (orderId) => {
        try {
            setActionLoading(orderId);
            setError("");

            await api.post("/api/vendor/orders/confirm-cash-payment", {
                order_id: orderId,
            });

            await fetchOrders();
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "لم نتمكن من تأكيد الدفع"
            );
        } finally {
            setActionLoading(null);
        }
    };

    return (
        <div className="vendor-orders-page" dir="rtl">
            <header className="orders-header">
                <div>
                    <span className="orders-eyebrow">XCity Mall / VENDOR</span>
                    <h1>إدارة الطلبات</h1>
                    <p>متابعة وإدارة طلبات هذا المحل</p>
                </div>

                <div className="orders-header-actions">
                    <Link
                        to={`/vendor/store/${storeId}`}
                        className="orders-back-btn"
                    >
                        العودة للمحل
                    </Link>

                    <button
                        className="orders-refresh-btn"
                        onClick={fetchOrders}
                        disabled={loading}
                    >
                        تحديث الطلبات
                    </button>
                </div>
            </header>

            <div className="orders-summary">
                <div className="orders-summary-card">
                    <span>إجمالي الطلبات</span>
                    <strong>{orders.length}</strong>
                </div>

                <div className="orders-summary-card">
                    <span>طلبات قيد الانتظار</span>
                    <strong>
                        {orders.filter(
                            (order) => order.order_status === "PENDING"
                        ).length}
                    </strong>
                </div>

                <div className="orders-summary-card">
                    <span>طلبات تم توصيلها</span>
                    <strong>
                        {orders.filter(
                            (order) => order.order_status === "DELIVERED"
                        ).length}
                    </strong>
                </div>
            </div>

            {error && (
                <div className="orders-error">
                    {error}
                </div>
            )}

            {loading ? (
                <div className="orders-message">
                    جاري تحميل الطلبات...
                </div>
            ) : orders.length === 0 ? (
                <div className="orders-message">
                    <h3>لا توجد طلبات حتى الآن</h3>
                    <p>عندما يطلب أحد العملاء منتجات من هذا المحل ستظهر هنا.</p>
                </div>
            ) : (
                <div className="orders-list">
                    {orders.map((order) => {
                        const orderId = order.order_id;
                        const status = order.order_status;
                        const actions = STATUS_ACTIONS[status] || [];
                        const isBusy = actionLoading === orderId;
                        const canConfirmCash =
                            status === "DELIVERED" &&
                            order.payment_status === "UNPAID" &&
                            isCashPayment(order);

                        return (
                            <article
                                className="vendor-order-card"
                                key={orderId}
                            >
                                <div className="order-card-header">
                                    <div>
                                        <span className="order-number">
                                            رقم الطلب: {order.order_code || orderId}
                                        </span>
                                        <span className="order-date">
                                            {formatDate(order.order_date)}
                                        </span>
                                    </div>

                                    <span
                                        className={`order-status status-${String(status).toLowerCase()}`}
                                    >
                                        {STATUS_LABELS[status] || status}
                                    </span>
                                </div>

                                <div className="order-details">
                                    <div>
                                        <span>رقم العميل</span>
                                        <strong>{order.customer_id ?? "—"}</strong>
                                    </div>

                                    <div>
                                        <span>الإجمالي</span>
                                        <strong>
                                            { order.total_amount ?? "—"}{" "}
                                            {order.currency || "EGP"}
                                        </strong>
                                    </div>

                                    <div>
                                        <span>طريقة الدفع</span>
                                        <strong>
                                            {isCashPayment(order)
                                                ? "نقدي عند الاستلام"
                                                : order.payment_method || `رقم ${order.payment_method_id ?? "—"}`}
                                        </strong>
                                    </div>

                                    <div>
                                        <span>حالة الدفع</span>
                                        <strong
                                            className={
                                                order.payment_status === "PAID"
                                                    ? "payment-paid"
                                                    : "payment-unpaid"
                                            }
                                        >
                                            {PAYMENT_LABELS[order.payment_status] ||
                                                order.payment_status ||
                                                "غير محدد"}
                                        </strong>
                                    </div>
                                </div>

                                {order.notes && (
                                    <div className="order-notes">
                                        <span>ملاحظات العميل:</span>
                                        <p>{order.notes}</p>
                                    </div>
                                )}

                                <div className="order-actions">
                                    <button
    className="order-action-btn details-btn"
    onClick={() => openOrderDetails(orderId)}
>
    تفاصيل الطلب
</button>
                                    {actions.map((action) => (
                                        <button
                                            key={action.value}
                                            className={
                                                action.danger
                                                    ? "order-action-btn danger"
                                                    : "order-action-btn"
                                            }
                                            disabled={isBusy}
                                            onClick={() =>
                                                updateOrderStatus(
                                                    orderId,
                                                    action.value
                                                )
                                            }
                                        >
                                            {isBusy
                                                ? "جاري التنفيذ..."
                                                : action.label}
                                        </button>
                                    ))}

                                    {canConfirmCash && (
                                        <button
                                            className="order-action-btn payment-confirm-btn"
                                            disabled={isBusy}
                                            onClick={() =>
                                                confirmCashPayment(orderId)
                                            }
                                        >
                                            {isBusy
                                                ? "جاري التأكيد..."
                                                : "تأكيد استلام الدفع النقدي"}
                                        </button>
                                    )}

                                    {status === "DELIVERED" &&
                                        order.payment_status === "PAID" && (
                                            <span className="order-completed">
                                                تم تسليم الطلب والدفع
                                            </span>
                                        )}

                                    {status === "CANCELLED" && (
                                        <span className="order-completed">
                                            هذا الطلب ملغي
                                        </span>
                                    )}
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}

{detailsLoading && (
    <div className="order-details-overlay">
        <div className="order-details-modal">
            جاري تحميل تفاصيل الطلب...
        </div>
    </div>
)}

{selectedOrder && (
    <div
        className="order-details-overlay"
        onClick={() => setSelectedOrder(null)}
    >
        <div
            className="order-details-modal"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
        >
            <div className="details-modal-header">
                <div>
                    <span>ORDER DETAILS</span>
                    <h2>{selectedOrder.order_code}</h2>
                </div>

                <button
                    className="details-close-btn"
                    onClick={() => setSelectedOrder(null)}
                >
                    ✕
                </button>
            </div>

            <div className="details-info-grid">
                <div>
                    <span>رقم الطلب</span>
                    <strong>{selectedOrder.order_id}</strong>
                </div>

                <div>
                    <span>رقم العميل</span>
                    <strong>{selectedOrder.customer_id}</strong>
                </div>

                <div>
                    <span>تاريخ الطلب</span>
                    <strong>{formatDate(selectedOrder.order_date)}</strong>
                </div>

                <div>
                    <span>حالة الطلب</span>
                    <strong>
                        {STATUS_LABELS[selectedOrder.order_status] ||
                            selectedOrder.order_status}
                    </strong>
                </div>

                <div>
                    <span>حالة الدفع</span>
                    <strong>
                        {PAYMENT_LABELS[selectedOrder.payment_status] ||
                            selectedOrder.payment_status}
                    </strong>
                </div>

                <div>
    <span>طريقة الدفع</span>
    <strong>
        {selectedOrder.payment_method?.payment_name_AR ||
            selectedOrder.payment_method?.payment_name_EN ||
            "غير محددة"}
    </strong>
</div>
            </div>

            {/* Customer Details */}
<div className="details-extra-section">
    <h3 className="details-section-title">بيانات العميل</h3>

    <div className="details-info-grid">
        <div>
            <span>اسم العميل</span>
            <strong>
                {[selectedOrder.customer?.first_name,
                  selectedOrder.customer?.last_name]
                    .filter(Boolean)
                    .join(" ") || "الاسم غير مسجل"}
            </strong>
        </div>

        <div>
            <span>رقم الهاتف</span>
            <strong dir="ltr">
                {selectedOrder.customer?.phone || "غير متوفر"}
            </strong>
        </div>

        <div>
            <span>البريد الإلكتروني</span>
            <strong>
                {selectedOrder.customer?.email || "غير متوفر"}
            </strong>
        </div>
    </div>
</div>

{/* Shipping Address */}
<div className="details-extra-section">
    <h3 className="details-section-title">عنوان التوصيل</h3>

    <div className="details-address">
        <strong>
            {selectedOrder.shipping_address?.address_name || "عنوان التوصيل"}
        </strong>

        <p>
            {selectedOrder.shipping_address?.full_address || "العنوان غير متوفر"}
        </p>

        <span>
            الرمز البريدي:{" "}
            {selectedOrder.shipping_address?.zip_code || "غير متوفر"}
        </span>
    </div>
</div>

            <h3 className="details-section-title">
                المنتجات المطلوبة
            </h3>

            <div className="details-products">
                {selectedOrder.items?.map((item) => (
                    <div
                        className="details-product"
                        key={item.order_item_id}
                    >
                        <div className="details-product-info">
                            <strong>
                                {item.product_name_ar ||
                                    item.product_name_en ||
                                    `Product #${item.product_id}`}
                            </strong>

                            {item.product_name_ar &&
                                item.product_name_en && (
                                    <span>{item.product_name_en}</span>
                                )}

                                {(() => {
    const imageUrl = getAssetUrl(item.image);
    const modelUrl = getAssetUrl(item.model_url);

    if (!imageUrl && !modelUrl) return null;

    return (
        <div className="order-product-media">
            {imageUrl && (
                <div className="order-product-image">
                    <img
                        src={imageUrl}
                        alt={
                            item.product_name_ar ||
                            item.product_name_en ||
                            "Product"
                        }
                        onError={(e) => {
                            e.currentTarget.style.display = "none";
                        }}
                    />
                </div>
            )}

            {modelUrl && (
                <div className="order-product-model">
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
                                imageUrl={imageUrl}
                                name=""
                                scale={1}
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
    );
})()}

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
                            {Array.isArray(item.attributes) &&
    item.attributes.length > 0 && (
        <div className="details-product-attributes">
            {item.attributes.map((attribute, index) => (
                <span
                    key={`${attribute.attribute_id ?? index}`}
                    className="details-product-attribute"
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
                        </div>

                        <div className="details-product-price">
                            <span>
                                الكمية: {Number(item.quantity)}
                            </span>

                            <strong>
                                {Number(item.unit_price).toFixed(2)} ×{" "}
                                {Number(item.quantity)}
                            </strong>

                            <strong>
                                {Number(item.total_amount).toFixed(2)}
                            </strong>
                        </div>
                    </div>
                ))}
            </div>

            {(() => {
    const canEditShipping =
        ["PENDING", "CONFIRMED"].includes(
            selectedOrder.order_status
        ) &&
        selectedOrder.payment_status === "UNPAID";

    return (
        <div className="shipping-editor">
            <div className="shipping-editor-header">
                <div>
                    <h3>مصاريف الشحن</h3>
                    <p>
                        حدد تكلفة توصيل الطلب للعميل
                    </p>
                </div>

                <span className={
                    canEditShipping
                        ? "shipping-editable"
                        : "shipping-locked"
                }>
                    {canEditShipping
                        ? "متاح التعديل"
                        : "التعديل غير متاح"}
                </span>
            </div>

            <div className="shipping-input-wrapper">
                <label htmlFor="shippingAmount">
                    مصاريف الشحن (EGP)
                </label>

                <input
                    id="shippingAmount"
                    type="number"
                    min="0"
                    max="1000000"
                    step="0.01"
                    value={shippingAmount}
                    onChange={(e) => {
                        setShippingAmount(e.target.value);
                        setShippingMessage("");
                    }}
                    disabled={!canEditShipping || shippingLoading}
                    placeholder="أدخل مصاريف الشحن"
                />
            </div>

            {canEditShipping ? (
                <button
                    type="button"
                    className="save-shipping-btn"
                    onClick={updateShipping}
                    disabled={shippingLoading}
                >
                    {shippingLoading
                        ? "جاري حفظ الشحن..."
                        : "حفظ مصاريف الشحن"}
                </button>
            ) : (
                <p className="shipping-locked-message">
                    لا يمكن تعديل الشحن بعد بدء تجهيز الطلب
                    أو بعد إتمام الدفع.
                </p>
            )}

            {shippingMessage && (
                <div className={
                    shippingMessage.includes("بنجاح")
                        ? "shipping-feedback success"
                        : "shipping-feedback error"
                }>
                    {shippingMessage}
                </div>
            )}
        </div>
    );
})()}

            <h3 className="details-section-title">
                ملخص الحساب
            </h3>

            <div className="details-totals">
                <div>
                    <span>المجموع الفرعي</span>
                    <strong>{selectedOrder.subtotal}</strong>
                </div>

                <div>
                    <span>الخصم</span>
                    <strong>{selectedOrder.discount_amount}</strong>
                </div>

                <div>
                    <span>الضريبة</span>
                    <strong>{selectedOrder.tax_amount}</strong>
                </div>

                <div>
                    <span>الشحن</span>
                    <strong>{selectedOrder.shipping_amount}</strong>
                </div>

                <div className="details-grand-total">
                    <span>الإجمالي النهائي</span>
                    <strong>{selectedOrder.total_amount}</strong>
                </div>
            </div>

            {selectedOrder.notes && (
                <div className="details-customer-notes">
                    <strong>ملاحظات العميل</strong>
                    <p>{selectedOrder.notes}</p>
                </div>
            )}
        </div>
    </div>
)}

        </div>
    );
}

export default VendorOrdersPage;
