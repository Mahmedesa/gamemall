
import { useCallback, useEffect, useState } from "react";
import "./CartPanel.css";

import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Suspense } from "react";
import ProductDisplay from "../ProductDisplay";
import { API_ROOT } from "../../../Api/serverBase";
import { dir, pick, t } from "../../../i18n";

const API_BASE_URL = API_ROOT;

const SERVER_BASE_URL = API_BASE_URL.replace(/\/public\/?$/, "");

const getAssetUrl = (path) => {
    if (!path) return null;

    if (/^https?:\/\//i.test(path)) return path;

    const cleanPath = String(path)
        .replace(/\\/g, "/")
        .replace(/^\/+/, "")
        .replace(/^server\//i, "");

    return `${SERVER_BASE_URL}/${cleanPath}`;
};

export default function CartPanel({ token, onClose }) {
    const [cart, setCart] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busyItem, setBusyItem] = useState(null);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [checkoutMode, setCheckoutMode] = useState(false);
const [addresses, setAddresses] = useState([]);
const [paymentMethods, setPaymentMethods] = useState([]);
const [selectedAddress, setSelectedAddress] = useState("");
const [selectedPayment, setSelectedPayment] = useState("1");
const [notes, setNotes] = useState("");
const [checkoutLoading, setCheckoutLoading] = useState(false);
const [createdOrders, setCreatedOrders] = useState([]); 
const [checkoutSuccess, setCheckoutSuccess] = useState(false);

// Add address
const [showAddressForm, setShowAddressForm] = useState(false);
const [governorates, setGovernorates] = useState([]);
const [cities, setCities] = useState([]);
const [selectedGovernorate, setSelectedGovernorate] = useState("");
const [selectedCity, setSelectedCity] = useState("");
const [addressName, setAddressName] = useState("");
const [fullAddress, setFullAddress] = useState("");
const [zipCode, setZipCode] = useState("");
const [addressLoading, setAddressLoading] = useState(false);
const [citiesLoading, setCitiesLoading] = useState(false);
const [savingAddress, setSavingAddress] = useState(false);



    const request = async (endpoint, body = null) => {
        const response = await fetch(`${API_BASE_URL}${endpoint}`, {
            method: body ? "POST" : "GET",
            headers: {
                Accept: "application/json",
                Authorization: `Bearer ${token}`,
                ...(body && { "Content-Type": "application/json" }),
            },
            ...(body && { body: JSON.stringify(body) }),
        });

        const result = await response.json();

        if (!response.ok || result.success === false) {
            throw new Error(result.message || t("حدث خطأ أثناء تنفيذ الطلب"));
        }

        return result;
    };

    

    const loadCart = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const result = await request("/api/customer/cart");
            setCart(result.data);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        loadCart();
    }, [loadCart]);

    const updateQuantity = async (item, newQuantity) => {
        const quantity = Number(newQuantity);
        const stock = Number(item.variant?.stock_quantity ?? 0);

        if (!Number.isInteger(quantity) || quantity < 1) return;

        if (quantity > stock) {
            setMessage(t("الكمية المتاحة لهذا المنتج: {0}", stock));
            return;
        }

        try {
            setBusyItem(item.cart_items_id);
            setMessage("");

            await request("/api/customer/cart/items/update", {
                cart_item_id: item.cart_items_id,
                quantity,
            });

            await loadCart();
        } catch (err) {
            setMessage(err.message);
        } finally {
            setBusyItem(null);
        }
    };

    const deleteItem = async (item) => {
        try {
            setBusyItem(item.cart_items_id);
            setMessage("");

            await request("/api/customer/cart/items/delete", {
                cart_item_id: item.cart_items_id,
            });

            await loadCart();
            setMessage(t("تم حذف المنتج من السلة"));
        } catch (err) {
            setMessage(err.message);
        } finally {
            setBusyItem(null);
        }
    };

    const clearCart = async () => {
        if (!window.confirm(t("هل تريد حذف جميع المنتجات من السلة؟"))) return;

        try {
            setBusyItem("clear");
            setMessage("");

            await request("/api/customer/cart/clear", {});
            await loadCart();
            setMessage(t("تم تفريغ السلة"));
        } catch (err) {
            setMessage(err.message);
        } finally {
            setBusyItem(null);
        }
    };

    const openCheckout = async () => {
    try {
        setCheckoutLoading(true);
        setMessage("");

        const [addressesResult, methodsResult] = await Promise.all([
            request("/api/customer/addresses"),
            request("/api/payment/methods"),
        ]);

        const customerAddresses = addressesResult.data || [];

        const activeMethods = (methodsResult.data || []).filter(
            (method) => Number(method.is_active) === 1
        );

        if (!activeMethods.length) {
            setMessage(t("لا توجد طرق دفع متاحة حالياً"));
            return;
        }

        setAddresses(customerAddresses);
        setPaymentMethods(activeMethods);

        setSelectedAddress(
            customerAddresses.length
                ? String(customerAddresses[0].address_id)
                : ""
        );

        const cashMethod = activeMethods.find(
            (method) => method.payment_code === "cash"
        );

        setSelectedPayment(
            String(
                cashMethod?.payment_method_id ||
                activeMethods[0].payment_method_id
            )
        );

        setCheckoutMode(true);

        // لو العميل معندوش عنوان، افتح فورم الإضافة تلقائياً
        if (!customerAddresses.length) {
            setShowAddressForm(true);
            await loadGovernorates();
        }

    } catch (err) {
        setMessage(err.message);
    } finally {
        setCheckoutLoading(false);
    }
};


const loadGovernorates = async () => {
    try {
        setAddressLoading(true);
        setMessage("");

        const result = await request("/api/governorates");
        setGovernorates(result.data || []);

    } catch (err) {
        setMessage(err.message);
    } finally {
        setAddressLoading(false);
    }
};

const handleGovernorateChange = async (govId) => {
    setSelectedGovernorate(govId);
    setSelectedCity("");
    setCities([]);

    if (!govId) return;

    try {
        setCitiesLoading(true);
        setMessage("");

        const result = await request(
            `/api/cities?gov_id=${encodeURIComponent(govId)}`
        );

        setCities(result.data || []);

    } catch (err) {
        setMessage(err.message);
    } finally {
        setCitiesLoading(false);
    }
};

const saveAddress = async () => {
    if (
        !addressName.trim() ||
        !selectedGovernorate ||
        !selectedCity ||
        !fullAddress.trim()
    ) {
        setMessage(t("من فضلك أكمل جميع بيانات العنوان المطلوبة"));
        return;
    }

    try {
        setSavingAddress(true);
        setMessage("");

        await request("/api/customer/addresses", {
            address_name: addressName.trim(),
            gov_id: Number(selectedGovernorate),
            city_id: Number(selectedCity),
            full_address: fullAddress.trim(),
            zip_code: zipCode.trim() || null,
        });

        const result = await request("/api/customer/addresses");
        const updatedAddresses = result.data || [];

        setAddresses(updatedAddresses);

        const newestAddress = [...updatedAddresses].sort(
            (a, b) => Number(b.address_id) - Number(a.address_id)
        )[0];

        if (newestAddress) {
            setSelectedAddress(String(newestAddress.address_id));
        }

        setShowAddressForm(false);
        setAddressName("");
        setSelectedGovernorate("");
        setSelectedCity("");
        setCities([]);
        setFullAddress("");
        setZipCode("");

        setMessage(t("تم إضافة عنوان التوصيل بنجاح"));

    } catch (err) {
        setMessage(err.message);
    } finally {
        setSavingAddress(false);
    }
};


const handleCheckout = async () => {
    if (!selectedAddress || !selectedPayment) {
        setMessage(t("من فضلك اختر عنوان التوصيل وطريقة الدفع"));
        return;
    }

    if (selectedPayment !== "1") {
        setMessage(t("طريقة الدفع المختارة غير متاحة حالياً"));
        return;
    }

    try {
        setCheckoutLoading(true);
        setMessage("");

        const result = await request("/api/customer/orders/checkout", {
            address_id: Number(selectedAddress),
            payment_method_id: Number(selectedPayment),
            currency_type_id: 2,
            notes: notes.trim(),
        });

        const orders = Array.isArray(result.data)
    ? result.data
    : Array.isArray(result.data?.orders)
        ? result.data.orders
        : result.data?.order_id
            ? [result.data]
            : [];

        if (!orders.length) {
            throw new Error(t("تم إرسال الطلب ولكن لم يتم استلام بيانات الطلبات"));
        }

        setCreatedOrders(orders);
        setCart(null);
        setCheckoutSuccess(true);

    } catch (err) {
        setMessage(err.message);
    } finally {
        setCheckoutLoading(false);
    }
};

    const formatPrice = (value) =>
        t("{0} EGP", Number(value || 0).toFixed(2));

    return (
        <div className="cart-overlay" onClick={onClose}>
            <aside
                className="cart-panel"
                onClick={(e) => e.stopPropagation()}
                dir={dir()}
            >
                <div className="cart-header">
                    <div>
                        <h2>{t("🛒 سلة المشتريات")}</h2>
                        <span>{t("{0} منتجات", cart?.items_count ?? 0)}</span>
                    </div>

                    <button
                        className="cart-close"
                        onClick={onClose}
                    >
                        ✕
                    </button>
                </div>

                {message && (
                    <div className="cart-message">{message}</div>
                )}

                {loading ? (
                    <div className="cart-status">{t("جاري تحميل السلة...")}</div>
                ) : error ? (
                    <div className="cart-status cart-error">
                        {error}
                        <button onClick={loadCart}>{t("إعادة المحاولة")}</button>
                    </div>
                ) : checkoutSuccess ? (
    <div className="checkout-success">
        <div className="checkout-success-icon">✓</div>

        <h2>{t("تم إنشاء طلبك بنجاح!")}</h2>

        <p>{t("شكراً لتسوقك في XCity Mall. طلبك أصبح قيد المراجعة.")}</p>
        <p>{t("ستدفع نقدًا عند استلام الطلب. تابع حالته من «طلباتي».")}</p>

        <div className="checkout-orders">
            <h3>{t("الطلبات الخاصة بك")}</h3>

            {createdOrders.map((order, index) => (
                <div className="checkout-order-item" key={order.order_id || index}>
                    <span>{t("رقم الطلب")}</span>
                    <strong dir="ltr">#{order.order_id}</strong>
                </div>
            ))}
        </div>

        <button className="cart-checkout" onClick={onClose}>
            {t("العودة إلى المول")}
        </button>
    </div>
) : checkoutMode ? (
    <div className="checkout-content">

        <button
            className="checkout-back"
            onClick={() => setCheckoutMode(false)}
        >
            {t("← العودة إلى السلة")}
        </button>

        <div className="checkout-section">
    <h3>{t("📍 عنوان التوصيل")}</h3>

    <div className="checkout-options">
        {addresses.map((address) => (
            <label
                className={`checkout-option ${
                    selectedAddress === String(address.address_id)
                        ? "selected"
                        : ""
                }`}
                key={address.address_id}
            >
                <input
                    type="radio"
                    name="address"
                    value={address.address_id}
                    checked={
                        selectedAddress === String(address.address_id)
                    }
                    onChange={(e) =>
                        setSelectedAddress(e.target.value)
                    }
                />

                <div>
                    <strong>
                        {address.address_name || t("عنوان التوصيل")}
                    </strong>

                    <p>{address.full_address}</p>

                    {address.zip_code && (
                        <small>{t("الرمز البريدي: {0}", address.zip_code)}</small>
                    )}
                </div>
            </label>
        ))}
    </div>

    {!showAddressForm && (
        <button
            type="button"
            className="add-address-btn"
            onClick={async () => {
                setShowAddressForm(true);

                if (!governorates.length) {
                    await loadGovernorates();
                }
            }}
        >
            {t("+ إضافة عنوان جديد")}
        </button>
    )}

    {showAddressForm && (
        <div className="add-address-form">
            <h4>{t("إضافة عنوان توصيل جديد")}</h4>

            <div className="address-form-group">
                <label>{t("اسم العنوان")}</label>

                <input
                    type="text"
                    placeholder={t("مثلاً: المنزل أو العمل")}
                    value={addressName}
                    onChange={(e) => setAddressName(e.target.value)}
                />
            </div>

            <div className="address-form-group">
                <label>{t("المحافظة")}</label>

                <select
                    value={selectedGovernorate}
                    onChange={(e) =>
                        handleGovernorateChange(e.target.value)
                    }
                    disabled={addressLoading}
                >
                    <option value="">
                        {addressLoading
                            ? t("جاري تحميل المحافظات...")
                            : t("اختر المحافظة")}
                    </option>

                    {governorates.map((gov) => (
                        <option
                            key={gov.gov_id}
                            value={gov.gov_id}
                        >
                            {pick(gov.gov_name_AR, gov.gov_name_EN)}
                        </option>
                    ))}
                </select>
            </div>

            <div className="address-form-group">
                <label>{t("المدينة")}</label>

                <select
                    value={selectedCity}
                    onChange={(e) => setSelectedCity(e.target.value)}
                    disabled={!selectedGovernorate || citiesLoading}
                >
                    <option value="">
                        {!selectedGovernorate
                            ? t("اختر المحافظة أولاً")
                            : citiesLoading
                                ? t("جاري تحميل المدن...")
                                : t("اختر المدينة")}
                    </option>

                    {cities.map((city) => (
                        <option
                            key={city.city_id}
                            value={city.city_id}
                        >
                            {pick(city.city_name_AR, city.city_name_EN)}
                        </option>
                    ))}
                </select>
            </div>

            <div className="address-form-group">
                <label>{t("العنوان بالتفصيل")}</label>

                <textarea
                    placeholder={t("اسم الشارع، رقم العقار، رقم الشقة، علامة مميزة...")}
                    value={fullAddress}
                    onChange={(e) => setFullAddress(e.target.value)}
                    rows={3}
                />
            </div>

            <div className="address-form-group">
                <label>{t("الرمز البريدي (اختياري)")}</label>

                <input
                    type="text"
                    placeholder={t("الرمز البريدي")}
                    value={zipCode}
                    onChange={(e) => setZipCode(e.target.value)}
                />
            </div>

            <div className="address-form-actions">
                <button
                    type="button"
                    className="save-address-btn"
                    disabled={savingAddress || addressLoading || citiesLoading}
                    onClick={saveAddress}
                >
                    {savingAddress
                        ? t("جاري حفظ العنوان...")
                        : t("حفظ العنوان")}
                </button>

                <button
                    type="button"
                    className="cancel-address-btn"
                    disabled={savingAddress}
                    onClick={() => setShowAddressForm(false)}
                >
                    {t("إلغاء")}
                </button>
            </div>
        </div>
    )}
</div>

        <div className="checkout-section">
            <h3>{t("💳 طريقة الدفع")}</h3>

            <div className="checkout-options">
                {paymentMethods.map((method) => {
                    const isCash = method.payment_code === "cash";

                    return (
                        <label
                            key={method.payment_method_id}
                            className={`checkout-option ${
                                selectedPayment === String(method.payment_method_id)
                                    ? "selected"
                                    : ""
                            } ${!isCash ? "checkout-disabled" : ""}`}
                        >
                            <input
                                type="radio"
                                name="payment"
                                value={method.payment_method_id}
                                checked={
                                    selectedPayment === String(method.payment_method_id)
                                }
                                disabled={!isCash}
                                onChange={(e) =>
                                    setSelectedPayment(e.target.value)
                                }
                            />

                            <div>
                                <strong>
                                    {pick(method.payment_name_AR, method.payment_name_EN)}
                                </strong>

                                <p>
                                    {isCash
                                        ? t("الدفع نقداً عند استلام الطلب")
                                        : t("سيتم تفعيل طريقة الدفع قريباً")}
                                </p>
                            </div>
                        </label>
                    );
                })}
            </div>

            <ol className="checkout-steps">
                <li>{t("اضغط «تأكيد الطلب». لا تدفع شيئًا الآن.")}</li>
                <li>{t("يراجع المتجر طلبك ويجهزه، وتتابع حالته من «طلباتي».")}</li>
                <li>{t("تدفع {0} نقدًا لمندوب التوصيل عند استلام الطلب.", formatPrice(cart.total_with_tax ?? cart.subtotal))}</li>
            </ol>
        </div>

        <div className="checkout-section">
            <h3>{t("📝 ملاحظات الطلب")}</h3>

            <textarea
                className="checkout-notes"
                placeholder={t("مثلاً: برجاء الاتصال قبل الوصول...")}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
            />
        </div>

        <div className="checkout-summary">
    <div className="cart-summary-row">
        <span>{t("الإجمالي قبل الخصم")}</span>
        <span>
            {formatPrice(
                cart.original_subtotal ?? cart.subtotal
            )}
        </span>
    </div>

    {Number(cart.discount_total) > 0 && (
        <div className="cart-summary-row cart-summary-discount">
            <span>{t("الخصم")}</span>
            <strong>
                - {formatPrice(cart.discount_total)}
            </strong>
        </div>
    )}

    {Number(cart.tax_total) > 0 && (
        <div className="cart-summary-row">
            <span>{t("الضريبة ({0}%)", Math.round(cart.tax_rate * 100))}</span>
            <span>+ {formatPrice(cart.tax_total)}</span>
        </div>
    )}

    <div className="cart-summary-row cart-summary-final">
        <strong>{t("إجمالي الطلب")}</strong>
        <strong>{formatPrice(cart.total_with_tax ?? cart.subtotal)}</strong>
    </div>
</div>

        <button
    className="cart-checkout"
    disabled={
        checkoutLoading ||
        !selectedAddress ||
        !selectedPayment
    }
    onClick={handleCheckout}
>
    {checkoutLoading ? t("جاري إنشاء الطلب...") : t("تأكيد الطلب")}
</button>

    </div>
) : !cart?.items?.length ? (
                    <div className="cart-empty">
                        <div>🛍️</div>
                        <h3>{t("السلة فارغة")}</h3>
                        <p>{t("ابدأ التسوق وأضف منتجاتك المفضلة")}</p>
                    </div>
                ) : (
                    <>
                        <div className="cart-items">
    {cart.items.map((item) => {
        const imageUrl = getAssetUrl(item.image);

        const modelUrl = getAssetUrl(item.model_url);
        const originalPrice = Number(
    item.original_price ?? item.product_Cost ?? 0
);

const finalPrice = Number(
    item.final_price ?? item.product_Cost ?? 0
);

const totalDiscount = Number(item.total_discount ?? 0);

const hasDiscount =
    item.has_discount === true ||
    finalPrice < originalPrice;

        return (
            <div
                className="cart-item"
                key={item.cart_items_id}
            >
                <div className="cart-item-media">

    {imageUrl && (
        <div className="cart-item-image">
            <img
                src={imageUrl}
                alt={pick(item.product_name_ar, item.product_name_en) || t("Product")}
                onError={(e) => {
                    console.error("Image failed:", imageUrl);
                    e.currentTarget.style.display = "none";
                }}
            />
        </div>
    )}

    {modelUrl && (
        <div className="cart-item-model">
            <Canvas camera={{ position: [0, 0, 5], fov: 45 }}>
                <ambientLight intensity={1.5} />
                <directionalLight position={[5, 5, 5]} intensity={2} />

                <Suspense fallback={null}>
                    <ProductDisplay
                        modelUrl={modelUrl}
                        imageUrl={null}
                        name={pick(item.product_name_ar, item.product_name_en) || t("Product")}
                        price={item.final_price ?? item.product_Cost}
                        product={item}
                    />
                </Suspense>

                <OrbitControls enableZoom={true} />
            </Canvas>
        </div>
    )}

</div>

                <div className="cart-item-info">
                    <h3>
                        {pick(item.product_name_ar, item.product_name_en) ||
                            t("المنتج #{0}", item.product_id)}
                    </h3>

                    <span className="cart-sku">
                        {t("SKU:")} {item.variant?.sku || "—"}
                    </span>

                    <div className="cart-attributes">
                        {item.variant?.attributes?.map((attribute) => (
                            <span
                                key={`${attribute.attribute_id}-${attribute.value_id}`}
                            >
                                {pick(attribute.attribute_name_ar, attribute.attribute_name_en)}:{" "}
                                {pick(attribute.value_name_ar, attribute.value_name_en)}
                            </span>
                        ))}
                    </div>

                    <div className="cart-item-pricing">
    {hasDiscount && (
        <span className="cart-original-price">
            {formatPrice(originalPrice)}
        </span>
    )}

    <strong className="cart-final-price">
        {formatPrice(finalPrice)}
    </strong>

    {hasDiscount && (
        <span className="cart-discount-badge">{t("وفرت {0}", formatPrice(item.discount_amount))}</span>
    )}
</div>

                    <div className="cart-quantity">
                        <button
                            disabled={
                                busyItem === item.cart_items_id ||
                                Number(item.Quantity) <= 1
                            }
                            onClick={() =>
                                updateQuantity(item, Number(item.Quantity) - 1)
                            }
                        >
                            −
                        </button>

                        <span>{item.Quantity}</span>

                        <button
                            disabled={
                                busyItem === item.cart_items_id ||
                                Number(item.Quantity) >=
                                Number(item.variant?.stock_quantity ?? 0)
                            }
                            onClick={() =>
                                updateQuantity(item, Number(item.Quantity) + 1)
                            }
                        >
                            +
                        </button>
                    </div>
                </div>

                <div className="cart-item-side">
    <div className="cart-line-pricing">
        {hasDiscount && (
            <span className="cart-original-total">
                {formatPrice(item.original_total)}
            </span>
        )}

        <strong className="cart-final-total">
            {formatPrice(item.total)}
        </strong>

        {hasDiscount && (
            <small className="cart-saved">{t("خصم {0}", formatPrice(totalDiscount))}</small>
        )}
    </div>

                    <button
                        className="cart-delete"
                        disabled={busyItem === item.cart_items_id}
                        onClick={() => deleteItem(item)}
                    >
                        {t("حذف")}
                    </button>
                </div>
            </div>
        );
    })}
</div>

                        <div className="cart-footer">
                            <button
                                className="cart-clear"
                                disabled={busyItem === "clear"}
                                onClick={clearCart}
                            >
                                {t("تفريغ السلة")}
                            </button>

                            <div className="cart-subtotal">
    <div className="cart-summary-row">
        <span>{t("الإجمالي قبل الخصم")}</span>
        <span>
            {formatPrice(
                cart.original_subtotal ?? cart.subtotal
            )}
        </span>
    </div>

    {Number(cart.discount_total) > 0 && (
        <div className="cart-summary-row cart-summary-discount">
            <span>{t("إجمالي الخصومات")}</span>
            <strong>
                - {formatPrice(cart.discount_total)}
            </strong>
        </div>
    )}

    {Number(cart.tax_total) > 0 && (
        <div className="cart-summary-row">
            <span>{t("الضريبة ({0}%)", Math.round(cart.tax_rate * 100))}</span>
            <span>+ {formatPrice(cart.tax_total)}</span>
        </div>
    )}

    <div className="cart-summary-row cart-summary-final">
        <strong>{t("إجمالي الطلب")}</strong>
        <strong>{formatPrice(cart.total_with_tax ?? cart.subtotal)}</strong>
    </div>
</div>

                            <button
    className="cart-checkout"
    disabled={checkoutLoading || !cart?.items?.length}
    onClick={openCheckout}
>
    {checkoutLoading
        ? t("جاري تجهيز الطلب...")
        : t("إتمام الطلب")}
</button>
                        </div>
                    </>
                )}
            </aside>
        </div>
    );
}
