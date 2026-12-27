import { isArabic, setLang, useLang } from "./index";

/** One tap to the other language; always named in that language. */
export default function LangSwitch({ floating = false, style }) {
    useLang();
    const next = isArabic() ? "en" : "ar";
    return (
        <button
            type="button"
            lang={next}
            onClick={() => setLang(next)}
            className={`lang-switch${floating ? " floating" : ""}`}
            style={style}
        >
            🌐 {next === "ar" ? "العربية" : "English"}
        </button>
    );
}
