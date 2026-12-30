import { useEffect } from "react";
import { Link } from "react-router-dom";
import "./Home.css";
import LangSwitch from "../../i18n/LangSwitch";
import { t } from "../../i18n";

// Shown for a wrong address reached inside the app. The server answers wrong
// addresses itself with public/404.html and status 404.
export default function NotFound() {
    useEffect(() => {
        const title = document.title;
        document.title = t("Page not found | XCity Mall");
        return () => { document.title = title; };
    }, []);

    return (
        <div className="site-page">
            <LangSwitch floating />
            <main className="site-card">
                <h1>{t("Page not found")}</h1>
                <p className="site-lead">{t("This address does not exist on XCity Mall.")}</p>
                <nav className="site-actions" aria-label={t("Where to go")}>
                    <Link className="primary" to="/">{t("Go to the home page")}</Link>
                </nav>
            </main>
        </div>
    );
}
