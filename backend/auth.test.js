/* © 2026 Lonrú Consulting Ltd. | Active Architecture™ Powered by Lonrú Studios™ */
// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import * as http from "node:http";
import express from "express";
import { WebSocketServer, WebSocket } from "ws";
import { generateKeyPair, exportJWK, createLocalJWKSet, SignJWT } from "jose";
import { createVerifier, requireUser, tokenFromProtocols, WS_AUTH_PROTOCOL } from "./auth.js";

const PROJECT = "test-project";
const { publicKey, privateKey } = await generateKeyPair("RS256");
const other = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
const verify = createVerifier({ projectId: PROJECT, keySet: createLocalJWKSet({ keys: [jwk] }) });

const sign = (o = {}) =>
    new SignJWT({ email: "user@example.com", ...(o.claims || {}) })
        .setProtectedHeader({ alg: "RS256", kid: "k1" })
        .setIssuer(o.iss ?? `https://securetoken.google.com/${PROJECT}`)
        .setAudience(o.aud ?? PROJECT)
        .setSubject(o.sub ?? "uid-123")
        .setIssuedAt()
        .setExpirationTime(o.exp ?? "1h")
        .sign(o.key ?? privateKey);

test("accepts a valid token", async () => {
    assert.deepEqual(await verify(await sign()), { uid: "uid-123", email: "user@example.com", emailVerified: false });
    assert.equal((await verify(await sign({ claims: { email_verified: true } }))).emailVerified, true);
});

test("rejects missing, malformed and wrongly issued tokens", async () => {
    await assert.rejects(verify(undefined));
    await assert.rejects(verify("not-a-token"));
    await assert.rejects(verify(await sign({ aud: "another-project" })));
    await assert.rejects(verify(await sign({ iss: "https://securetoken.google.com/another-project" })));
    await assert.rejects(verify(await sign({ exp: Math.floor(Date.now() / 1000) - 60 })));
    await assert.rejects(verify(await sign({ key: other.privateKey })));
});

test("reads the token from the WebSocket sub-protocol header", () => {
    assert.equal(tokenFromProtocols(`${WS_AUTH_PROTOCOL}, abc.def.ghi`), "abc.def.ghi");
    assert.equal(tokenFromProtocols("abc.def.ghi"), null);
    assert.equal(tokenFromProtocols(WS_AUTH_PROTOCOL), null);
    assert.equal(tokenFromProtocols(undefined), null);
});

test("HTTP endpoints and the live socket refuse strangers and accept signed-in users", async () => {
    const app = express();
    app.post("/api/x", requireUser(verify), (req, res) => res.json({ uid: req.user.uid }));
    const server = http.createServer(app);
    const wss = new WebSocketServer({
        server,
        verifyClient: (info, done) => {
            verify(tokenFromProtocols(info.req.headers["sec-websocket-protocol"]))
                .then(() => done(true))
                .catch(() => done(false, 401, "Unauthorized"));
        },
        handleProtocols: (protocols) => (protocols.has(WS_AUTH_PROTOCOL) ? WS_AUTH_PROTOCOL : false),
    });
    wss.on("connection", (ws) => ws.send("hello"));
    await new Promise((r) => server.listen(0, r));
    const port = server.address().port;
    const token = await sign();

    const post = (headers) => fetch(`http://localhost:${port}/api/x`, { method: "POST", headers });
    assert.equal((await post({})).status, 401);
    assert.equal((await post({ Authorization: "Bearer nonsense" })).status, 401);
    const ok = await post({ Authorization: `Bearer ${token}` });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { uid: "uid-123" });

    const open = (protocols) =>
        new Promise((resolve) => {
            const ws = new WebSocket(`ws://localhost:${port}/`, protocols);
            ws.on("message", (m) => { resolve({ ok: true, msg: String(m), protocol: ws.protocol }); ws.close(); });
            ws.on("unexpected-response", (_req, res) => resolve({ ok: false, status: res.statusCode }));
            ws.on("error", () => resolve({ ok: false }));
        });
    assert.deepEqual(await open(undefined), { ok: false, status: 401 });
    assert.deepEqual(await open([WS_AUTH_PROTOCOL, "nonsense"]), { ok: false, status: 401 });
    assert.deepEqual(await open([WS_AUTH_PROTOCOL, token]), { ok: true, msg: "hello", protocol: WS_AUTH_PROTOCOL });

    wss.close();
    await new Promise((r) => server.close(r));
});
