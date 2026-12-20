import { Component, Suspense } from "react";

/*
 * Wraps a 3D part that loads an image (store logo, ad, product photo).
 * If the image is missing or broken, only that part is left out:
 * a texture loader error would otherwise unmount the whole mall (white screen).
 */
class TextureErrorBoundary extends Component {
    constructor(props) {
        super(props);
        this.state = { failed: false };
    }

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error) {
        console.warn("3D image skipped:", error?.message || error);
    }

    componentDidUpdate(prev) {
        if (prev.resetKey !== this.props.resetKey && this.state.failed) {
            this.setState({ failed: false });
        }
    }

    render() {
        return this.state.failed ? this.props.fallback ?? null : this.props.children;
    }
}

export default function SafeTexture({ resetKey, fallback = null, children }) {
    return (
        <TextureErrorBoundary resetKey={resetKey} fallback={fallback}>
            <Suspense fallback={fallback}>{children}</Suspense>
        </TextureErrorBoundary>
    );
}
