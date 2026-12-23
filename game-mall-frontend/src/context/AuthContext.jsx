import { createContext, useCallback, useContext, useState } from "react";
import { getMe, login as loginApi, logout as logoutApi } from "../Api/authApi";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(() => {
        const savedUser = localStorage.getItem("gamemall_user");

        return savedUser
            ? JSON.parse(savedUser)
            : null;
    });

    const [token, setToken] = useState(() => {
        return localStorage.getItem("gamemall_token");
    });

    const login = async (credentials) => {
        const response = await loginApi(credentials);

        if (!response.data.success) {
            throw new Error(
                response.data.message || "Login failed"
            );
        }

        const authData = response.data.data;

        // a new visit: the mall says its welcome again (Componant/Mall/useMallSound.js)
        sessionStorage.removeItem("xcity_mall_greeted");

        localStorage.setItem(
            "gamemall_token",
            authData.token
        );

        localStorage.setItem(
            "gamemall_user",
            JSON.stringify(authData)
        );

        setToken(authData.token);
        setUser(authData);

        return authData;
    };

    /*
     * Vendor approval can change while the vendor is signed in. The stored user
     * is replaced only when it really changed, because pages reload on a new one.
     */
    const refreshUser = useCallback(async () => {
        const fresh = (await getMe()).data?.data;
        if (!fresh) return;

        setUser((current) => {
            const reason = fresh.status_reason ?? null;
            if (
                !current ||
                current.auth_id !== fresh.auth_id ||
                (current.status === fresh.status &&
                    (current.status_reason ?? null) === reason)
            ) {
                return current;
            }

            const next = { ...current, status: fresh.status, status_reason: reason };
            localStorage.setItem("gamemall_user", JSON.stringify(next));
            return next;
        });
    }, []);

    const logout = async () => {
        try {
            await logoutApi();
        } catch (error) {
            console.error("Logout API error:", error);
        } finally {
            localStorage.removeItem("gamemall_token");
            localStorage.removeItem("gamemall_user");

            setToken(null);
            setUser(null);
        }
    };

    return (
        <AuthContext.Provider
            value={{
                user,
                token,
                login,
                logout,
                refreshUser,
                isAuthenticated: !!token,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);

    if (!context) {
        throw new Error(
            "useAuth must be used inside AuthProvider"
        );
    }

    return context;
}