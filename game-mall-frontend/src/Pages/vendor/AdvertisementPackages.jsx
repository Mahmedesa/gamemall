
import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import api from "../../Api/axios";
import "./AdvertisementPackages.css";

function AdvertisementPackages() {
    const navigate = useNavigate();
    const { storeId } = useParams();
    const [searchParams] = useSearchParams();

    const rentalId = searchParams.get("rental_id");

    const [packageData, setPackageData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [subscribing, setSubscribing] = useState(false);
const [subscriptionResult, setSubscriptionResult] = useState(null);

    useEffect(() => {
        let isMounted = true;

        const fetchAdvertisementPackage = async () => {
            try {
                setLoading(true);
                setError("");

                const response = await api.get(
                    "/api/vendor/rentals/advertisement/package"
                );

                if (response.data.success && isMounted) {
                    setPackageData(response.data.data);
                } else if (isMounted) {
                    setError("تعذر تحميل الباقة الإعلانية.");
                }
            } catch (err) {
                if (isMounted) {
                    setError(
                        err.response?.data?.message ||
                        "حدث خطأ أثناء تحميل الباقة الإعلانية."
                    );
                }
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        };

        fetchAdvertisementPackage();

        return () => {
            isMounted = false;
        };
    }, []);

const handleSubscribe = async () => {
    if (!rentalId) {
        alert("بيانات عقد الإيجار غير موجودة.");
        return;
    }

    try {
        setSubscribing(true);
        setError("");
        setSubscriptionResult(null);

        // 1. Create independent advertisement subscription
        const subscribeResponse = await api.post(
            "/api/vendor/rentals/advertisement/subscribe",
            {
                rental_id: Number(rentalId),
            }
        );

        if (!subscribeResponse.data.success) {
            throw new Error(
                subscribeResponse.data.message ||
                "تعذر إنشاء الاشتراك الإعلاني."
            );
        }

        const subscription =
            subscribeResponse.data.data;

        setSubscriptionResult(subscription);

        // 2. Start independent advertisement payment
        const paymentResponse = await api.post(
            "/api/vendor/rentals/advertisement/paymob/start",
            {
                rental_id: Number(rentalId),
            }
        );

        if (!paymentResponse.data.success) {
            throw new Error(
                paymentResponse.data.message ||
                "تعذر بدء عملية الدفع."
            );
        }

        const payment = paymentResponse.data.data;

        if (!payment.checkout_url) {
            throw new Error(
                "رابط الدفع غير متوفر من بوابة Paymob."
            );
        }

        // 3. Redirect to Paymob checkout
        window.location.href = payment.checkout_url;

    } catch (err) {
        setError(
            err.response?.data?.message ||
            err.message ||
            "حدث خطأ أثناء إنشاء الاشتراك أو بدء الدفع."
        );

        setSubscribing(false);
    }
};
    const formatPrice = (price) => {
        return Number(price).toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });
    };

    return (
        <div className="ad-packages-page">
            <div className="ad-page-glow ad-glow-one" />
            <div className="ad-page-glow ad-glow-two" />

            <header className="ad-topbar">
                <button
                    className="ad-back-btn"
                    onClick={() => navigate(`/vendor/store/${storeId}`)}
                >
                    <span>←</span>
                    الرجوع للمحل
                </button>

                <div className="ad-brand">
                    <span className="ad-brand-icon">✦</span>
                    XCity Mall
                </div>
            </header>

            <main className="ad-main">
                <section className="ad-hero">
                    <div className="ad-hero-badge">
                        <span>✦</span> مركز الإعلانات
                    </div>

                    <h1>
                        اجعل متجرك
                        <span> في دائرة الضوء</span>
                    </h1>

                    <p>
                        زوّد ظهور متجرك داخل XCity Mall، واجذب المزيد من العملاء
                        من خلال الاشتراك في الخدمة الإعلانية.
                    </p>

                    <div className="ad-hero-stats">
                        <div>
                            <strong>01</strong>
                            <span>اطّلع على الباقة</span>
                        </div>
                        <div>
                            <strong>02</strong>
                            <span>فعّل اشتراكك</span>
                        </div>
                        <div>
                            <strong>03</strong>
                            <span>ابدأ الإعلان</span>
                        </div>
                    </div>
                </section>

                <section className="ad-packages-section">
                    <div className="ad-section-heading">
                        <div>
                            <span className="ad-section-label">
                                خطط الاشتراك
                            </span>
                            <h2>الباقة الإعلانية المتاحة</h2>
                            <p>
                                تفاصيل الباقة والأسعار يتم تحميلها مباشرة من
                                النظام.
                            </p>
                        </div>
                    </div>

                    {loading && (
                        <div className="ad-loading">
                            جاري تحميل الباقة الإعلانية...
                        </div>
                    )}

                    {!loading && error && (
                        <div className="ad-error">
                            <p>{error}</p>
                            <button onClick={() => window.location.reload()}>
                                إعادة المحاولة
                            </button>
                        </div>
                    )}

                    {!loading && !error && packageData && (
                        <div className="ad-packages-grid">
                            <article className="ad-package-card">
                                <div className="ad-package-icon">✦</div>

                                <h3>{packageData.package_name}</h3>

                                <p className="ad-package-subtitle">
                                    اشتراك إعلاني شهري لمتجرك داخل XCity Mall
                                </p>

                                <div className="ad-price">
                                    <strong>
                                        {formatPrice(packageData.monthly_price)}
                                    </strong>
                                    <span>
                                        {packageData.currency_type_name}
                                        {" / شهريًا"}
                                    </span>
                                </div>

                                <div className="ad-package-divider" />

                                <h4>تفاصيل الاشتراك</h4>

                                <ul>
                                    <li>
                                        <span>✓</span>
                                        باقة إعلانية شهرية
                                    </li>
                                    <li>
                                        <span>✓</span>
                                        العملة: {packageData.currency_code}
                                    </li>
                                    <li>
                                        <span>✓</span>
                                        تراجع إدارة المول كل إعلان قبل عرضه
                                    </li>
                                </ul>                             
<button
    className="ad-subscribe-btn"
    onClick={handleSubscribe}
    disabled={!rentalId || subscribing}
>
    {subscribing
        ? "جاري تجهيز الدفع..."
        : "اشترك وادفع الآن"}
    <span>←</span>
</button>

                            </article>
                        </div>
                    )}
                </section>

                <footer className="ad-footer">
                    <span>✦</span>
                    <p>متجرك يستحق ظهورًا أفضل مع XCity Mall</p>
                </footer>
            </main>
        </div>
    );
}

export default AdvertisementPackages;
