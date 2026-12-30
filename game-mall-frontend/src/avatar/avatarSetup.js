/*
 * The avatar step of customer sign-up: /avatar?setup=1.
 * The gender goes through sessionStorage, not the address, because it is personal.
 */
const GENDER_KEY = "xcity_signup_gender";

export const AVATAR_SETUP_URL = "/avatar?setup=1";

export function rememberSignUpGender(gender) {
    try {
        sessionStorage.setItem(GENDER_KEY, String(gender || 0));
    } catch {
        // storage blocked: the customer picks the body on the screen
    }
}

/** "male" / "female", or undefined when no gender was given. */
export function signUpBodyType() {
    try {
        return { 1: "male", 2: "female" }[sessionStorage.getItem(GENDER_KEY)];
    } catch {
        return undefined;
    }
}

export const isAvatarSetup = () => new URLSearchParams(window.location.search).get("setup") === "1";
