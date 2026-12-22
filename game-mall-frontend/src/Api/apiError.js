/*
 * One reading of the backend's errors for the whole site.
 * New endpoints answer {code, message (Arabic), message_en, errors:{field:{…}}};
 * older ones only have "message".
 */
export function readApiError(error, lang = "en") {
    const response = error?.response;
    const body = response?.data || {};
    const pick = (e) => (lang === "ar" ? e?.message : e?.message_en || e?.message) || "";

    const fields = {};
    for (const [name, e] of Object.entries(body.errors || {})) fields[name] = pick(e);

    const fallback = !response
        ? lang === "ar"
            ? "تعذر الاتصال بالسيرفر. حاول مرة أخرى."
            : "Could not reach the server. Please try again."
        : lang === "ar"
            ? "حدث خطأ. حاول مرة أخرى."
            : "Something went wrong. Please try again.";

    return {
        status: response?.status || 0,
        code: body.code || "",
        message: pick(body) || fallback,
        fields,
        retryAfter: Number(response?.headers?.["retry-after"]) || 0,
    };
}

/** "3 minutes": rounded up, so nobody tries too early. */
export function waitText(seconds) {
    const minutes = seconds >= 60;
    const n = minutes ? Math.ceil(seconds / 60) : Math.max(1, Math.ceil(seconds));
    return `${n} ${minutes ? "minute" : "second"}${n === 1 ? "" : "s"}`;
}
