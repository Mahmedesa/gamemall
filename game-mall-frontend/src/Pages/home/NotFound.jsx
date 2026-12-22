import { useEffect } from "react";
import { Link } from "react-router-dom";
import "./Home.css";

// Shown for a wrong address reached inside the app. The server answers wrong
// addresses itself with public/404.html and status 404.
export default function NotFound() {
    useEffect(() => {
        const title = document.title;
        document.title = "Page not found | XCity Mall";
        return () => { document.title = title; };
    }, []);

    return (
        <div className="site-page">
            <main className="site-card">
                <h1>Page not found</h1>
                <p className="site-lead">This address does not exist on XCity Mall.</p>
                <nav className="site-actions" aria-label="Where to go">
                    <Link className="primary" to="/">Go to the home page</Link>
                </nav>
            </main>
        </div>
    );
}
