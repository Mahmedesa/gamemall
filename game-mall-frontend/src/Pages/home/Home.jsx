import { Link } from "react-router-dom";
import "./Home.css";
import LangSwitch from "../../i18n/LangSwitch";
import { t } from "../../i18n";

// TODO(owner): put the public contact here (email, phone or page).
// While it is empty, no contact line is shown.
const CONTACT = "";

export default function Home() {
    return (
        <div className="site-page">
            <LangSwitch floating />
            <main className="site-card">
                <h1>{t("XCity Mall")}</h1>
                <p className="site-lead">
                    {t("A virtual shopping mall you can walk through in 3D.")}
                </p>
                <ul>
                    <li>{t("Create your own avatar and explore the mall.")}</li>
                    <li>{t("Visit stores and shop their products.")}</li>
                    <li>{t("Vendors can apply to rent and run a store.")}</li>
                </ul>
                <nav className="site-actions" aria-label={t("Account")}>
                    <Link className="primary" to="/login">{t("Log in")}</Link>
                    <Link to="/register">{t("Create an account")}</Link>
                </nav>
                {CONTACT && <p className="site-contact">{t("Contact: {0}", CONTACT)}</p>}
            </main>
        </div>
    );
}
