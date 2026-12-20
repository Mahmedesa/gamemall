import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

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

export default function AvatarPage() {
    const { user } = useAuth();
    const navigate = useNavigate();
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

    const backToMall = () => navigate("/mall");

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
