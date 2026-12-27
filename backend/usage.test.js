/* © 2026 Lonrú Consulting Ltd. | Active Architecture™ Powered by Lonrú Studios™ */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createUsageStore, limitMessage } from "./usage.js";

// A tiny in-memory stand-in for the Firestore REST API.
function fakeFirestore({ failReads = false, failFirstWriteWith = null } = {}) {
    const docs = new Map();
    const calls = [];
    let pendingFailure = failFirstWriteWith;
    const res = (status, body) => ({ status, json: async () => body });
    const fetchImpl = async (url, init = {}) => {
        const u = new URL(url);
        const method = init.method || "GET";
        calls.push({ method, path: u.pathname, auth: init.headers?.Authorization });
        if (method === "GET") {
            if (failReads) return res(503, {});
            return docs.has(u.pathname) ? res(200, docs.get(u.pathname)) : res(404, {});
        }
        if (pendingFailure) { const s = pendingFailure; pendingFailure = null; return res(s, {}); }
        const existing = docs.get(u.pathname);
        if (u.searchParams.get("currentDocument.exists") === "false" && existing) return res(409, {});
        const t = u.searchParams.get("currentDocument.updateTime");
        if (t && (!existing || existing.updateTime !== t)) return res(400, {});
        const body = JSON.parse(init.body);
        const merged = { fields: { ...(existing?.fields || {}), ...body.fields }, updateTime: `t${calls.length}` };
        docs.set(u.pathname, merged);
        return res(200, merged);
    };
    return { fetchImpl, docs, calls };
}

const fixedNow = () => new Date("2026-12-27T18:00:00Z");
const guest = { uid: "guest1", email: "guest@example.com", emailVerified: true };
const owner = { uid: "owner1", email: "Caoimhe@LonruConsulting.com", emailVerified: true };
const make = (fs, extra = {}) =>
    createUsageStore({
        projectId: "p", databaseId: "d", limits: { calls: 2, scans: 3 },
        unlimitedEmails: ["caoimhe@lonruconsulting.com"], fetchImpl: fs.fetchImpl, now: fixedNow, ...extra,
    });

test("counts up to the limit, then refuses", async () => {
    const fs = fakeFirestore();
    const usage = make(fs);
    assert.deepEqual(await usage.consume(guest, "tok", "calls"), { allowed: true, count: 1, limit: 2, recorded: true });
    assert.equal((await usage.consume(guest, "tok", "calls")).count, 2);
    assert.deepEqual(await usage.consume(guest, "tok", "calls"), { allowed: false, count: 2, limit: 2, recorded: false });
    const doc = fs.docs.get("/v1/projects/p/databases/d/documents/usage/2026-12-27_guest1");
    assert.equal(doc.fields.calls.integerValue, "2");
    assert.equal(doc.fields.email.stringValue, "guest@example.com");
    assert.equal(doc.fields.day.stringValue, "2026-12-27");
    assert.ok(fs.calls.every((c) => c.auth === "Bearer tok"));
});

test("kinds are counted separately and each user has their own document", async () => {
    const fs = fakeFirestore();
    const usage = make(fs);
    await usage.consume(guest, "tok", "calls");
    await usage.consume(guest, "tok", "calls");
    assert.equal((await usage.consume(guest, "tok", "scans")).allowed, true);
    assert.equal((await usage.consume({ ...guest, uid: "guest2" }, "tok", "calls")).count, 1);
});

test("the owner account is logged but never blocked", async () => {
    const fs = fakeFirestore();
    const usage = make(fs);
    for (let i = 1; i <= 5; i++) {
        const r = await usage.consume(owner, "tok", "calls");
        assert.deepEqual(r, { allowed: true, count: i, limit: null, recorded: true });
    }
});

test("an unverified email claiming to be the owner is still capped", async () => {
    const fs = fakeFirestore();
    const usage = make(fs);
    const fake = { ...owner, uid: "imposter", emailVerified: false };
    await usage.consume(fake, "tok", "calls");
    await usage.consume(fake, "tok", "calls");
    assert.equal((await usage.consume(fake, "tok", "calls")).allowed, false);
});

test("summaries are logged with no limit", async () => {
    const fs = fakeFirestore();
    const usage = make(fs);
    for (let i = 0; i < 6; i++) assert.equal((await usage.consume(guest, "tok", "summaries")).allowed, true);
});

test("a lost write race is retried once", async () => {
    const fs = fakeFirestore({ failFirstWriteWith: 409 });
    const r = await make(fs).consume(guest, "tok", "scans");
    assert.deepEqual(r, { allowed: true, count: 1, limit: 3, recorded: true });
});

test("fails open when Firestore is unavailable or refuses the write", async () => {
    assert.deepEqual(await make(fakeFirestore({ failReads: true })).consume(guest, "tok", "calls"),
        { allowed: true, count: null, limit: null, recorded: false });
    assert.equal((await make(fakeFirestore({ failFirstWriteWith: 403 })).consume(guest, "tok", "calls")).recorded, false);
});

test("limit message names the right thing", () => {
    assert.match(limitMessage("calls", 5), /limit of 5 live calls/);
    assert.match(limitMessage("scans", 10), /limit of 10 tool scans/);
});
