import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { readApiError } from "../../Api/apiError";
import { passwordOptions } from "../../Api/authApi";
import { ForgotPassword } from "../../Componant/Auth/PasswordForms";
import AuthError from "../../Componant/Auth/AuthError";
import "./Login.css";
import LangSwitch from "../../i18n/LangSwitch";
import { t } from "../../i18n";

function Login() {
    const { login } = useAuth();
    const navigate = useNavigate();
    // set by the sign-up page when the account was made but signing in failed
    const justCreated = useLocation().state?.created === true;

    const [form, setForm] = useState({
        username: "",
        password: "",
    });

    const [rememberMe, setRememberMe] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [enteringMall, setEnteringMall] = useState(false);
    const [canReset, setCanReset] = useState(false);
    const [forgot, setForgot] = useState(false);

    // only offered when the server can send email
    useEffect(() => {
        passwordOptions()
            .then((r) => setCanReset(r.data?.data?.reset_by_email === true))
            .catch(() => {});
    }, []);

    const handleChange = (e) => {
        setForm({
            ...form,
            [e.target.name]: e.target.value,
        });

        if (error) {
            setError(null);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        setError(null);
        setLoading(true);

        try {
            const user = await login(form);

            /*
             * Remember me
             *
             * Authentication itself is already handled
             * by AuthContext/localStorage.
             *
             * This flag can be used later when we build
             * session persistence logic.
             */
            localStorage.setItem(
                "gamemall_remember",
                rememberMe ? "1" : "0"
            );

            console.log(
                `Welcome ${user.username} (${user.account_type})`
            );

            /*
             * Temporary navigation.
             *
             * Later we will replace this with
             * role-based dashboard navigation.
             */
            setEnteringMall(true);

            setTimeout(() => {
                if (user.account_type === "vendor") {
                    window.location.href = "/vendor";
                } else if (user.account_type === "customer") {
                    window.location.href = "/mall";
                } else if (user.account_type === "user") {
                    // the page itself refuses accounts without an admin role
                    window.location.href = "/admin/vendors";
                } else {
                    window.location.href = "/";
                }
            }, 3200);
        } catch (error) {
            console.error(error);

            setError(readApiError(error));
        } finally {
            setLoading(false);
        }
    };

    const handleCreateAccount = (e) => {
        e.preventDefault();

        navigate("/register");
    };

    return (
        <div className={`login-page ${enteringMall ? "mall-entering" : ""}`}>

            {/* Background overlays */}
            <div className="login-background-overlay"></div>
            <div className="login-background-glow glow-one"></div>
            <div className="login-background-glow glow-two"></div>

            {/* =========================================
                MALL ENTRANCE ANIMATION
            ========================================= */}

            <div className="mall-entrance-animation">

                <div className="entrance-light"></div>

                <div className="mall-door door-left">
                    <div className="door-frame"></div>
                    <div className="door-glass"></div>
                </div>

                <div className="mall-door door-right">
                    <div className="door-frame"></div>
                    <div className="door-glass"></div>
                </div>

                <div className="mall-avatar">
                    <img
                        src="/images/avatar.webp"
                        alt={t("Avatar")}
                    />
                </div>

            </div>

            {/* Top Branding */}
            <header className="login-brand">

                <picture className="brand-icon"><source srcSet="/brand/xcity-tile-2.webp" type="image/webp" /><img src="/brand/xcity-tile-2.png" width="46" height="46" alt="" /></picture>

                <div className="brand-text">
                    <h1>{t("XCity Mall")}</h1>
                    <span>{t("VIRTUAL GAMING MALL")}</span>
                </div>

            </header>

            {/* Side Navigation */}
            <aside className="mall-side-nav left-nav">

                <div className="side-nav-line"></div>

                <span>{t("DISCOVER")}</span>
                <span>{t("SHOP")}</span>
                <span>{t("PLAY")}</span>
                <span>{t("CONNECT")}</span>

                <div className="side-game-icon">
                    🎮
                </div>

            </aside>

            <aside className="mall-side-nav right-nav">

                <div className="side-nav-line"></div>

                <span>{t("YOUR")}</span>
                <span>{t("ULTIMATE")}</span>
                <span>{t("GAMING")}</span>
                <span>{t("DESTINATION")}</span>

                <div className="side-game-icon">
                    ◈
                </div>

            </aside>

            {/* Login Card */}
            <main className="login-container">

                <div className="login-card">

                    <LangSwitch both />

                    {/* Card Header */}
                    <div className="login-card-header">

                        <div className="controller-icon">
                            🎮
                        </div>

                        <div className="header-line">
                            <span></span>
                            <span></span>
                        </div>

                        <h2>{t("WELCOME BACK")}</h2>

                        <p>
                            {justCreated
                                ? t("Your account is ready. Sign in to continue.")
                                : t("Enter the Virtual Mall")}
                        </p>

                    </div>

                    {/* Login Form */}
                    <form
                        className="login-form"
                        onSubmit={handleSubmit}
                    >

                        {/* Username */}
                        <div className="input-group">

                            <div className="input-icon">
                                👤
                            </div>

                            <input
                                type="text"
                                name="username"
                                placeholder={t("Username")}
                                value={form.username}
                                onChange={handleChange}
                                autoComplete="username"
                                required
                            />

                        </div>

                        {/* Password */}
                        <div className="input-group">

                            <div className="input-icon">
                                🔒
                            </div>

                            <input
                                type={
                                    showPassword
                                        ? "text"
                                        : "password"
                                }
                                name="password"
                                placeholder={t("Password")}
                                value={form.password}
                                onChange={handleChange}
                                autoComplete="current-password"
                                required
                            />

                            <button
                                type="button"
                                className="password-toggle"
                                onClick={() =>
                                    setShowPassword(
                                        !showPassword
                                    )
                                }
                                aria-label={
                                    showPassword
                                        ? t("Hide password")
                                        : t("Show password")
                                }
                            >
                                {showPassword
                                    ? "◉"
                                    : "◌"}
                            </button>

                        </div>

                        {/* Error */}
                        {error && (
                            <AuthError
                                key={error.message + error.retryAfter}
                                error={error}
                            />
                        )}

                        {/* Options */}
                        <div className="login-options">

                            <label className="remember-option">

                                <input
                                    type="checkbox"
                                    checked={rememberMe}
                                    onChange={(e) =>
                                        setRememberMe(
                                            e.target.checked
                                        )
                                    }
                                />

                                <span className="custom-checkbox">
                                    {rememberMe && "✓"}
                                </span>

                                <span>
                                    {t("Remember me")}
                                </span>

                            </label>

                            {canReset && (
                                <button
                                    type="button"
                                    className="forgot-button"
                                    onClick={() => setForgot(true)}
                                >
                                    {t("Forgot password?")}
                                </button>
                            )}

                        </div>

                        {/* Login Button */}
                        <button
                            type="submit"
                            className="login-button"
                            disabled={loading}
                        >

                            {loading ? (
                                <>
                                    <span className="spinner"></span>
                                    {t("ENTERING MALL...")}
                                </>
                            ) : (
                                <>
                                    {t("LOGIN")}
                                    <span className="button-arrow">
                                        →
                                    </span>
                                </>
                            )}

                        </button>

                    </form>

                    {/* Register */}
                    <div className="register-section">

                        <span>
                            {t("Don't have an account?")}
                        </span>

                        <button
                            type="button"
                            onClick={
                                handleCreateAccount
                            }
                        >
                            {t("Create one")}
                        </button>

                    </div>

                </div>

            </main>

            {forgot && <ForgotPassword onClose={() => setForgot(false)} />}

            {/* Bottom status */}
            <div className="mall-status">

                <span className="status-dot"></span>

                <span>
                    {t("VIRTUAL MALL ONLINE")}
                </span>

            </div>

        </div>
    );
}

export default Login;