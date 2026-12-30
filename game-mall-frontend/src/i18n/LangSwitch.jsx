import { getLang, isArabic, setLang, useLang } from "./index";

const NAMES = { ar: "العربية", en: "English" };

/**
 * One tap to the other language; always named in that language.
 * both: the two languages side by side, the chosen one lit (sign-in and sign-up).
 */
export default function LangSwitch({ floating = false, both = false, style }) {
    useLang();
    if (both) {
        return (
            <div className="lang-both" role="group" aria-label="اللغة / Language" dir="ltr">
                <span aria-hidden="true">🌐</span>
                {["ar", "en"].map((lang) => (
                    <button key={lang} type="button" lang={lang} aria-pressed={getLang() === lang} onClick={() => setLang(lang)}>
                        {NAMES[lang]}
                    </button>
                ))}
            </div>
        );
    }
    const next = isArabic() ? "en" : "ar";
    return (
        <button
            type="button"
            lang={next}
            onClick={() => setLang(next)}
            className={`lang-switch${floating ? " floating" : ""}`}
            style={style}
        >
            🌐 {NAMES[next]}
        </button>
    );
}
