import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { registerCustomer, registerVendor } from "../../Api/authApi";
import { readApiError } from "../../Api/apiError";
import { AVATAR_SETUP_URL, rememberSignUpGender } from "../../avatar/avatarSetup";
import AuthError from "../../Componant/Auth/AuthError";
import { checkSignUp, signUpBody } from "./signUpRules";
import "./Login.css";
import "./Register.css";
import { t } from "../../i18n";
import LangSwitch from "../../i18n/LangSwitch";

const GENDERS = [
    [0, "Prefer not to say"],
    [1, "Male"],
    [2, "Female"],
];

const FIX_FIELDS = { get message() { return t("Please fix the marked fields."); }, retryAfter: 0 };

function Field({ name, label, required, wide, hint, error, children }) {
    return (
        <div className={`register-field${wide ? " wide" : ""}${error ? " invalid" : ""}`}>
            <label htmlFor={`signup-${name}`}>
                {label} {required ? <span className="required">*</span> : t("(optional)")}
            </label>
            {children}
            {error ? (
                <p className="field-error" id={`signup-${name}-error`}>{t(error)}</p>
            ) : (
                hint && <p className="field-hint">{hint}</p>
            )}
        </div>
    );
}

export default function Register() {
    const { login } = useAuth();
    const navigate = useNavigate();
    const formRef = useRef(null);

    const [vendor, setVendor] = useState(false);
    const [form, setForm] = useState({ Gender: 0 });
    const [errors, setErrors] = useState({});
    const [error, setError] = useState(null);
    const [showPassword, setShowPassword] = useState(false);
    const [showMore, setShowMore] = useState(false);
    const [loading, setLoading] = useState(false);

    const set = (name, value) => {
        setForm((f) => ({ ...f, [name]: value }));
        setErrors((e) => ({ ...e, [name]: undefined }));
        setError(null);
    };

    const chooseType = (isVendor) => {
        setVendor(isVendor);
        setErrors({});
        setError(null);
    };

    const showErrors = (fields, general) => {
        setErrors(fields);
        setError(general);
        if (["establishment_year", "Number_employees", "capital", "About_company"].some((n) => fields[n])) {
            setShowMore(true);
        }
        setTimeout(() => formRef.current?.querySelector(".invalid input, .invalid textarea")?.focus());
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (loading) return;

        const found = checkSignUp(form, vendor);
        if (Object.keys(found).length) {
            showErrors(found, FIX_FIELDS);
            return;
        }

        setLoading(true);
        setError(null);
        setErrors({});

        try {
            await (vendor ? registerVendor : registerCustomer)(signUpBody(form, vendor));
        } catch (err) {
            const problem = readApiError(err);
            const hasFields = Object.keys(problem.fields).length > 0;
            showErrors(problem.fields, hasFields ? FIX_FIELDS : problem);
            setLoading(false);
            return;
        }

        try {
            await login({ username: form.username.trim(), password: form.password });
        } catch {
            // The account exists; only signing in failed.
            navigate("/login", { state: { created: true }, replace: true });
            return;
        }

        if (!vendor) rememberSignUpGender(form.Gender);
        // full page load, the same way login opens these pages
        window.location.replace(vendor ? "/vendor" : AVATAR_SETUP_URL);
    };

    const input = (name, label, { type = "text", ...options } = {}, attributes = {}) => (
        <Field name={name} label={t(label)} error={errors[name]} {...options}>
            <div className="input-group">
                <input
                    id={`signup-${name}`}
                    name={name}
                    type={type}
                    value={form[name] || ""}
                    onChange={(e) => set(name, e.target.value)}
                    aria-invalid={!!errors[name]}
                    aria-describedby={errors[name] ? `signup-${name}-error` : undefined}
                    {...attributes}
                />
                {name === "password" && (
                    <button
                        type="button"
                        className="password-toggle"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? t("Hide passwords") : t("Show passwords")}
                    >
                        {showPassword ? t("Hide") : t("Show")}
                    </button>
                )}
            </div>
        </Field>
    );

    const passwordType = showPassword ? "text" : "password";

    return (
        <div className="login-page register-page">
            <div className="login-background-overlay"></div>
            <div className="login-background-glow glow-one"></div>
            <div className="login-background-glow glow-two"></div>

            <header className="login-brand">
                <picture className="brand-icon"><source srcSet="/brand/xcity-tile-2.webp" type="image/webp" /><img src="/brand/xcity-tile-2.png" width="46" height="46" alt="" /></picture>
                <div className="brand-text">
                    <h1>{t("XCity Mall")}</h1>
                    <span>{t("VIRTUAL GAMING MALL")}</span>
                </div>
            </header>

            <main className="login-container">
                <div className="login-card">
                    <LangSwitch both />
                    <div className="login-card-header">
                        <h2>{t("CREATE ACCOUNT")}</h2>
                        <p>{vendor ? t("Open your store in the Virtual Mall") : t("Join the Virtual Mall")}</p>
                    </div>

                    <div className="register-tabs" role="tablist" aria-label={t("Account type")}>
                        <button type="button" role="tab" aria-selected={!vendor} onClick={() => chooseType(false)}>
                            {t("Customer")}
                        </button>
                        <button type="button" role="tab" aria-selected={vendor} onClick={() => chooseType(true)}>
                            {t("Vendor")}
                        </button>
                    </div>

                    {vendor && (
                        <p className="register-note">
                            {t("Your vendor account works right away. An admin approves each store rental and each advert.")}
                        </p>
                    )}

                    <form className="login-form" onSubmit={handleSubmit} ref={formRef} noValidate>
                        <div className="register-grid">
                            {input("username", "Username", { required: true }, { autoComplete: "username" })}
                            {input("email", "Email", { required: true, type: "email" }, { autoComplete: "email" })}
                            {input(
                                "password",
                                "Password",
                                { required: true, type: passwordType, hint: t("At least 8 characters") },
                                { autoComplete: "new-password" }
                            )}
                            {input(
                                "confirm",
                                "Confirm password",
                                { required: true, type: passwordType },
                                { autoComplete: "new-password" }
                            )}
                            {input("phone", "Phone", { required: vendor, type: "tel", wide: !vendor }, { autoComplete: "tel" })}

                            {vendor ? (
                                <>
                                    {input("Vendors_com_name", "Company name", { required: true }, { autoComplete: "organization", maxLength: 200 })}
                                    {input("com_owner_name", "Owner name", { required: true }, { maxLength: 200 })}
                                    {input("Trade_name", "Trade name", {}, { maxLength: 200 })}
                                </>
                            ) : (
                                <>
                                    {input("first_name", "First name", {}, { autoComplete: "given-name", maxLength: 100 })}
                                    {input("last_name", "Last name", {}, { autoComplete: "family-name", maxLength: 100 })}
                                    <fieldset className={`register-field wide${errors.Gender ? " invalid" : ""}`}>
                                        <legend>{t("Gender (optional)")}</legend>
                                        <div className="gender-options">
                                            {GENDERS.map(([value, label]) => (
                                                <button
                                                    key={value}
                                                    type="button"
                                                    aria-pressed={form.Gender === value}
                                                    onClick={() => set("Gender", value)}
                                                >
                                                    {t(label)}
                                                </button>
                                            ))}
                                        </div>
                                        {errors.Gender && <p className="field-error">{t(errors.Gender)}</p>}
                                    </fieldset>
                                    {input("birth_date", "Birth date", { type: "date", wide: true }, { autoComplete: "bday" })}
                                </>
                            )}

                            {vendor && showMore && (
                                <>
                                    {input("establishment_year", "Established (year)", {}, { inputMode: "numeric" })}
                                    {input("Number_employees", "Number of employees", {}, { inputMode: "numeric" })}
                                    {input("capital", "Capital", { wide: true }, { inputMode: "numeric" })}
                                    <Field name="About_company" label={t("About the company")} wide error={errors.About_company}>
                                        <div className="input-group tall">
                                            <textarea
                                                id="signup-About_company"
                                                rows={3}
                                                maxLength={5000}
                                                value={form.About_company || ""}
                                                onChange={(e) => set("About_company", e.target.value)}
                                            />
                                        </div>
                                    </Field>
                                </>
                            )}
                        </div>

                        {vendor && (
                            <button type="button" className="register-more" onClick={() => setShowMore(!showMore)}>
                                {showMore ? t("− Fewer company details") : t("+ More company details (optional)")}
                            </button>
                        )}

                        {error && <AuthError key={error.message + error.retryAfter} error={error} />}

                        <button type="submit" className="login-button" disabled={loading}>
                            {loading ? (
                                <>
                                    <span className="spinner"></span>
                                    {t("CREATING ACCOUNT...")}
                                </>
                            ) : (
                                <>
                                    {vendor ? t("CREATE VENDOR ACCOUNT") : t("CREATE ACCOUNT")}
                                    <span className="button-arrow">→</span>
                                </>
                            )}
                        </button>
                    </form>

                    <div className="register-section">
                        <span>{t("Already registered?")}</span>
                        <button type="button" onClick={() => navigate("/login")}>
                            {t("Login")}
                        </button>
                    </div>
                </div>
            </main>
        </div>
    );
}
