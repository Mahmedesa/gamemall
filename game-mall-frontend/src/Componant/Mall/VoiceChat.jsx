import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import VoiceCall from "./voiceCall";
import { dir, t } from "../../i18n";

const NOBODY = { talkingTo: 0, needsTap: false, offline: false };

const END_MESSAGES = {
    get signin() { return t("سجّل الدخول من جديد علشان تشغّل المايك."); },
    get unavailable() { return t("المحادثة الصوتية مش متاحة دلوقتي."); },
    get microphone() { return t("المايك اتفصل. شغّله تاني."); },
};

function startError(error) {
    switch (error?.name) {
        case "NotAllowedError":
        case "SecurityError":
            return t("المايك مش مسموح بيه. اسمح بالمايك من إعدادات المتصفح وحاول تاني.");
        case "NotFoundError":
        case "OverconstrainedError":
            return t("مفيش مايك على الجهاز ده.");
        case "NotReadableError":
        case "AbortError":
            return t("المايك مشغول في برنامج تاني.");
        default:
    }
    const status = error?.response?.status;
    if (status === 401) return END_MESSAGES.signin;
    if (status === 403) return t("المحادثة الصوتية للعملاء بس.");
    if (status === 503) return END_MESSAGES.unavailable;
    return t("تعذر تشغيل المايك. حاول تاني.");
}

/**
 * The microphone button in the player panel, and a sign on the screen while the microphone
 * is on and the panel is closed. Customers hear each other only when both have it on.
 */
export default function VoiceChat({ positionRef, user, panelOpen, buttonStyle }) {
    const [mode, setMode] = useState("off"); // off | starting | on
    const [state, setState] = useState(NOBODY);
    const [error, setError] = useState("");
    const callRef = useRef(null);
    const attemptRef = useRef(0);

    const getPlace = () => {
        const pos = positionRef.current || {};
        const inStore = pos.scope === "store" && pos.storeId;
        return {
            scope: inStore ? "store" : "mall",
            store_id: inStore ? Number(pos.storeId) : null,
            floor: pos.floor === "second" ? "second" : "ground",
            pos_x: Number(pos.x) || 0,
            pos_y: Number(pos.y) || 0,
            pos_z: Number(pos.z) || 0,
        };
    };

    const off = (message = "") => {
        attemptRef.current += 1; // a start that is still waiting gives up
        callRef.current?.stop();
        callRef.current = null;
        setMode("off");
        setState(NOBODY);
        setError(message);
    };

    const on = async () => {
        if (!user) return setError(t("سجّل الدخول الأول علشان تتكلم مع الناس."));
        if ((user.account_type || "customer") !== "customer") return setError(t("المحادثة الصوتية للعملاء بس."));
        if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
            return setError(t("المتصفح ده مش بيدعم المحادثة الصوتية."));
        }

        const attempt = ++attemptRef.current;
        setMode("starting");
        setError("");
        let stream = null;
        let call = null;
        try {
            stream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            });
            // the page was left, or the button pressed again, while the permission question was open
            if (attempt !== attemptRef.current) return stream.getTracks().forEach((track) => track.stop());

            call = new VoiceCall({
                stream,
                getPlace,
                onChange: setState,
                onEnd: (reason) => {
                    if (callRef.current === call) off(END_MESSAGES[reason]);
                },
            });
            callRef.current = call;
            await call.start();
            if (attempt === attemptRef.current) setMode("on");
        } catch (err) {
            console.error("Voice start:", err?.response?.data || err);
            if (call) call.stop();
            else stream?.getTracks().forEach((track) => track.stop());
            if (attempt === attemptRef.current) off(startError(err));
        }
    };

    // leaving or closing the page switches the microphone off
    useEffect(() => {
        const onPageHide = () => off();
        window.addEventListener("pagehide", onPageHide);
        return () => {
            window.removeEventListener("pagehide", onPageHide);
            attemptRef.current += 1;
            callRef.current?.stop();
            callRef.current = null;
        };
    }, []);

    const isOn = mode === "on";
    const status = state.needsTap
        ? t("اضغط على الشاشة علشان تسمع.")
        : state.offline
            ? t("الاتصال ضعيف، بنحاول تاني...")
            : state.talkingTo
                ? t("بتتكلم مع {0}", state.talkingTo)
                : t("قرّب من حد مايكه شغال علشان تتكلموا.");

    return (
        <>
            {/* outside the panel, which is hidden while a product is open */}
            {isOn && !panelOpen && createPortal(
                <button
                    type="button"
                    onClick={() => off()}
                    aria-label={t("إغلاق المايك")}
                    data-voice-sign
                    style={{
                        position: "fixed",
                        top: "12px",
                        left: "50%",
                        transform: "translateX(-50%)",
                        zIndex: 265,
                        whiteSpace: "nowrap",
                        padding: "8px 14px",
                        borderRadius: "999px",
                        background: "rgba(185,28,28,0.95)",
                        border: "1px solid rgba(252,165,165,0.8)",
                        color: "#fff",
                        cursor: "pointer",
                        fontSize: "13px",
                        fontWeight: "bold",
                        direction: dir(),
                    }}
                >
                    🎤 {state.needsTap ? status : state.talkingTo ? status : t("المايك شغال")} ✕
                </button>,
                document.body
            )}

            <div style={{ display: panelOpen ? "flex" : "none", flexDirection: "column", gap: "6px" }}>
                <button
                    type="button"
                    data-voice-button={mode}
                    onClick={(event) => {
                        event.currentTarget.blur(); // or the next Space / Enter would switch it again
                        if (mode === "off") on();
                        else off();
                    }}
                    style={{
                        ...buttonStyle,
                        background: isOn ? "rgba(239,68,68,0.15)" : "rgba(16,185,129,0.15)",
                        border: isOn ? "1px solid rgba(239,68,68,0.5)" : "1px solid rgba(16,185,129,0.5)",
                    }}
                >
                    {mode === "starting" ? t("⏳ جاري تشغيل المايك...") : isOn ? t("🎤 إغلاق المايك") : t("🎙️ تشغيل المايك")}
                </button>

                {isOn && <div style={{ color: "#cbd5e1", fontSize: "12px" }}>{status}</div>}
                {error && <div role="alert" style={{ color: "#fca5a5", fontSize: "12px" }}>{error}</div>}
            </div>
        </>
    );
}
