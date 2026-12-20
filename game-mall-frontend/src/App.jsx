import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";

import Home from "./Pages/home/Home";
import Login from "./Pages/auth/Login";

// The mall and vendor pages (and the 3D code they use) load only when opened,
// so the login page stays small and opens fast.
const Mall = lazy(() => import("./Pages/Mall"));
const VendorDashboard = lazy(() => import("./Pages/vendor/VendorDashboard"));
const VendorStoreEditor = lazy(() => import("./Componant/Mall/VendorStoreEditor"));
const VendorProductsPage = lazy(() => import("./Pages/vendor/VendorProductsPage"));
const VendorOrdersPage = lazy(() => import("./Pages/vendor/VendorOrdersPage"));
const AdvertisementPackages = lazy(() => import("./Pages/vendor/AdvertisementPackages"));
const AddAdvertisement = lazy(() => import("./Pages/vendor/AddAdvertisement"));
const AvatarPage = lazy(() => import("./Pages/AvatarPage"));

const pageLoading = (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#0b0f1a", color: "#9ca3af", fontFamily: "sans-serif" }}>
        Loading...
    </div>
);

function App() {
    return (
        <BrowserRouter>
            <Suspense fallback={pageLoading}>
            <Routes>

                {/* Public */}
                <Route
                    path="/"
                    element={<Home />}
                />

                <Route
                    path="/login"
                    element={<Login />}
                />

                {/* Customer */}
                <Route
                    path="/mall"
                    element={<Mall />}
                />

                <Route
                    path="/avatar"
                    element={<AvatarPage />}
                />

                {/* Vendor */}
                <Route
                    path="/vendor"
                    element={<VendorDashboard />}
                />

                <Route
                    path="/vendor/store/:storeId"
                    element={<VendorStoreEditor />}
                />
                <Route
    path="/vendor/store/:storeId/products"
    element={<VendorProductsPage />}
/>

<Route
    path="/vendor/store/:storeId/orders"
    element={<VendorOrdersPage />}
/>
<Route
    path="/vendor/store/:storeId/advertisement"
    element={<AdvertisementPackages />}
/>

<Route
    path="/vendor/store/:storeId/advertisement/add"
    element={<AddAdvertisement />}
/>

            </Routes>
            </Suspense>
        </BrowserRouter>
    );
}

export default App;
