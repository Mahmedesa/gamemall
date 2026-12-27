
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import api from "../../Api/axios";
import "./AddAdvertisement.css";

export default function AddAdvertisement() {
    const navigate = useNavigate();
    const { storeId } = useParams();
    const [searchParams] = useSearchParams();

    const [form, setForm] = useState({
        title: "",
        description: "",
        media_type: "IMAGE",
    });

    const [media, setMedia] = useState(null);
    const [preview, setPreview] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const subscriptionId = searchParams.get("subscription_id");

    const handleChange = (e) => {
        setForm((prev) => ({
            ...prev,
            [e.target.name]: e.target.value,
        }));
    };

    
const handleMediaChange = (e) => {
    const file = e.target.files?.[0];

    if (preview) {
        URL.revokeObjectURL(preview);
    }

    setMedia(file || null);
    setPreview(file ? URL.createObjectURL(file) : "");
};


    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setSuccess("");

        if (!storeId || !subscriptionId) {
            setError("بيانات المحل أو الاشتراك غير موجودة.");
            return;
        }

        if (!media) {
            setError("من فضلك اختر صورة أو فيديو للإعلان.");
            return;
        }

        const data = new FormData();
        data.append("store_id", storeId);
        data.append("subscription_id", subscriptionId);
        data.append("title", form.title);
        data.append("description", form.description);
        data.append("media_type", form.media_type);
        data.append("media", media);

        try {
            setLoading(true);

            const response = await api.post(
                "/api/vendor/advertisements",
                data
            );

            setSuccess("تم إرسال الإعلان للمراجعة. سيظهر في المول بعد موافقة الإدارة.");

            setTimeout(() => {
                navigate("/vendor");
            }, 1500);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "حصل خطأ أثناء إرسال الإعلان."
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="add-ad-page" dir="rtl">
            <div className="add-ad-card">
                <h2>إضافة إعلان جديد</h2>
                <p className="add-ad-subtitle">
                    أضف محتوى إعلانك وأرسله للمراجعة. لا يظهر الإعلان في المول إلا بعد موافقة الإدارة عليه.
                </p>

                {error && <div className="add-ad-message error">{error}</div>}
                {success && <div className="add-ad-message success">{success}</div>}

                <form onSubmit={handleSubmit}>
                    <label>عنوان الإعلان</label>
                    <input
                        type="text"
                        name="title"
                        value={form.title}
                        onChange={handleChange}
                        maxLength={200}
                        required
                        placeholder="اكتب عنوان الإعلان"
                    />

                    <label>وصف الإعلان</label>
                    <textarea
                        name="description"
                        value={form.description}
                        onChange={handleChange}
                        maxLength={5000}
                        rows={5}
                        placeholder="اكتب وصف الإعلان"
                    />

                    <label>نوع الوسائط</label>
                    <select
                        name="media_type"
                        value={form.media_type}
                        onChange={(e) => {
                            setForm((prev) => ({
                                ...prev,
                                media_type: e.target.value,
                            }));
                            setMedia(null);
                            setPreview("");
                        }}
                    >
                        <option value="IMAGE">صورة</option>
                        <option value="VIDEO">فيديو</option>
                    </select>

                    <label>
                        {form.media_type === "IMAGE" ? "صورة الإعلان" : "فيديو الإعلان"}
                    </label>

                    <input
                        type="file"
                        accept={
                            form.media_type === "IMAGE"
                                ? "image/jpeg,image/png,image/webp"
                                : "video/mp4"
                        }
                        onChange={handleMediaChange}
                        required
                    />

                    {preview && (
                        <div className="add-ad-preview">
                            {form.media_type === "IMAGE" ? (
                                <img src={preview} alt="معاينة الإعلان" />
                            ) : (
                                <video src={preview} controls />
                            )}
                        </div>
                    )}

                    <button type="submit" disabled={loading}>
                        {loading ? "جاري الإرسال..." : "إرسال الإعلان للمراجعة"}
                    </button>
                </form>
            </div>
        </div>
    );
}
