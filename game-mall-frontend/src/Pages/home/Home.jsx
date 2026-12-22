import { Link } from "react-router-dom";
import "./Home.css";

// TODO(owner): put the public contact here (email, phone or page).
// While it is empty, no contact line is shown.
const CONTACT = "";

export default function Home() {
    return (
        <div className="site-page">
            <main className="site-card">
                <h1>XCity Mall</h1>
                <p className="site-lead">
                    A virtual shopping mall you can walk through in 3D.
                </p>
                <ul>
                    <li>Create your own avatar and explore the mall.</li>
                    <li>Visit stores and shop their products.</li>
                    <li>Vendors can apply to rent and run a store.</li>
                </ul>
                <nav className="site-actions" aria-label="Account">
                    <Link className="primary" to="/login">Log in</Link>
                    <Link to="/register">Create an account</Link>
                </nav>
                {CONTACT && <p className="site-contact">Contact: {CONTACT}</p>}
            </main>
        </div>
    );
}
