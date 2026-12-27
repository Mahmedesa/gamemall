/**
 * "active" or "rejected". Only for showing the right screen: the server refuses
 * changes by its own check. Vendors are active from sign-up; "rejected" is left
 * from the time when an admin approved each account. A blocked vendor cannot sign in.
 */
export function vendorStatus(user) {
    if (user?.account_type !== "vendor") return "active";
    return user.status === "rejected" ? "rejected" : "active";
}
