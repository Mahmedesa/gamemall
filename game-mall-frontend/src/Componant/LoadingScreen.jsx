import { t } from "../i18n";
/** The app logo while a page or the mall loads. index.html shows the same picture before this code arrives. */
export default function LoadingScreen({ over = false }) {
    return (
        <div className="xc-splash" role="status" aria-label={t("XCity Mall")} style={over ? { position: "absolute", inset: 0, zIndex: 900 } : undefined}>
            <img src="/app-logo.svg" alt="" />
            <span className="xc-splash-bar" />
        </div>
    );
}
