import { Navigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { vendorStatus } from "./vendorStatus";

/** Store pages change things, so a vendor who is not approved goes to the dashboard, which says why. */
export default function ApprovedVendor({ children }) {
    const { user } = useAuth();
    return vendorStatus(user) === "active" ? children : <Navigate to="/vendor" replace />;
}
