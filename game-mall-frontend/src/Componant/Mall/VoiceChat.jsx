
import { useState, useRef, useEffect, useCallback } from "react";
import api from "../../Api/axios";

export default function VoiceChat({ positionRef }) {
    const [enabled, setEnabled] = useState(false);
    const [isStarting, setIsStarting] = useState(false);
const startingRef = useRef(false);
    const [status, setStatus] = useState("الميكروفون مغلق");
    const [error, setError] = useState("");

    const presenceIdRef = useRef(null);
    const streamRef = useRef(null);
    const heartbeatRef = useRef(null);
    const heartbeatBusyRef = useRef(false);
    const mountedRef = useRef(true);

    // قراءة آخر موقع للاعب
    const getCurrentPosition = useCallback(() => {
        const pos = positionRef?.current || {};

        return {
            scope: pos.scope === "store" ? "store" : "mall",
            store_id:
                pos.scope === "store" && pos.storeId
                    ? Number(pos.storeId)
                    : null,
            floor: pos.floor === "second" ? "second" : "ground",
            pos_x: Number(pos.x) || 0,
            pos_y: Number(pos.y) || 0,
            pos_z: Number(pos.z) || 0,
        };
    }, [positionRef]);

    // تحديث موقع اللاعب على السيرفر
    const updateServerPosition = useCallback(async () => {
        if (!presenceIdRef.current || heartbeatBusyRef.current) {
            return;
        }

        heartbeatBusyRef.current = true;

        try {
            await api.post("/api/voice/position", {
                presence_id: presenceIdRef.current,
                ...getCurrentPosition(),
            });
        } catch (err) {
            console.error(
                "Voice position update failed:",
                err.response?.data || err.message
            );

            if (mountedRef.current) {
                setStatus("مشكلة في تحديث الموقع");
            }
        } finally {
            heartbeatBusyRef.current = false;
        }
    }, [getCurrentPosition]);

    // تشغيل الميكروفون وإنشاء Presence
    const startVoice = async () => {
        if (startingRef.current) return;

startingRef.current = true;
setIsStarting(true);
        try {
            setError("");
            setStatus("جاري طلب إذن الميكروفون...");

            if (!navigator.mediaDevices?.getUserMedia) {
                throw new Error(
                    "المتصفح لا يدعم الوصول إلى الميكروفون."
                );
            }

            const stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true,
                },
            });

            // the page was left while the permission question was open: do not keep the microphone on
            if (!mountedRef.current) {
                stream.getTracks().forEach((track) => track.stop());
                return;
            }

            streamRef.current = stream;

            setStatus("جاري الاتصال بالسيرفر...");

            const response = await api.post("/api/voice/start", {
                client_key: crypto.randomUUID(),
                ...getCurrentPosition(),
            });

            const presenceId = response.data?.data?.presence_id;

            if (!presenceId) {
                throw new Error(
                    "السيرفر لم يرجع رقم Presence صالح."
                );
            }

            presenceIdRef.current = presenceId;

            setEnabled(true);
            setStatus(`الميكروفون يعمل - Presence: ${presenceId}`);

        } catch (err) {
            console.error(
                "Voice start error:",
                err.response?.data || err
            );

            streamRef.current?.getTracks().forEach(track => {
                track.stop();
            });

            streamRef.current = null;
            presenceIdRef.current = null;

            setEnabled(false);
            setStatus("الميكروفون مغلق");

            setError(
                err.response?.data?.message ||
                err.message ||
                "تعذر تشغيل الميكروفون."
            );
        }
        finally {
    startingRef.current = false;
    if (mountedRef.current) {
        setIsStarting(false);
    }
}
    };

    // إيقاف الميكروفون وحذف Presence
    const stopVoice = async () => {
        clearInterval(heartbeatRef.current);
        heartbeatRef.current = null;

        const oldPresenceId = presenceIdRef.current;

        presenceIdRef.current = null;

        streamRef.current?.getTracks().forEach(track => {
            track.stop();
        });

        streamRef.current = null;

        setEnabled(false);
        setStatus("الميكروفون مغلق");

        if (oldPresenceId) {
            try {
                await api.post("/api/voice/stop", {
                    presence_id: oldPresenceId,
                });
            } catch (err) {
                console.error(
                    "Voice stop error:",
                    err.response?.data || err.message
                );
            }
        }
    };

    // Heartbeat كل ثانية طالما الميكروفون يعمل
    useEffect(() => {
        if (!enabled || !presenceIdRef.current) {
            return;
        }

        updateServerPosition();

        heartbeatRef.current = setInterval(() => {
            updateServerPosition();
        }, 1000);

        return () => {
            clearInterval(heartbeatRef.current);
            heartbeatRef.current = null;
        };
    }, [enabled, updateServerPosition]);

    // تنظيف عند مغادرة الصفحة
    useEffect(() => {
        mountedRef.current = true;

        const handlePageHide = () => {
            streamRef.current?.getTracks().forEach(track => {
                track.stop();
            });
        };

        window.addEventListener("pagehide", handlePageHide);

        return () => {
            mountedRef.current = false;

            window.removeEventListener("pagehide", handlePageHide);
            clearInterval(heartbeatRef.current);

            streamRef.current?.getTracks().forEach(track => {
                track.stop();
            });

            streamRef.current = null;
        };
    }, []);

   return (
    <div
        style={{
            display: "flex",
            flexDirection: "column",
            gap: "6px",
            width: "100%",
        }}
    >
        <button
            type="button"
            onClick={enabled ? stopVoice : startVoice}
            disabled={isStarting}
            style={{
                ...{
                    width: "100%",
                    border: "1px solid",
                    borderColor: enabled
                        ? "rgba(239,68,68,0.5)"
                        : "rgba(16,185,129,0.5)",
                    borderRadius: "10px",
                    padding: "12px",
                    background: enabled
                        ? "rgba(239,68,68,0.15)"
                        : "rgba(16,185,129,0.15)",
                    color: "white",
                    fontSize: "14px",
                    fontWeight: "bold",
                    cursor: isStarting ? "not-allowed" : "pointer",
                },
            }}
        >
            {isStarting
                ? "⏳ جاري الاتصال..."
                : enabled
                    ? "🎤 إغلاق الميكروفون"
                    : "🎙️ تشغيل الميكروفون"}
        </button>

        {/* <div style={{ color: "#cbd5e1", fontSize: "11px" }}>
            {status}
        </div> */}

        {error && (
            <div style={{ color: "#fca5a5", fontSize: "11px" }}>
                {error}
            </div>
        )}
    </div>
);
}
