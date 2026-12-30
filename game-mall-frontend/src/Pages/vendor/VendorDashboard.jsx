import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../Api/axios";
import { readApiError } from "../../Api/apiError";
import { SERVER_ROOT } from "../../Api/serverBase";
import { useAuth } from "../../context/AuthContext";
import { getVendorRentals } from "../../Api/rentalApi";
import { forgetPlace } from "../../Componant/Mall/savedPlace";
import { vendorStatus } from "../../Componant/Vendor/vendorStatus";
import VendorApprovalCard from "../../Componant/Vendor/VendorApprovalCard";
import VendorRentPanel from "../../Componant/Vendor/VendorRentPanel";
import { dir, t } from "../../i18n";
import { ChangePassword } from "../../Componant/Auth/PasswordForms";
import LangSwitch from "../../i18n/LangSwitch";
function VendorDashboard() {
  const navigate = useNavigate();
  const { user, refreshUser, logout } = useAuth();
  const [changingPassword, setChangingPassword] = useState(false);
  const approved = vendorStatus(user) === "active";
  const [showRent, setShowRent] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [rentals, setRentals] = useState([]);
const [notifications, setNotifications] = useState([]);
const [rentalsLoading, setRentalsLoading] = useState(false);
const [payingRentalId, setPayingRentalId] = useState(null);
const [paymentError, setPaymentError] = useState(null); // { rentalId, text }
const [notificationError, setNotificationError] = useState("");
const [unreadCount, setUnreadCount] = useState(0);
const [showNotifications, setShowNotifications] = useState(false);
const [notificationsLoading, setNotificationsLoading] = useState(false);
// Store edit modal
const [editingStore, setEditingStore] = useState(null);
const [editShopName, setEditShopName] = useState("");
const [logoFile, setLogoFile] = useState(null);
const [logoPreview, setLogoPreview] = useState("");
const [savingStore, setSavingStore] = useState(false);
const [editStoreError, setEditStoreError] = useState("");

const SERVER_BASE_URL = SERVER_ROOT;

const getStoreLogoUrl = (logo) => {
  if (!logo) return "";

  if (/^https?:\/\//i.test(logo)) {
    return logo;
  }

  return `${SERVER_BASE_URL}/${logo.replace(/^\/+/, "")}`;
};

// فتح نافذة التعديل
const openStoreEdit = (store) => {
  if (!approved) return;
  setEditingStore(store);
  setEditShopName(store.shop_name || "");
  setLogoFile(null);
  setLogoPreview(
    store.shop_logo ? getStoreLogoUrl(store.shop_logo) : ""
  );
  setEditStoreError("");
};

// إغلاق النافذة
const closeStoreEdit = () => {
  if (savingStore) return;

  setEditingStore(null);
  setEditShopName("");
  setLogoFile(null);
  setLogoPreview("");
  setEditStoreError("");
};

// اختيار صورة جديدة
const handleLogoChange = (event) => {
  const file = event.target.files?.[0];

  if (!file) return;

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
  ];

  if (!allowedTypes.includes(file.type)) {
    setEditStoreError(t("اختر صورة JPG أو PNG أو WEBP فقط."));
    event.target.value = "";
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    setEditStoreError(t("حجم الصورة يجب ألا يتجاوز 5 MB."));
    event.target.value = "";
    return;
  }

  setEditStoreError("");
  setLogoFile(file);
  setLogoPreview(URL.createObjectURL(file));
};

// حفظ بيانات المحل
const saveStoreChanges = async () => {
  if (!editingStore) return;

  const trimmedName = editShopName.trim();

  if (!trimmedName) {
    setEditStoreError(t("اسم المحل مطلوب."));
    return;
  }

  try {
    setSavingStore(true);
    setEditStoreError("");

    const formData = new FormData();

    formData.append("store_id", editingStore.store_id);
    formData.append("shop_name", trimmedName);

    if (logoFile) {
      formData.append("shop_logo", logoFile);
    }

   const response = await api.post(
    "/api/vendor/stores/update",
    formData,
    {
        headers: {
            "Content-Type": undefined,
        },
    }
);

const updatedStore = response.data?.data;

    if (!updatedStore) {
      throw new Error(t("لم يتم استلام بيانات المحل بعد التحديث."));
    }

    setStores((previousStores) =>
      previousStores.map((store) =>
        Number(store.store_id) === Number(editingStore.store_id)
          ? { ...store, ...updatedStore }
          : store
      )
    );

    closeStoreEdit();

  } catch (err) {
    console.error("Failed to update store:", err);

    setEditStoreError(
      err.response?.data?.message ||
      err.message ||
      t("حدث خطأ أثناء تحديث بيانات المحل.")
    );
  } finally {
    setSavingStore(false);
  }
};
const loadRentals = async () => {
  try {
    setRentalsLoading(true);

    const response = await getVendorRentals();

    const result = response.data?.data;

    setRentals(
      Array.isArray(result)
        ? result
        : Array.isArray(result?.rentals)
          ? result.rentals
          : []
    );
  } catch (err) {
    console.error("Failed to load rentals:", err);
  } finally {
    setRentalsLoading(false);
  }
};

const loadNotifications = async () => {
  try {
    setNotificationsLoading(true);
    setNotificationError("");

    const response = await api.get("/api/notifications");
    const result = response.data?.data;

    const loadedNotifications = Array.isArray(result?.notifications)
      ? result.notifications
      : [];

    setNotifications(loadedNotifications);
    setUnreadCount(Number(result?.unread_count || 0));

    return loadedNotifications;

  } catch (err) {
    console.error("Failed to load notifications:", err);

    setNotificationError(
      err.response?.data?.message ||
      t("تعذر تحميل الإشعارات")
    );

    return [];

  } finally {
    setNotificationsLoading(false);
  }
};

const startRentalPayment = async (rentalId) => {
  try {
    setPayingRentalId(rentalId);
    setPaymentError(null);

    const response = await api.post(
      "/api/vendor/rentals/paymob/start",
      {
        rental_id: rentalId,
      }
    );

    const checkoutUrl =
      response.data?.data?.checkout_url;

    if (!checkoutUrl) {
      throw new Error(t("رابط الدفع غير موجود في استجابة الخادم"));
    }

    window.location.href = checkoutUrl;

  } catch (err) {
    console.error("Rental payment failed:", err);

    setPaymentError({
      rentalId,
      text: err.response ? readApiError(err).message : err.message || t("تعذر بدء عملية الدفع"),
    });

    setPayingRentalId(null);
  }
};

const markNotificationAsRead = async (notificationId) => {
  try {
    await api.post("/api/notifications/read", {
      notification_id: notificationId,
    });

    await loadNotifications();
  } catch (err) {
    console.error("Failed to mark notification as read:", err);
  }
};

const toggleNotifications = async () => {
  const nextState = !showNotifications;

  setShowNotifications(nextState);

  if (nextState) {
    const loadedNotifications = await loadNotifications();

    if (!Array.isArray(loadedNotifications)) return;

    const unreadNotifications = loadedNotifications.filter(
      (notification) => Number(notification.is_read) !== 1
    );

    try {
      await Promise.all(
        unreadNotifications.map((notification) =>
          api.post("/api/notifications/read", {
            notification_id: notification.notification_id,
          })
        )
      );

      await loadNotifications();
    } catch (err) {
      console.error("Failed to mark all notifications as read:", err);
    }
  }
};

  const loadStores = async ({ quiet = false } = {}) => {
    try {
      if (!quiet) setLoading(true);
      setError("");
      const response = await api.get("/api/vendor/stores");
      console.log("Vendor stores response:", response.data);
      /* * Response.success() غالبًا بيرجع: * * { * success: true, * message: "...", * data: [...] * } * * لذلك بنقرأ data. */ const result =
        response.data?.data;
      if (Array.isArray(result)) {
        setStores(result);
      } else {
        setStores([]);
      }
    } catch (err) {
      console.error("Failed to load vendor stores:", err);
      const message =
        err.response?.data?.message || t("حدث خطأ أثناء تحميل المحلات");
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
  loadStores();
  loadRentals();
  loadNotifications();
}, []);

  // An admin can decide while this page is open: look again when the vendor comes back to it.
  useEffect(() => {
    const check = () => refreshUser().catch(() => {});
    check();
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [refreshUser]);

  const signOut = async () => {
    setSigningOut(true);
    forgetPlace(user);
    await logout();
    navigate("/login", { replace: true });
  };

  const openStoreEditor = (storeId) => {
    navigate(`/vendor/store/${storeId}`);
  };
  if (loading) {
    return (
      <div style={styles.page}>
        {" "}
        <div style={styles.loading}> {t("جاري تحميل المحلات...")} </div>{" "}
      </div>
    );
  }
  return (
    <div style={styles.page}>
      {" "}
      <div style={styles.container}>
        {" "}
        <div style={styles.header} className="xcity-vendor-header">
  <div>
    <h1 style={styles.title}>{t("Vendor Dashboard")}</h1>
    <p style={styles.subtitle}>
      {t("إدارة محلاتك وتصميم المحل الافتراضي")}
    </p>
  </div>

  
<div style={styles.headerActions}>
  <LangSwitch style={{ height: "48px" }} />
  <button type="button" style={{ ...styles.notificationBell, width: "auto", padding: "0 16px", fontSize: "14px", fontWeight: "bold" }} onClick={() => setChangingPassword(true)}>
    {t("Change password")}
  </button>
  {changingPassword && <ChangePassword onClose={() => setChangingPassword(false)} />}
  <button type="button" style={{ ...styles.notificationBell, width: "auto", padding: "0 16px", fontSize: "14px", fontWeight: "bold" }} onClick={signOut} disabled={signingOut}>
    {signingOut ? t("جاري الخروج...") : t("تسجيل الخروج")}
  </button>
  <div style={styles.notificationWrapper} className="xcity-vendor-bell">
    <button
      style={styles.notificationBell}
      onClick={toggleNotifications}
      aria-label={t("الإشعارات")}
    >
      🔔

      {unreadCount > 0 && (
        <span style={styles.notificationBadge}>
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      )}
    </button>

    {showNotifications && (
      <div style={styles.notificationDropdown} className="xcity-vendor-bell-list">
        <div style={styles.dropdownHeader}>
          <div>
            <h3 style={styles.dropdownTitle}>{t("الإشعارات")}</h3>
            <span style={styles.dropdownSubtitle}>{t("لديك {0} إشعار غير مقروء", unreadCount)}</span>
          </div>

          <button
            style={styles.closeDropdown}
            onClick={() => setShowNotifications(false)}
          >
            ✕
          </button>
        </div>

        {notificationError && (
          <div style={styles.dropdownError}>
            {notificationError}
          </div>
        )}

        <div style={styles.notificationList}>
          {notificationsLoading ? (
            <div style={styles.dropdownEmpty}>
              {t("جاري تحميل الإشعارات...")}
            </div>
          ) : notifications.length === 0 ? (
            <div style={styles.dropdownEmpty}>
              <span style={{ fontSize: "30px" }}>🔕</span>
              <p>{t("لا توجد إشعارات حتى الآن")}</p>
            </div>
          ) : (
            notifications.map((notification) => {
              const isRead = Number(notification.is_read) === 1;

              return (
                <div
                  key={notification.notification_id}
                  style={{
                    ...styles.dropdownNotification,
                    background: isRead
                      ? "transparent"
                      : "rgba(124,60,255,.12)",
                  }}
                >
                  <div style={styles.notificationContent}>
                    <div style={styles.notificationTitleRow}>
                      <strong>{notification.title}</strong>

                      {!isRead && (
                        <span style={styles.unreadDot} />
                      )}
                    </div>

                    <p style={styles.notificationMessage}>
                      {notification.message}
                    </p>

                    <small style={styles.notificationDate}>
                      {notification.created_at}
                    </small>

{notification.notification_type === "RENTAL_APPROVED" &&
  notification.related_type === "RENTAL" &&
  notification.related_id && (
    <button
      style={{
        ...styles.payButton,
        opacity:
          payingRentalId === Number(notification.related_id)
            ? 0.6
            : 1,
      }}
      onClick={() =>
        startRentalPayment(Number(notification.related_id))
      }
      disabled={
        !approved ||
        payingRentalId === Number(notification.related_id)
      }
    >
      {payingRentalId === Number(notification.related_id)
        ? t("جاري تحويلك إلى Paymob...")
        : t("💳 ادفع الإيجار الآن")}
    </button>
  )}
{paymentError !== null &&
  notification.notification_type === "RENTAL_APPROVED" &&
  paymentError.rentalId === Number(notification.related_id) && (
    <p role="alert" style={styles.paymentError}>{paymentError.text}</p>
  )}
                    
                  </div>
                </div>
              );
            })
          )}
        </div>

        <button
          style={styles.dropdownRefresh}
          onClick={loadNotifications}
          disabled={notificationsLoading}
        >
          {t("تحديث الإشعارات")}
        </button>
      </div>
    )}
  </div>

  <button
    style={{ ...styles.refreshButton, opacity: approved ? 1 : 0.5, cursor: approved ? "pointer" : "not-allowed" }}
    onClick={() => setShowRent(!showRent)}
    disabled={!approved}
  >
    {showRent ? t("إغلاق") : t("استأجر محلًا")}
  </button>

  <button
    style={styles.refreshButton}
    onClick={() => {
      refreshUser().catch(() => {});
      loadStores();
      loadRentals();
    }}
  >
    {t("تحديث")}
  </button>
</div>

</div>{" "}
        {error && <div style={styles.error}> {error} </div>}{" "}
        {!approved && (
          <VendorApprovalCard
            reason={user?.status_reason}
            onCheck={refreshUser}
          />
        )}
        {approved && (showRent || (!error && stores.length === 0)) && (
          <VendorRentPanel
            rentals={rentals}
            onRentalsChanged={loadRentals}
          />
        )}
        {!error && stores.length === 0 && !approved && (
          <div style={styles.empty} dir={dir()}>
            {" "}
            <h2>{t("لا توجد محلات")}</h2>{" "}
            <p> {t("لا يوجد أي محل مرتبط بحساب الـVendor الحالي.")} </p>{" "}
          </div>
        )}{" "}
        {stores.length > 0 && (
          <div style={styles.grid} className="xcity-vendor-grid">
            {" "}
            {stores.map((store) => (
              <div key={store.store_id} style={styles.card}>
                {" "}
                <div
  style={{
    ...styles.logoContainer,
    cursor: "pointer",
  }}
  onClick={() => openStoreEdit(store)}
  title={t("اضغط لتعديل اسم المحل واللوجو")}
>
                  {" "}
                  {store.shop_logo ? (
                    <img
                      src={getStoreLogoUrl(store.shop_logo)}
                      alt={store.shop_name}
                      style={styles.logo}
                    />
                  ) : (
                    <div style={styles.logoPlaceholder}> 🏪 </div>
                  )}{" "}
                </div>{" "}
                <div style={styles.info}>
                  {" "}
                  <h2
  style={{
    ...styles.storeName,
    cursor: "pointer",
  }}
  onClick={() => openStoreEdit(store)}
  title={t("اضغط لتعديل اسم المحل")}
>
  {store.shop_name}
</h2>{" "}
                  <div style={styles.details}>
                    {" "}
                    <div>
                      {" "}
                      <span style={styles.label}> {t("Store ID")} </span>{" "}
                      <span style={styles.value}> <bdi dir="ltr">#{store.store_id}</bdi> </span>{" "}
                    </div>{" "}
                    <div>
                      {" "}
                      <span style={styles.label}> {t("Floor")} </span>{" "}
                      <span style={styles.value}>
                        {" "}
                        {store.floor_num ?? "-"}{" "}
                      </span>{" "}
                    </div>{" "}
                    <div>
                      {" "}
                      <span style={styles.label}> {t("Status")} </span>{" "}
                      <span
                        style={{
                          ...styles.status,
                          background:
                            Number(store.is_active) === 1
                              ? "rgba(34,197,94,.15)"
                              : "rgba(239,68,68,.15)",
                          color:
                            Number(store.is_active) === 1
                              ? "#22c55e"
                              : "#ef4444",
                        }}
                      >
                        {" "}
                        {Number(store.is_active) === 1
                          ? t("ACTIVE")
                          : t("INACTIVE")}{" "}
                      </span>{" "}
                    </div>{" "}
                  </div>{" "}
                  {store.shop_specializes && (
                    <p style={styles.specialization}>
                      {" "}
                      {store.shop_specializes}{" "}
                    </p>
                  )}{" "}
                  <button
                    style={{ ...styles.editorButton, opacity: approved ? 1 : 0.5 }}
                    disabled={!approved}
                    onClick={() => openStoreEditor(store.store_id)}
                  >{t("فتح محرر المحل")}</button>{" "}
                </div>{" "}
              </div>
            ))}{" "}
          </div>
        )}{" "}
      </div>{" "}
      {editingStore && (
  <div style={styles.modalOverlay}>
    <div style={styles.editModal}>

      <button
        style={styles.modalClose}
        onClick={closeStoreEdit}
        disabled={savingStore}
      >
        ✕
      </button>

      <h2 style={styles.modalTitle}>
        {t("تعديل بيانات المحل")}
      </h2>

      <p style={styles.modalSubtitle}>
        {editingStore.shop_name}
      </p>

      <label style={styles.modalLabel}>
        {t("اسم المحل")}
      </label>

      <input
        type="text"
        value={editShopName}
        onChange={(e) => setEditShopName(e.target.value)}
        placeholder={t("أدخل اسم المحل")}
        style={styles.modalInput}
        maxLength={500}
      />

      <label style={styles.modalLabel}>
        {t("لوجو المحل")}
      </label>

      <div style={styles.logoPreviewContainer}>
        {logoPreview ? (
          <img
            src={logoPreview}
            alt={t("Store logo preview")}
            style={styles.modalLogoPreview}
          />
        ) : (
          <div style={styles.logoPlaceholder}>
            🏪
          </div>
        )}
      </div>

      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleLogoChange}
        style={styles.fileInput}
      />

      {editStoreError && (
        <div style={styles.modalError}>
          {editStoreError}
        </div>
      )}

      <div style={styles.modalActions}>
        <button
          style={styles.cancelButton}
          onClick={closeStoreEdit}
          disabled={savingStore}
        >
          {t("إلغاء")}
        </button>

        <button
          style={styles.saveButton}
          onClick={saveStoreChanges}
          disabled={savingStore}
        >
          {savingStore ? t("جاري الحفظ...") : t("حفظ التعديلات")}
        </button>
      </div>

    </div>
  </div>
)}
    </div>
  );
}
const styles = {
  page: {
    minHeight: "100vh",
    background:
      "radial-gradient(circle at top, #24104d 0%, #090313 45%, #030107 100%)",
    color: "#fff",
    padding: "40px 20px",
    boxSizing: "border-box",
    fontFamily:
      "Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
  },
  container: { width: "100%", maxWidth: "1400px", margin: "0 auto" },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "20px",
    marginBottom: "35px",
  },
  title: {
    margin: 0,
    fontSize: "36px",
    fontWeight: 800,
    background: "linear-gradient(90deg, #c084fc, #e879f9, #a855f7)",
    WebkitBackgroundClip: "text",
    WebkitTextFillColor: "transparent",
  },
  subtitle: { margin: "8px 0 0", color: "#aaa", fontSize: "16px" },
  refreshButton: {
    border: "1px solid #7c3cff",
    background: "rgba(124,60,255,.12)",
    color: "#c084fc",
    padding: "11px 20px",
    borderRadius: "10px",
    cursor: "pointer",
    fontSize: "14px",
    fontWeight: 600,
  },
  error: {
    padding: "15px 18px",
    borderRadius: "12px",
    background: "rgba(239,68,68,.12)",
    border: "1px solid rgba(239,68,68,.35)",
    color: "#fca5a5",
    marginBottom: "25px",
  },
  loading: {
    minHeight: "100vh",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    color: "#c084fc",
    fontSize: "20px",
  },
  empty: {
    padding: "70px 20px",
    textAlign: "center",
    borderRadius: "18px",
    border: "1px solid rgba(192,132,252,.15)",
    background: "rgba(255,255,255,.03)",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
    gap: "25px",
  },
  card: {
    overflow: "hidden",
    borderRadius: "18px",
    border: "1px solid rgba(168,85,247,.25)",
    background:
      "linear-gradient(145deg, rgba(255,255,255,.07), rgba(255,255,255,.025))",
    boxShadow: "0 15px 45px rgba(0,0,0,.35)",
    transition: "transform .2s ease",
  },
  logoContainer: {
    width: "100%",
    height: "180px",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    background:
      "linear-gradient(135deg, rgba(124,60,255,.16), rgba(217,70,239,.08))",
    borderBottom: "1px solid rgba(255,255,255,.06)",
  },
  logo: {
    width: "120px",
    height: "120px",
    objectFit: "contain",
    borderRadius: "18px",
  },
  logoPlaceholder: {
    width: "90px",
    height: "90px",
    borderRadius: "20px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "40px",
    background: "rgba(124,60,255,.15)",
  },
  info: { padding: "22px" },
  storeName: { margin: "0 0 18px", fontSize: "23px", fontWeight: 700 },
  details: {
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    marginBottom: "15px",
  },
  label: { color: "#777", marginInlineEnd: "10px", fontSize: "13px" },
  value: { color: "#ddd", fontSize: "14px" },
  status: {
    display: "inline-block",
    padding: "4px 9px",
    borderRadius: "6px",
    fontSize: "11px",
    fontWeight: 700,
  },
  specialization: { color: "#aaa", fontSize: "14px", margin: "12px 0 20px" },
  editorButton: {
    width: "100%",
    border: "none",
    borderRadius: "10px",
    padding: "13px 16px",
    cursor: "pointer",
    color: "#fff",
    fontSize: "15px",
    fontWeight: 700,
    background: "linear-gradient(90deg, #7c3cff, #a855f7, #d946ef)",
    boxShadow: "0 8px 25px rgba(124,60,255,.25)",
  },
  rentalsSection: {
  marginBottom: "35px",
},

sectionHeader: {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "15px",
  marginBottom: "20px",
},

sectionTitle: {
  color: "#e9d5ff",
  fontSize: "24px",
  margin: "0 0 8px",
},

sectionSubtitle: {
  color: "#999",
  margin: 0,
},

rentalsGrid: {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
  gap: "20px",
},

rentalCard: {
  padding: "22px",
  borderRadius: "16px",
  border: "1px solid rgba(168,85,247,.25)",
  background: "rgba(255,255,255,.04)",
},

rentalCardHeader: {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "10px",
},

rentalStatus: {
  padding: "6px 10px",
  borderRadius: "7px",
  fontSize: "12px",
  fontWeight: 700,
},

rentalMessage: {
  color: "#c4b5fd",
  lineHeight: 1.7,
  margin: "18px 0",
},

rentalDetails: {
  display: "flex",
  flexDirection: "column",
  gap: "12px",
  marginBottom: "20px",
},

rentalDetailRow: {
  display: "flex",
  justifyContent: "space-between",
},

payButton: {
  width: "100%",
  border: "none",
  borderRadius: "10px",
  padding: "14px",
  background: "linear-gradient(90deg, #16a34a, #22c55e)",
  color: "#fff",
  fontWeight: 700,
  cursor: "pointer",
},

paymentError: {
  margin: "8px 0 0",
  color: "#fca5a5",
  fontSize: "13px",
  lineHeight: 1.6,
},

notificationsSection: {
  marginBottom: "35px",
},

notificationCard: {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "15px",
  padding: "16px",
  marginTop: "12px",
  borderRadius: "12px",
  border: "1px solid rgba(168,85,247,.2)",
  background: "rgba(255,255,255,.04)",
},

readButton: {
  border: "1px solid #7c3cff",
  background: "transparent",
  color: "#c084fc",
  padding: "8px 12px",
  borderRadius: "8px",
  cursor: "pointer",
  whiteSpace: "nowrap",
},

loadingText: {
  color: "#c084fc",
  padding: "20px",
},
headerActions: {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: "15px",
},

notificationBell: {
  position: "relative",
  width: "46px",
  height: "46px",
  borderRadius: "12px",
  border: "1px solid rgba(192,132,252,.35)",
  background: "rgba(124,60,255,.15)",
  color: "#fff",
  fontSize: "22px",
  cursor: "pointer",
},

notificationBadge: {
  position: "absolute",
  top: "-7px",
  insetInlineEnd: "-7px",
  minWidth: "19px",
  height: "19px",
  padding: "0 4px",
  borderRadius: "20px",
  background: "#ef4444",
  color: "#fff",
  fontSize: "11px",
  fontWeight: 700,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
},
notificationWrapper: {
  position: "relative",
},

notificationDropdown: {
  position: "absolute",
  top: "58px",
  insetInlineEnd: 0,
  width: "370px",
  maxWidth: "calc(100vw - 40px)",
  background: "#160d27",
  border: "1px solid rgba(192,132,252,.3)",
  borderRadius: "16px",
  boxShadow: "0 15px 45px rgba(0,0,0,.55)",
  zIndex: 1000,
  overflow: "hidden",
},

dropdownHeader: {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  padding: "18px",
  borderBottom: "1px solid rgba(255,255,255,.08)",
},

dropdownTitle: {
  margin: 0,
  color: "#e9d5ff",
  fontSize: "18px",
},

dropdownSubtitle: {
  display: "block",
  color: "#999",
  fontSize: "12px",
  marginTop: "5px",
},

closeDropdown: {
  background: "transparent",
  border: "none",
  color: "#aaa",
  fontSize: "18px",
  cursor: "pointer",
},

notificationList: {
  maxHeight: "380px",
  overflowY: "auto",
},

dropdownNotification: {
  padding: "15px 18px",
  borderBottom: "1px solid rgba(255,255,255,.06)",
},

notificationContent: {
  display: "flex",
  flexDirection: "column",
  gap: "8px",
},

notificationTitleRow: {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  color: "#e9d5ff",
},

notificationMessage: {
  color: "#ccc",
  fontSize: "13px",
  lineHeight: 1.7,
  margin: 0,
},

notificationDate: {
  color: "#888",
  fontSize: "11px",
},

unreadDot: {
  width: "8px",
  height: "8px",
  borderRadius: "50%",
  background: "#a855f7",
  flexShrink: 0,
},

dropdownEmpty: {
  padding: "35px 15px",
  textAlign: "center",
  color: "#aaa",
  fontSize: "13px",
},

dropdownError: {
  padding: "12px",
  color: "#fca5a5",
  fontSize: "12px",
},

dropdownRefresh: {
  width: "100%",
  padding: "13px",
  background: "rgba(124,60,255,.12)",
  border: "none",
  borderTop: "1px solid rgba(255,255,255,.08)",
  color: "#c084fc",
  cursor: "pointer",
},
modalOverlay: {
  position: "fixed",
  inset: 0,
  zIndex: 2000,
  background: "rgba(0,0,0,.75)",
  backdropFilter: "blur(6px)",
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  padding: "20px",
},

editModal: {
  position: "relative",
  width: "100%",
  maxWidth: "460px",
  padding: "30px",
  borderRadius: "20px",
  border: "1px solid rgba(168,85,247,.4)",
  background: "#160d27",
  boxShadow: "0 20px 70px rgba(0,0,0,.6)",
},

modalClose: {
  position: "absolute",
  top: "15px",
  insetInlineEnd: "15px",
  background: "transparent",
  border: "none",
  color: "#aaa",
  fontSize: "20px",
  cursor: "pointer",
},

modalTitle: {
  color: "#e9d5ff",
  fontSize: "24px",
  margin: "0 0 8px",
},

modalSubtitle: {
  color: "#999",
  marginBottom: "25px",
},

modalLabel: {
  display: "block",
  color: "#c4b5fd",
  marginBottom: "9px",
  fontSize: "14px",
},

modalInput: {
  width: "100%",
  boxSizing: "border-box",
  padding: "13px",
  marginBottom: "22px",
  borderRadius: "9px",
  border: "1px solid rgba(168,85,247,.4)",
  background: "#0d0718",
  color: "#fff",
  outline: "none",
  fontSize: "15px",
},

logoPreviewContainer: {
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  minHeight: "140px",
  marginBottom: "15px",
  borderRadius: "12px",
  background: "rgba(124,60,255,.08)",
},

modalLogoPreview: {
  width: "120px",
  height: "120px",
  objectFit: "contain",
  borderRadius: "15px",
},

fileInput: {
  width: "100%",
  color: "#ccc",
  marginBottom: "20px",
},

modalError: {
  padding: "12px",
  marginBottom: "15px",
  borderRadius: "8px",
  background: "rgba(239,68,68,.12)",
  color: "#fca5a5",
  fontSize: "13px",
},

modalActions: {
  display: "flex",
  gap: "12px",
  marginTop: "10px",
},

cancelButton: {
  flex: 1,
  padding: "12px",
  borderRadius: "9px",
  border: "1px solid #555",
  background: "transparent",
  color: "#ccc",
  cursor: "pointer",
},

saveButton: {
  flex: 2,
  padding: "12px",
  borderRadius: "9px",
  border: "none",
  background: "linear-gradient(90deg, #7c3cff, #a855f7)",
  color: "#fff",
  fontWeight: 700,
  cursor: "pointer",
},
};
export default VendorDashboard;
