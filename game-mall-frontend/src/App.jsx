import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";

import Home from "./Pages/home/Home";
import NotFound from "./Pages/home/NotFound";
import Login from "./Pages/auth/Login";
import Register from "./Pages/auth/Register";
import ResetPassword from "./Pages/auth/ResetPassword";
import LoadingScreen from "./Componant/LoadingScreen";
import ApprovedVendor from "./Componant/Vendor/ApprovedVendor";

// The mall and vendor pages (and the 3D code they use) load only when opened,
// so the login page stays small and opens fast.
const Mall = lazy(() => import("./Pages/Mall"));
const PaymentReturn = lazy(() => import("./Pages/PaymentReturn"));
const VendorDashboard = lazy(() => import("./Pages/vendor/VendorDashboard"));
const VendorStoreEditor = lazy(() => import("./Componant/Mall/VendorStoreEditor"));
const VendorProductsPage = lazy(() => import("./Pages/vendor/VendorProductsPage"));
const VendorOrdersPage = lazy(() => import("./Pages/vendor/VendorOrdersPage"));
const AdvertisementPackages = lazy(() => import("./Pages/vendor/AdvertisementPackages"));
const AddAdvertisement = lazy(() => import("./Pages/vendor/AddAdvertisement"));
const AvatarPage = lazy(() => import("./Pages/AvatarPage"));
const VendorApprovals = lazy(() => import("./Pages/admin/VendorApprovals"));
const PaymentsToCheck = lazy(() => import("./Pages/admin/PaymentsToCheck"));


function App() {
    return (
        <BrowserRouter>
            <Suspense fallback={<LoadingScreen />}>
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

                <Route
                    path="/register"
                    element={<Register />}
                />

                <Route
                    path="/reset-password"
                    element={<ResetPassword />}
                />

                {/* Mall admin */}
                <Route
                    path="/admin/vendors"
                    element={<VendorApprovals />}
                />
                <Route
                    path="/admin/payments"
                    element={<PaymentsToCheck />}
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
                    element={<PaymentReturn><VendorDashboard /></PaymentReturn>}
                />

                <Route
                    path="/vendor/store/:storeId"
                    element={<ApprovedVendor><VendorStoreEditor /></ApprovedVendor>}
                />
                <Route
    path="/vendor/store/:storeId/products"
    element={<ApprovedVendor><VendorProductsPage /></ApprovedVendor>}
/>

<Route
    path="/vendor/store/:storeId/orders"
    element={<ApprovedVendor><VendorOrdersPage /></ApprovedVendor>}
/>
<Route
    path="/vendor/store/:storeId/advertisement"
    element={<ApprovedVendor><AdvertisementPackages /></ApprovedVendor>}
/>

<Route
    path="/vendor/store/:storeId/advertisement/add"
    element={<ApprovedVendor><AddAdvertisement /></ApprovedVendor>}
/>

{/* Keep the address list in server/deploy/nginx/xcitymall.conf the same as these routes. */}
<Route path="*" element={<NotFound />} />

            </Routes>
            </Suspense>
        </BrowserRouter>
    );
}

export default App;
