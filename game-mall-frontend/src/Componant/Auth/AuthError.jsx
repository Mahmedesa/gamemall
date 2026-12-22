import { useEffect, useState } from "react";
import { waitText } from "../../Api/apiError";

/** The red box of the login and sign-up cards, with a live wait time. */
export default function AuthError({ error }) {
    const [left, setLeft] = useState(error.retryAfter);

    useEffect(() => {
        if (!error.retryAfter) return undefined;
        const end = Date.now() + error.retryAfter * 1000;
        const timer = setInterval(
            () => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000))),
            1000
        );
        return () => clearInterval(timer);
    }, [error]);

    return (
        <div className="login-error" role="alert">
            <span>!</span>
            <p>
                {error.message}
                {error.retryAfter > 0 && (
                    <>
                        <br />
                        {left > 0
                            ? `Try again in ${waitText(left)}.`
                            : "You can try again now."}
                    </>
                )}
            </p>
        </div>
    );
}
