import { useState } from "react";
import { Link } from "react-router-dom";
import { resetPassword } from "../../Api/authApi";
import { readApiError } from "../../Api/apiError";
import AuthError from "../../Componant/Auth/AuthError";
import { PasswordInput, ShowPassword, checkNewPassword } from "../../Componant/Auth/PasswordForms";
import LangSwitch from "../../i18n/LangSwitch";
import { dir, t } from "../../i18n";
import "./Login.css";

/** Opened from the link in the email: /reset-password#<token>. */
export default function ResetPassword() {
    const [token] = useState(() => window.location.hash.slice(1));
    const [next, setNext] = useState("");
    const [again, setAgain] = useState("");
    const [show, setShow] = useState(false);
    const [fields, setFields] = useState({});
    const [error, setError] = useState(token ? null : { message: t("This link is not complete. Open it again from the email."), retryAfter: 0 });
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(false);

    const submit = async (e) => {
        e.preventDefault();
        const wrong = checkNewPassword(next, again);
        setFields(wrong);
        setError(null);
        if (Object.keys(wrong).length) return;
        setBusy(true);
        try {
            await resetPassword({ token, new_password: next, new_password_confirmation: again });
            window.history.replaceState(null, "", "/reset-password"); // the used link is of no use any more
            setDone(true);
        } catch (err) {
            const read = readApiError(err);
            setFields(read.fields);
            if (!Object.keys(read.fields).length) setError(read);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="login-page" style={{ display: "grid", placeItems: "center", padding: 16 }}>
            <div className="pw-card" dir={dir()} style={{ position: "relative", zIndex: 5 }}>
                <LangSwitch both />
                <h2>{t("Choose a new password")}</h2>
                {done ? (
                    <p>{t("Your new password is saved. You can sign in now.")}</p>
                ) : (
                    <form onSubmit={submit} noValidate>
                        <PasswordInput label={t("New password (at least 8 characters)")} value={next} onChange={setNext} error={fields.new_password} show={show} autoComplete="new-password" autoFocus />
                        <PasswordInput label={t("New password again")} value={again} onChange={setAgain} error={fields.new_password_confirmation} show={show} autoComplete="new-password" />
                        <ShowPassword show={show} onChange={setShow} />
                        {error && <AuthError key={error.message + error.retryAfter} error={error} />}
                        <div className="pw-row">
                            <button type="submit" className="pw-main" disabled={busy || !token}>{busy ? t("Saving...") : t("Save")}</button>
                        </div>
                    </form>
                )}
                <p style={{ margin: "18px 0 0", textAlign: "center" }}><Link to="/login" style={{ color: "#c4b5fd" }}>{t("Go to sign in")}</Link></p>
            </div>
        </div>
    );
}
