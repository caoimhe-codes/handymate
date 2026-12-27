/* © 2026 Lonrú Consulting Ltd. | Active Architecture™ Powered by Lonrú Studios™ */
// Daily usage counters and limits, stored in Firestore as one document per
// user per day (collection "usage", id "<YYYY-MM-DD>_<uid>").
//
// The backend has no Firebase admin credentials. It reads and writes each
// counter with the signed-in user's own ID token, and the Firestore security
// rules (see /firestore.rules) only let a counter go up by one and never be
// deleted, so a user cannot reset their own limit.
//
// If Firestore cannot be reached the request is ALLOWED (fail open): a storage
// problem must never stop someone mid-repair. The Google Cloud budget alert is
// the backstop for cost.

export const KINDS = ["calls", "scans", "summaries"];

export function createUsageStore({
    projectId,
    databaseId,
    limits = {},
    unlimitedEmails = [],
    fetchImpl = fetch,
    now = () => new Date(),
}) {
    const base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents`;
    const unlimited = new Set(unlimitedEmails.map((e) => e.trim().toLowerCase()).filter(Boolean));

    const isUnlimited = (user) =>
        Boolean(user.email && user.emailVerified && unlimited.has(user.email.toLowerCase()));

    const readInt = (doc, field) => {
        const v = doc?.fields?.[field]?.integerValue;
        return v === undefined ? 0 : Number(v);
    };

    async function attempt(user, token, kind) {
        const day = now().toISOString().slice(0, 10); // UTC day
        const url = `${base}/usage/${day}_${user.uid}`;
        const auth = { Authorization: `Bearer ${token}` };

        const got = await fetchImpl(url, { headers: auth });
        if (got.status !== 200 && got.status !== 404) {
            throw new Error(`usage read failed (${got.status})`);
        }
        const existing = got.status === 200 ? await got.json() : null;
        const count = readInt(existing, kind);
        const limit = limits[kind];
        const capped = !isUnlimited(user) && Number.isFinite(limit);

        if (capped && count >= limit) {
            return { allowed: false, count, limit, recorded: false };
        }

        const fields = {
            uid: { stringValue: user.uid },
            email: { stringValue: user.email || "" },
            day: { stringValue: day },
            [kind]: { integerValue: String(count + 1) },
            lastActive: { timestampValue: now().toISOString() },
        };
        const params = new URLSearchParams();
        for (const f of Object.keys(fields)) params.append("updateMask.fieldPaths", f);
        // Guard against two requests racing: only write if the document is
        // exactly as we just read it.
        if (existing) params.set("currentDocument.updateTime", existing.updateTime);
        else params.set("currentDocument.exists", "false");

        const put = await fetchImpl(`${url}?${params}`, {
            method: "PATCH",
            headers: { ...auth, "Content-Type": "application/json" },
            body: JSON.stringify({ fields }),
        });
        if (put.status === 200) {
            return { allowed: true, count: count + 1, limit: capped ? limit : null, recorded: true };
        }
        const err = new Error(`usage write failed (${put.status})`);
        err.retryable = put.status === 409 || put.status === 400; // lost a race
        throw err;
    }

    /**
     * Count one use of `kind` for this user and say whether it is within today's limit.
     * Returns { allowed, count, limit, recorded }.
     */
    async function consume(user, token, kind) {
        if (!KINDS.includes(kind)) throw new Error(`Unknown usage kind: ${kind}`);
        try {
            try {
                return await attempt(user, token, kind);
            } catch (e) {
                if (!e.retryable) throw e;
                return await attempt(user, token, kind);
            }
        } catch (e) {
            console.error(`Usage tracking unavailable for ${kind}, allowing request:`, e.message);
            return { allowed: true, count: null, limit: null, recorded: false };
        }
    }

    return { consume, isUnlimited };
}

export function limitMessage(kind, limit) {
    const what = kind === "calls" ? "live calls" : kind === "scans" ? "tool scans" : "summaries";
    return `You have reached today's limit of ${limit} ${what}. It resets at midnight UTC.`;
}
