/*
 * The server's rules (RegistrationValidator.php), so most mistakes show before
 * sending. The server still checks everything. Keys are the API's field names,
 * so its answers land beside the same fields.
 */
const USERNAME = /^[A-Za-z0-9][A-Za-z0-9._@-]{2,59}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9]{8,15}$/;

/** Arabic keyboards type ٠١٢٣٤٥٦٧٨٩. */
const latinDigits = (s) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

const NUMBERS = ["establishment_year", "Number_employees", "capital"];

export function checkSignUp(form, vendor) {
    const errors = {};
    const text = (name) => String(form[name] || "").trim();

    if (!text("username")) errors.username = "Username is required";
    else if (!USERNAME.test(text("username")))
        errors.username = "Use 3 to 60 English letters, numbers or . _ - @, starting with a letter or number";

    if (!form.password) errors.password = "Password is required";
    else if (form.password.length < 8) errors.password = "Password must be at least 8 characters";
    else if (new TextEncoder().encode(form.password).length > 72) errors.password = "Password is too long";

    if (!form.confirm) errors.confirm = "Type the password again";
    else if (form.confirm !== form.password) errors.confirm = "The two passwords do not match";

    if (!text("email")) errors.email = "Email is required";
    else if (!EMAIL.test(text("email"))) errors.email = "Email is not valid";

    const phone = latinDigits(text("phone")).replace(/[\s().-]+/g, "");
    if (!phone) {
        if (vendor) errors.phone = "Phone number is required";
    } else if (!PHONE.test(phone)) {
        errors.phone = "Phone number is not valid (8 to 15 digits, may start with +)";
    }

    if (vendor) {
        if (!text("Vendors_com_name")) errors.Vendors_com_name = "Company name is required";
        if (!text("com_owner_name")) errors.com_owner_name = "Owner name is required";
        for (const name of NUMBERS) {
            if (text(name) && !/^[0-9]+$/.test(latinDigits(text(name)))) errors[name] = "Enter a whole number";
        }
    }

    return errors;
}

/** What is sent: only filled fields of this account type, never the confirmation. */
export function signUpBody(form, vendor) {
    const names = vendor
        ? ["username", "email", "phone", "Vendors_com_name", "com_owner_name", "Trade_name", "About_company", ...NUMBERS]
        : ["username", "email", "phone", "first_name", "last_name", "birth_date"];

    const body = { password: form.password };
    for (const name of names) {
        const value = String(form[name] || "").trim();
        if (value) body[name] = NUMBERS.includes(name) ? latinDigits(value) : value;
    }
    if (!vendor) body.Gender = Number(form.Gender) || 0;

    return body;
}
