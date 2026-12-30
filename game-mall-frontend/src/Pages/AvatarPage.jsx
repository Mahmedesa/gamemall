import { Component, useEffect, useState } from "react";

import AvatarCustomizer from "../Componant/Mall/AvatarCustomizer";
import AvatarScreenMusic from "../Componant/Avatar/AvatarScreenMusic";
import { defaultProfile, loadProfile, saveProfile } from "../avatar/avatarApi";
import { isAvatarSetup, signUpBodyType } from "../avatar/avatarSetup";
import { withoutTryOn } from "../avatar/wardrobe";
import { useAuth } from "../context/AuthContext";
import { t } from "../i18n";

/*
|--------------------------------------------------------------------------
| Avatar screen  (route: /avatar)
|--------------------------------------------------------------------------
| The customer's own avatar on a page of its own: same editor as the mall's
| "تخصيص شكل الأفاتار" button (Componant/Mall/AvatarCustomizer.jsx), saved
| to the same server profile, so the mall and the phone app show the result.
|
| /avatar?setup=1 is the last step of customer sign-up: it starts from the
| gender chosen there, can be skipped, and always goes on to the mall.
|
| Background music for this screen: Componant/Avatar/AvatarScreenMusic.jsx
|--------------------------------------------------------------------------
*/

// Where Cancel / Save go: the mall when we came from it, else the home page.
// A full page load (not an in-app route change), the same way the mall opens
// this screen: the mall's 3D page is not built to remount inside the same app.
function leave() {
    if (isAvatarSetup()) {
        window.location.replace("/mall");
        return;
    }
    const fromMall = /\/mall(\?|#|$)/.test(document.referrer.replace(/^https?:\/\/[^/]+/, ""));
    window.location.assign(fromMall ? "/mall" : "/");
}

class ScreenBoundary extends Component {
    state = { failed: false };
    static getDerivedStateFromError() {
        return { failed: true };
    }
    componentDidCatch(e) {
        console.error("Avatar screen error:", e);
    }
    render() {
        if (!this.state.failed) return this.props.children;
        return (
            <div style={{ height: "100vh", display: "flex", flexDirection: "column", gap: 14, alignItems: "center", justifyContent: "center", background: "#0a0c12", color: "#fff", fontFamily: "sans-serif" }}>
                <div>{t("حصلت مشكلة في شاشة الأفاتار")}</div>
                <button type="button" onClick={leave} style={{ padding: "10px 22px", borderRadius: 10, border: "none", background: "#7c3cff", color: "#fff", cursor: "pointer" }}>
                    {t("رجوع للمول")}
                </button>
            </div>
        );
    }
}

export default function AvatarPage() {
    return (
        <ScreenBoundary>
            <AvatarScreen />
        </ScreenBoundary>
    );
}

function AvatarScreen() {
    const { user } = useAuth();
    const [profile, setProfile] = useState(null);
    const [isNew, setIsNew] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveFailed, setSaveFailed] = useState(false);
    const setup = isAvatarSetup() && user?.account_type === "customer";

    useEffect(() => {
        let alive = true;
        loadProfile(user).then(({ profile: p, isNew: none }) => {
            if (!alive) return;
            setIsNew(none);
            setProfile(none && setup ? defaultProfile(signUpBodyType()) : withoutTryOn(p) || {});
        });
        return () => {
            alive = false;
        };
    }, [user, setup]);

    const backToMall = leave;

    const skip = async () => {
        // Nothing saved yet (no gender given): keep the default, so the mall
        // does not ask again. updatedAt 1 = older than any avatar made later.
        if (isNew && !saveFailed) {
            setSaving(true);
            await saveProfile({ ...profile, updatedAt: 1 }, user, { keepTime: true });
        }
        leave();
    };

    const save = async (next) => {
        setSaving(true);
        try {
            const saved = await saveProfile(withoutTryOn(next), user, { throwOnFail: setup });
            setProfile(saved);
            backToMall();
        } catch (err) {
            console.warn("Avatar save failed:", err?.message || err);
            setSaveFailed(true);
        } finally {
            setSaving(false);
        }
    };

    return (
        <div style={{ position: "relative", width: "100vw", height: "100vh", background: "#0a0c12", overflow: "hidden" }}>
            <AvatarScreenMusic />

            {profile === null ? (
                <div style={{ color: "#9ca3af", display: "flex", alignItems: "center", justifyContent: "center", height: "100%", fontFamily: "sans-serif" }}>
                    {t("Loading...")}
                </div>
            ) : (
                <AvatarCustomizer
                    initialProfile={profile}
                    saving={saving}
                    onConfirm={save}
                    onCancel={setup ? skip : backToMall}
                    {...(setup && {
                        title: t("حسابك جاهز، اعمل شخصيتك"),
                        subtitle: t("آخر خطوة قبل المول. تقدر تغيّر شكلها بعدين من المول في أي وقت."),
                        cancelLabel: saveFailed ? t("المتابعة إلى المول") : t("تخطي الآن"),
                        confirmLabel: saveFailed ? t("حاول مرة أخرى") : t("حفظ ودخول المول"),
                        notice: saveFailed
                            ? t("حسابك سليم، لكن تعذر حفظ الشخصية على السيرفر. هي محفوظة في هذا المتصفح وهتتبعت بعدين. حاول مرة أخرى أو كمّل للمول.")
                            : "",
                    })}
                />
            )}
        </div>
    );
}
