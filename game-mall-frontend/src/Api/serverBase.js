/*
 * One place for the backend address.
 * Local dev (npm run dev): the XAMPP default below.
 * Production build: .env.production sets the live server (VITE_API_BASE_URL / VITE_SERVER_BASE_URL).
 */
export const API_ROOT =
    import.meta.env.VITE_API_BASE_URL || "http://localhost/gmaemalling/server/public";

export const SERVER_ROOT =
    import.meta.env.VITE_SERVER_BASE_URL || API_ROOT.replace(/\/public$/, "");
