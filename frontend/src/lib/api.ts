/* © 2026 Lonrú Consulting Ltd. | Active Architecture™ Powered by Lonrú Studios™ */
import { auth } from "@/lib/firebase/config";

// Sub-protocol marker sent with the sign-in token when opening the live call
// socket. Must match WS_AUTH_PROTOCOL in backend/auth.js.
export const WS_AUTH_PROTOCOL = "handymate-auth";

/** The signed-in user's current Firebase ID token, or null when signed out. */
export async function getIdToken(): Promise<string | null> {
    const user = auth.currentUser;
    if (!user) return null;
    try {
        return await user.getIdToken();
    } catch (e) {
        console.error("Could not get sign-in token", e);
        return null;
    }
}

/** Headers for a JSON request to the HandyMate backend, with the sign-in token. */
export async function apiHeaders(): Promise<Record<string, string>> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = await getIdToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
}
