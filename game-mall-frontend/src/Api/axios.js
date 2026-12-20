import axios from "axios";
import { API_ROOT } from "./serverBase";

const api = axios.create({
    baseURL: API_ROOT,

    headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
    },

    withCredentials: true,
});

api.interceptors.request.use(
    (config) => {
        const token = localStorage.getItem(
            "gamemall_token"
        );

        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }

        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

export default api;