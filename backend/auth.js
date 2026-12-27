/* © 2026 Lonrú Consulting Ltd. | Active Architecture™ Powered by Lonrú Studios™ */
// Checks that a request comes from a signed-in HandyMate user by verifying
// their Firebase ID token against Google's public signing keys. No service
// account or secret is needed for this.
import { createRemoteJWKSet, jwtVerify } from "jose";

const GOOGLE_SECURETOKEN_JWKS =
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

// Sub-protocol name the browser sends alongside the token when opening the
// live call socket (browsers cannot set an Authorization header on WebSockets).
export const WS_AUTH_PROTOCOL = "handymate-auth";

/**
 * Build a verifier for one Firebase project.
 * `keySet` is injectable so tests can use a local key instead of Google's.
 */
export function createVerifier({ projectId, keySet }) {
    if (!projectId) throw new Error("createVerifier: projectId is required");
    const keys = keySet || createRemoteJWKSet(new URL(GOOGLE_SECURETOKEN_JWKS));

    return async function verifyIdToken(token) {
        if (!token || typeof token !== "string") throw new Error("Missing token");
        const { payload } = await jwtVerify(token, keys, {
            issuer: `https://securetoken.google.com/${projectId}`,
            audience: projectId,
            algorithms: ["RS256"],
        });
        if (!payload.sub || typeof payload.sub !== "string") throw new Error("Token has no user");
        return { uid: payload.sub, email: payload.email, emailVerified: payload.email_verified === true };
    };
}

/** Express middleware: requires `Authorization: Bearer <Firebase ID token>`. */
export function requireUser(verifyIdToken) {
    return async (req, res, next) => {
        const header = req.headers.authorization || "";
        const match = /^Bearer\s+(.+)$/i.exec(header);
        if (!match) return res.status(401).json({ error: "Sign-in required" });
        try {
            req.user = await verifyIdToken(match[1]);
            req.idToken = match[1];
            next();
        } catch (e) {
            console.warn("Rejected request with invalid sign-in token:", e.code || e.message);
            res.status(401).json({ error: "Sign-in required" });
        }
    };
}

/** Pull the ID token out of a WebSocket upgrade request's sub-protocol header. */
export function tokenFromProtocols(headerValue) {
    if (!headerValue) return null;
    const parts = String(headerValue).split(",").map((p) => p.trim()).filter(Boolean);
    if (!parts.includes(WS_AUTH_PROTOCOL)) return null;
    return parts.find((p) => p !== WS_AUTH_PROTOCOL) || null;
}
