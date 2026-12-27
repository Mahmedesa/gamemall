import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AuthProvider } from "./context/AuthContext";
import { useLang } from "./i18n";
import "./responsive.css";

// Draws the whole site again when the language changes; see src/i18n/index.js.
function Root() {
    useLang();
    return (
        <React.StrictMode>
            <AuthProvider>
                <App />
            </AuthProvider>
        </React.StrictMode>
    );
}

ReactDOM.createRoot(document.getElementById("root")).render(<Root />);
