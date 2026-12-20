import { Component, useEffect, useState } from "react";

import AvatarCustomizer from "../Componant/Mall/AvatarCustomizer";
import AvatarScreenMusic from "../Componant/Avatar/AvatarScreenMusic";
import { loadProfile, saveProfile } from "../avatar/avatarApi";
import { withoutTryOn } from "../avatar/wardrobe";
import { useAuth } from "../context/AuthContext";

/*
|--------------------------------------------------------------------------
| Avatar screen  (route: /avatar)
|--------------------------------------------------------------------------
| The customer's own avatar on a page of its own: same editor as the mall's
| "تخصيص شكل الأفاتار" button (Componant/Mall/AvatarCustomizer.jsx), saved
| to the same server profile, so the mall and the phone app show the result.
|
| Background music for this screen: Componant/Avatar/AvatarScreenMusic.jsx
|--------------------------------------------------------------------------
*/

// Where Cancel / Save go: the mall when we came from it, else the home page.
// A full page load (not an in-app route change), the same way the mall opens
// this screen: the mall's 3D page is not built to remount inside the same app.
function leave() {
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
                <div>حصلت مشكلة في شاشة الأفاتار</div>
                <button type="button" onClick={leave} style={{ padding: "10px 22px", borderRadius: 10, border: "none", background: "#7c3cff", color: "#fff", cursor: "pointer" }}>
                    رجوع للمول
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
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        let alive = true;
        loadProfile(user).then(({ profile: p }) => {
            if (alive) setProfile(withoutTryOn(p) || {});
        });
        return () => {
            alive = false;
        };
    }, [user]);

    const backToMall = leave;

    const save = async (next) => {
        setSaving(true);
        try {
            const saved = await saveProfile(withoutTryOn(next), user);
            setProfile(saved);
            backToMall();
        } finally {
            setSaving(false);
        }
    };

    return (
        <div style={{ position: "relative", width: "100vw", height: "100vh", background: "#0a0c12", overflow: "hidden" }}>
            <AvatarScreenMusic />

            {profile === null ? (
                <div style={{ color: "#9ca3af", display: "flex", alignItems: "center", justifyContent: "center", height: "100%", fontFamily: "sans-serif" }}>
                    Loading...
                </div>
            ) : (
                <AvatarCustomizer initialProfile={profile} saving={saving} onConfirm={save} onCancel={backToMall} />
            )}
        </div>
    );
}
