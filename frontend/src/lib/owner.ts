/* © 2026 Lonrú Consulting Ltd. | Active Architecture™ Powered by Lonrú Studios™ */

// The account that can open the owner usage page. This only decides what the
// site shows. The real protection is in firestore.rules, which lets nobody
// else read the usage collection.
export const OWNER_EMAIL = (process.env.NEXT_PUBLIC_OWNER_EMAIL || "caoimhe@lonruconsulting.com").toLowerCase();

export function isOwner(email: string | null | undefined): boolean {
    return Boolean(email) && email!.toLowerCase() === OWNER_EMAIL;
}
