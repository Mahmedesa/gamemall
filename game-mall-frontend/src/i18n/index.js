/*
 * Arabic / English for the whole website.
 *
 * t("text") takes the text as it is written in the page, in either language:
 * a text with Arabic letters is Arabic, anything else is English. It answers in
 * the chosen language, from ar.js / en.js, or the text itself when there is no
 * translation. {0}, {1}… are filled with the other arguments:
 *     t("الكمية: {0}", item.quantity)
 *
 * App.jsx re-renders on a change, so t() must run while rendering (or inside a
 * getter), never once when a file is loaded.
 */
import { useSyncExternalStore } from "react";
import ar from "./ar";
import en from "./en";

const KEY = "xcity_lang";
const ARABIC = /[\u0600-\u06ff]/;
const listeners = new Set();

// Arabic until the visitor picks English, the same as the app
let lang = localStorage.getItem(KEY) === "en" ? "en" : "ar";

function apply() {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir();
    // the server answers its messages in this language (Core/Lang.php)
    document.cookie = `${KEY}=${lang}; path=/; max-age=31536000; samesite=lax`;
}

function change(next) {
    if (next === lang) return;
    lang = next;
    apply();
    listeners.forEach((f) => f());
}

export function setLang(next) {
    localStorage.setItem(KEY, next);
    change(next);
}

export const getLang = () => lang;
export const isArabic = () => lang === "ar";
export const dir = () => (lang === "ar" ? "rtl" : "ltr");
/** For toLocaleString: Arabic month names, but the same digits as the prices. */
export const locale = () => (lang === "ar" ? "ar-EG-u-nu-latn" : "en-US");
/** One of two values the server sends in both languages. */
export const pick = (arabic, english) => (lang === "ar" ? arabic || english : english || arabic) || "";

const subscribe = (f) => {
    listeners.add(f);
    return () => listeners.delete(f);
};
export const useLang = () => useSyncExternalStore(subscribe, getLang);

export function t(text, ...values) {
    if (typeof text !== "string") return text;
    const own = ARABIC.test(text) ? "ar" : "en";
    const out = own === lang ? text : ((lang === "ar" ? ar : en)[text] ?? text);
    if (!values.length) return out;
    const filled = out.replace(/\{(\d+)\}/g, (all, i) => (i in values ? values[i] ?? "" : all));
    // "#12" after Arabic letters would be drawn as "12#"
    return lang === "ar" ? filled.replace(/#(?=\d)/g, "\u200e#") : filled;
}

// another tab of the site changed the language
window.addEventListener("storage", (e) => {
    if (e.key === KEY) change(e.newValue === "en" ? "en" : "ar");
});

apply();
