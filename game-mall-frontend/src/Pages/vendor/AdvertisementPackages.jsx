
import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import api from "../../Api/axios";
import { readApiError } from "../../Api/apiError";
import PayBox from "../../Componant/Payment/PayBox";
import "./AdvertisementPackages.css";
import { locale, t } from "../../i18n";

function AdvertisementPackages() {
    const navigate = useNavigate();
    const { storeId } = useParams();
    const [searchParams] = useSearchParams();

    const rentalId = searchParams.get("rental_id");

    const [packageData, setPackageData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [payError, setPayError] = useState("");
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
                    setError(t("تعذر تحميل الباقة الإعلانية."));
                }
            } catch (err) {
                if (isMounted) {
                    setError(
                        err.response?.data?.message ||
                        t("حدث خطأ أثناء تحميل الباقة الإعلانية.")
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
        alert(t("بيانات عقد الإيجار غير موجودة."));
        return;
    }

    try {
        setSubscribing(true);
        setPayError("");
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
                t("تعذر إنشاء الاشتراك الإعلاني.")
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
                t("تعذر بدء عملية الدفع.")
            );
        }

        const payment = paymentResponse.data.data;

        if (!payment.checkout_url) {
            throw new Error(
                t("رابط الدفع غير متوفر من بوابة Paymob.")
            );
        }

        // 3. Redirect to Paymob checkout
        window.location.href = payment.checkout_url;

    } catch (err) {
        setPayError(
            (err.response ? readApiError(err).message : err.message) ||
            t("حدث خطأ أثناء إنشاء الاشتراك أو بدء الدفع.")
        );

        setSubscribing(false);
    }
};
    const formatPrice = (price) => {
        return Number(price).toLocaleString(locale(), {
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
                    {t("الرجوع للمحل")}
                </button>

                <div className="ad-brand">
                    <span className="ad-brand-icon">✦</span>
                    {t("XCity Mall")}
                </div>
            </header>

            <main className="ad-main">
                <section className="ad-hero">
                    <div className="ad-hero-badge">
                        <span>✦</span> {t("مركز الإعلانات")}
                    </div>

                    <h1>
                        {t("اجعل متجرك")}
                        <span> {t("في دائرة الضوء")}</span>
                    </h1>

                    <p>
                        {t("زوّد ظهور متجرك داخل XCity Mall، واجذب المزيد من العملاء من خلال الاشتراك في الخدمة الإعلانية.")}
                    </p>

                    <div className="ad-hero-stats">
                        <div>
                            <strong>01</strong>
                            <span>{t("اطّلع على الباقة")}</span>
                        </div>
                        <div>
                            <strong>02</strong>
                            <span>{t("فعّل اشتراكك")}</span>
                        </div>
                        <div>
                            <strong>03</strong>
                            <span>{t("ابدأ الإعلان")}</span>
                        </div>
                    </div>
                </section>

                <section className="ad-packages-section">
                    <div className="ad-section-heading">
                        <div>
                            <span className="ad-section-label">
                                {t("خطط الاشتراك")}
                            </span>
                            <h2>{t("الباقة الإعلانية المتاحة")}</h2>
                            <p>
                                {t("تفاصيل الباقة والأسعار يتم تحميلها مباشرة من النظام.")}
                            </p>
                        </div>
                    </div>

                    {loading && (
                        <div className="ad-loading">
                            {t("جاري تحميل الباقة الإعلانية...")}
                        </div>
                    )}

                    {!loading && error && (
                        <div className="ad-error">
                            <p>{error}</p>
                            <button onClick={() => window.location.reload()}>
                                {t("إعادة المحاولة")}
                            </button>
                        </div>
                    )}

                    {!loading && !error && packageData && (
                        <div className="ad-packages-grid">
                            <article className="ad-package-card">
                                <div className="ad-package-icon">✦</div>

                                <h3>{packageData.package_name}</h3>

                                <p className="ad-package-subtitle">
                                    {t("اشتراك إعلاني شهري لمتجرك داخل XCity Mall")}
                                </p>

                                <div className="ad-price">
                                    <strong>
                                        {formatPrice(packageData.monthly_price)}
                                    </strong>
                                    <span>
                                        {packageData.currency_type_name}
                                        {t(" / شهريًا")}
                                    </span>
                                </div>

                                <div className="ad-package-divider" />

                                <h4>{t("تفاصيل الاشتراك")}</h4>

                                <ul>
                                    <li>
                                        <span>✓</span>
                                        {t("باقة إعلانية شهرية")}
                                    </li>
                                    <li>
                                        <span>✓</span>
                                        {t("العملة:")} {packageData.currency_code}
                                    </li>
                                    <li>
                                        <span>✓</span>
                                        {t("تراجع إدارة المول كل إعلان قبل عرضه")}
                                    </li>
                                </ul>                             
<PayBox
    what={t("اشتراك إعلاني لمدة شهر")}
    price={`${formatPrice(packageData.monthly_price)} ${packageData.currency_code || packageData.currency_type_name || ""}`}
    after={t("بعد تأكيد الدفع يبدأ الاشتراك وتضيف إعلانك، ثم تراجعه إدارة المول قبل عرضه.")}
    button={t("اشترك وادفع الآن")}
    busyText={t("جاري تجهيز الدفع...")}
    busy={subscribing}
    disabled={!rentalId}
    error={payError}
    onPay={handleSubscribe}
/>

                            </article>
                        </div>
                    )}
                </section>

                <footer className="ad-footer">
                    <span>✦</span>
                    <p>{t("متجرك يستحق ظهورًا أفضل مع XCity Mall")}</p>
                </footer>
            </main>
        </div>
    );
}

export default AdvertisementPackages;
