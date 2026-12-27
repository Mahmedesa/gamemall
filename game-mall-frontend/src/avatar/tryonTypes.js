import { t } from "../i18n";
/*
 * Try-on types and the name → type rule, the same words as the backend
 * (TryOnService::classify), tools/tryon3d/product3d.py and the app.
 */

export const TRYON_TYPES = [
    ["tee", "تيشيرت"],
    ["shirt", "قميص / جاكيت"],
    ["sweater", "هودي / سويتر"],
    ["pants", "بنطلون"],
    ["dress", "فستان"],
    ["skirt", "جيبة"],
    ["abaya", "عباية"],
    ["galabeya", "جلابية"],
    ["headphones", "سماعة"],
    ["cap", "كاب"],
    ["glasses", "نظارة"],
];

export const TRYON_TYPE_LABEL = Object.fromEntries(TRYON_TYPES);

const RULES = [
    ["galabeya", ["galabeya", "galabia", "jalabiya", "jellabiya", "thobe", "kandura", "جلابية", "جلابيه", "ثوب", "قفطان"]],
    ["abaya", ["abaya", "abaaya", "عباية", "عبايه", "عبائة"]],
    ["dress", ["dress", "gown", "فستان", "فساتين"]],
    ["skirt", ["skirt", "جيبة", "جيبه", "تنورة", "تنوره"]],
    ["pants", ["pants", "jeans", "trouser", "jogger", "chino", "بنطلون", "بنطال", "جينز", "سروال"]],
    ["tee", ["t-shirt", "tshirt", "t shirt", "tee", "polo", "تيشيرت", "تي شيرت", "تيشرت", "بولو"]],
    ["sweater", ["hoodie", "sweater", "sweatshirt", "pullover", "jumper", "هودي", "سويتر", "بلوفر"]],
    ["shirt", ["shirt", "blouse", "jacket", "cardigan", "قميص", "بلوزة", "بلوزه", "جاكيت", "جاكت"]],
    ["headphones", ["headphone", "headset", "earphone", "سماعة", "سماعه"]],
    ["cap", ["cap", "hat", "beanie", "كاب", "قبعة", "طاقية"]],
    ["glasses", ["glasses", "sunglasses", "نظارة", "نظاره"]],
];

export function classifyTryOn(name) {
    const n = ` ${String(name || "").toLowerCase()} `;
    for (const [type, words] of RULES) {
        if (words.some((w) => n.includes(w))) return type;
    }
    return null;
}

export const TRYON_STATUS = {
    none: { get text() { return t("بدون 3D"); }, color: "#a1a1aa" },
    queued: { get text() { return t("3D في الانتظار"); }, color: "#fbbf24" },
    running: { get text() { return t("جاري بناء الـ 3D"); }, color: "#60a5fa" },
    review: { get text() { return t("3D محتاج مراجعة"); }, color: "#c084fc" },
    ready: { get text() { return t("3D جاهز للتجربة"); }, color: "#34d399" },
    failed: { get text() { return t("فشل بناء الـ 3D"); }, color: "#f87171" },
    no_type: { get text() { return t("مش قطعة لبس"); }, color: "#a1a1aa" },
};
