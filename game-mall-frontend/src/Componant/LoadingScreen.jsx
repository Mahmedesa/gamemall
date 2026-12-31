import { t } from "../i18n";
/** The app logo while a page or the mall loads. index.html shows the same picture before this code arrives. */
export default function LoadingScreen({ over = false }) {
    return (
        <div className="xc-splash" role="status" aria-label={t("XCity Mall")} style={over ? { position: "absolute", inset: 0, zIndex: 900 } : undefined}>
            <picture><source srcSet="/brand/xcity-mall-logo-2.webp" type="image/webp" /><img src="/brand/xcity-mall-logo-2.png" width="560" height="560" alt="" /></picture>
            <span className="xc-splash-bar" />
        </div>
    );
}
