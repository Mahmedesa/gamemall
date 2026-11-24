import { BrowserRouter, Routes, Route } from "react-router-dom";

import Home from "./Pages/home/Home";
import Login from "./Pages/auth/Login";
import Mall from "./Pages/Mall";

import VendorDashboard from "./Pages/vendor/VendorDashboard";
import VendorStoreEditor from "./Componant/Mall/VendorStoreEditor";
import VendorProductsPage from "./Pages/vendor/VendorProductsPage";
import VendorOrdersPage from "./Pages/vendor/VendorOrdersPage";

function App() {
    return (
        <BrowserRouter>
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

            </Routes>
        </BrowserRouter>
    );
}

export default App;
