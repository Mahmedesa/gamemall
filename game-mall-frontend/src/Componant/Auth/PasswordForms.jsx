import { useEffect, useRef, useState } from "react";
import { changePassword, forgotPassword } from "../../Api/authApi";
import { readApiError } from "../../Api/apiError";
import AuthError from "./AuthError";
import { dir, t } from "../../i18n";
import "./PasswordForms.css";

/** The server's rules (PasswordService.php), so most mistakes show before sending. */
export function checkNewPassword(next, again) {
    if (!next) return { new_password: t("Password is required") };
    if (next.length < 8) return { new_password: t("Password must be at least 8 characters") };
    if (new TextEncoder().encode(next).length > 72) return { new_password: t("Password is too long") };
    if (next !== again) return { new_password_confirmation: t("The two passwords do not match") };
    return {};
}

export function PasswordInput({ label, value, onChange, error, show, autoComplete, autoFocus }) {
    return (
        <label className="pw-field">
            {label}
            <input
                type={show ? "text" : "password"}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                autoComplete={autoComplete}
                autoFocus={autoFocus}
                aria-invalid={!!error}
                dir="ltr"
            />
            {error && <small role="alert">{error}</small>}
        </label>
    );
}

export function ShowPassword({ show, onChange }) {
    return (
        <label className="pw-show">
            <input type="checkbox" checked={show} onChange={(e) => onChange(e.target.checked)} />
            {t("Show password")}
        </label>
    );
}

function Dialog({ title, onClose, children }) {
    return (
        // keys typed here must not walk the avatar behind it
        <div className="pw-back" onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") onClose(); }} onKeyUp={(e) => e.stopPropagation()}>
            <div className="pw-card" role="dialog" aria-modal="true" aria-label={title} dir={dir()}>
                <h2>{title}</h2>
                {children}
            </div>
        </div>
    );
}

export function ChangePassword({ onClose }) {
    const [form, setForm] = useState({ current_password: "", new_password: "", new_password_confirmation: "" });
    const [show, setShow] = useState(false);
    const [fields, setFields] = useState({});
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(false);
    const set = (name) => (value) => {
        setForm({ ...form, [name]: value });
        setFields({ ...fields, [name]: undefined });
        setError(null);
    };

    const submit = async (e) => {
        e.preventDefault();
        const wrong = form.current_password
            ? checkNewPassword(form.new_password, form.new_password_confirmation)
            : { current_password: t("Enter your current password") };
        setFields(wrong);
        setError(null);
        if (Object.keys(wrong).length) return;
        setBusy(true);
        try {
            await changePassword(form);
            setDone(true);
        } catch (err) {
            const read = readApiError(err);
            setFields(read.fields);
            if (!Object.keys(read.fields).length) setError(read);
        } finally {
            setBusy(false);
        }
    };

    if (done) {
        return (
            <Dialog title={t("Password changed")} onClose={onClose}>
                <p>{t("Your new password is saved. You stay signed in here; other devices have been signed out.")}</p>
                <button type="button" className="pw-main" autoFocus onClick={onClose}>{t("OK")}</button>
            </Dialog>
        );
    }

    return (
        <Dialog title={t("Change password")} onClose={onClose}>
            <form onSubmit={submit} noValidate>
                <PasswordInput label={t("Current password")} value={form.current_password} onChange={set("current_password")} error={fields.current_password} show={show} autoComplete="current-password" autoFocus />
                <PasswordInput label={t("New password (at least 8 characters)")} value={form.new_password} onChange={set("new_password")} error={fields.new_password} show={show} autoComplete="new-password" />
                <PasswordInput label={t("New password again")} value={form.new_password_confirmation} onChange={set("new_password_confirmation")} error={fields.new_password_confirmation} show={show} autoComplete="new-password" />
                <ShowPassword show={show} onChange={setShow} />
                {error && <AuthError key={error.message + error.retryAfter} error={error} />}
                <div className="pw-row">
                    <button type="submit" className="pw-main" disabled={busy}>{busy ? t("Saving...") : t("Save")}</button>
                    <button type="button" onClick={onClose}>{t("Cancel")}</button>
                </div>
            </form>
        </Dialog>
    );
}

export function ForgotPassword({ onClose }) {
    const [email, setEmail] = useState("");
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const [sent, setSent] = useState(false);
    const input = useRef(null);
    useEffect(() => input.current?.focus(), []);

    const submit = async (e) => {
        e.preventDefault();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
            setError({ message: t("Email is not valid"), retryAfter: 0 });
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await forgotPassword(email.trim());
            setSent(true);
        } catch (err) {
            setError(readApiError(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog title={t("Forgot password?")} onClose={onClose}>
            {sent ? (
                <>
                    <p>{t("If this email belongs to an account, we have sent a link to it. The link works for 30 minutes. Look in the spam folder too.")}</p>
                    <button type="button" className="pw-main" autoFocus onClick={onClose}>{t("OK")}</button>
                </>
            ) : (
                <form onSubmit={submit} noValidate>
                    <p>{t("Enter the email of your account. We will send you a link to choose a new password.")}</p>
                    <label className="pw-field">
                        {t("Email")}
                        <input ref={input} type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} autoComplete="email" dir="ltr" />
                    </label>
                    {error && <AuthError key={error.message + error.retryAfter} error={error} />}
                    <div className="pw-row">
                        <button type="submit" className="pw-main" disabled={busy}>{busy ? t("Sending...") : t("Send the link")}</button>
                        <button type="button" onClick={onClose}>{t("Cancel")}</button>
                    </div>
                </form>
            )}
        </Dialog>
    );
}
