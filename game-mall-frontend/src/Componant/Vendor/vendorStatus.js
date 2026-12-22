/**
 * "active", "pending" or "rejected". Only for showing the right screen: the
 * server refuses changes by its own check. Accounts without a status (signed in
 * before approval existed) and other account types count as active.
 */
export function vendorStatus(user) {
    if (user?.account_type !== "vendor") return "active";
    return ["pending", "rejected"].includes(user.status) ? user.status : "active";
}
