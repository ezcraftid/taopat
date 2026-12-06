"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { createAppServer } = require("../server.js");

function makeTempDir(prefix) {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function httpRequest(port, reqPath, options = {}) {
    return new Promise((resolve, reject) => {
        const req = http.request({
            hostname: "127.0.0.1",
            port,
            path: reqPath,
            method: options.method || "GET",
            headers: options.headers || {}
        }, (res) => {
            const chunks = [];
            res.on("data", (c) => chunks.push(c));
            res.on("end", () => {
                resolve({
                    status: res.statusCode,
                    headers: res.headers,
                    body: Buffer.concat(chunks).toString("utf8")
                });
            });
        });
        req.on("error", reject);
        if (options.body) req.write(options.body);
        req.end();
    });
}

// Minimal Engine.IO v4 / Socket.IO v4 WebSocket test client (zero external deps).
function connectSocketIO(port, socketPath, clientId, headers = {}) {
    return new Promise((resolve, reject) => {
        const url = `ws://127.0.0.1:${port}${socketPath}?EIO=4&transport=websocket`;
        const ws = new WebSocket(url, headers.origin ? { headers } : undefined);
        const events = [];
        const waiters = [];
        const ackMap = new Map();
        let ackSeq = 1;
        let connected = false;

        function notifyWaiters() {
            for (let i = waiters.length - 1; i >= 0; i--) {
                const w = waiters[i];
                const idx = events.findIndex((e) => e.name === w.name && (!w.pred || w.pred(e.payload)));
                if (idx !== -1) {
                    const [matched] = events.splice(idx, 1);
                    waiters.splice(i, 1);
                    clearTimeout(w.timer);
                    w.resolve(matched.payload);
                }
            }
        }

        const openTimer = setTimeout(() => reject(new Error("Socket.IO connect timeout")), 5000);

        ws.addEventListener("message", (ev) => {
            const msg = String(ev.data);
            if (msg === "2") {
                ws.send("3"); // Engine.IO ping -> pong
                return;
            }
            if (msg.startsWith("0")) {
                // Engine.IO open -> Socket.IO connect with auth
                ws.send("40" + JSON.stringify({ clientId }));
                return;
            }
            if (msg.startsWith("40")) {
                if (!connected) {
                    connected = true;
                    clearTimeout(openTimer);
                    resolve(client);
                }
                return;
            }
            if (msg.startsWith("44")) {
                clearTimeout(openTimer);
                let errPayload = msg.slice(2);
                try { errPayload = JSON.parse(errPayload); } catch (_) { /* keep string */ }
                reject(new Error(errPayload.message || String(errPayload)));
                return;
            }
            if (msg.startsWith("42")) {
                const parsed = JSON.parse(msg.slice(2));
                events.push({ name: parsed[0], payload: parsed[1] });
                notifyWaiters();
                return;
            }
            if (msg.startsWith("43")) {
                const match = /^43(\d+)(.*)$/.exec(msg);
                if (match) {
                    const id = Number(match[1]);
                    const args = JSON.parse(match[2]);
                    const cb = ackMap.get(id);
                    if (cb) {
                        ackMap.delete(id);
                        cb(args[0]);
                    }
                }
            }
        });

        ws.addEventListener("error", (err) => {
            if (!connected) {
                clearTimeout(openTimer);
                reject(new Error(err.message || "WebSocket error"));
            }
        });

        const client = {
            emit(event, payload) {
                ws.send("42" + JSON.stringify([event, payload]));
            },
            emitWithAck(event, payload) {
                return new Promise((res, rej) => {
                    const id = ackSeq++;
                    const timer = setTimeout(() => {
                        ackMap.delete(id);
                        rej(new Error(`Ack timeout for ${event}`));
                    }, 3000);
                    ackMap.set(id, (data) => {
                        clearTimeout(timer);
                        res(data);
                    });
                    ws.send(`42${id}` + JSON.stringify([event, payload]));
                });
            },
            waitFor(name, pred, timeoutMs = 3000) {
                const idx = events.findIndex((e) => e.name === name && (!pred || pred(e.payload)));
                if (idx !== -1) {
                    return Promise.resolve(events.splice(idx, 1)[0].payload);
                }
                return new Promise((res, rej) => {
                    const timer = setTimeout(() => rej(new Error(`Timeout waiting for ${name}`)), timeoutMs);
                    waiters.push({ name, pred, resolve: res, timer });
                });
            },
            close() {
                return new Promise((res) => {
                    if (ws.readyState === WebSocket.CLOSED) return res();
                    ws.addEventListener("close", () => res(), { once: true });
                    ws.close();
                });
            }
        };
    });
}

test("root deployment: HTTP routes, static isolation, Engine.IO polling & WebSocket", async () => {
    const dir = makeTempDir("taopat-root-");
    const srv = createAppServer({
        port: 0,
        host: "127.0.0.1",
        basePath: "",
        dbPath: path.join(dir, "tapgame.db"),
        silent: true,
        unrefTimers: true
    });

    try {
        const { port } = await srv.start();

        const index = await httpRequest(port, "/");
        assert.strictEqual(index.status, 200);
        assert.match(index.body, /name="app-base-path" content=""/);
        assert.doesNotMatch(index.body, /<base href=/);

        const health = await httpRequest(port, "/healthz");
        assert.strictEqual(health.status, 200);
        assert.strictEqual(health.body, "ok");

        const status = await httpRequest(port, "/api/status");
        assert.strictEqual(status.status, 200);
        const json = JSON.parse(status.body);
        assert.strictEqual(json.database, "SQLite");
        assert.strictEqual(typeof json.globalTaps, "number");

        // Static server must never expose database or backup files
        const leak1 = await httpRequest(port, "/data/tapgame.db");
        const leak2 = await httpRequest(port, "/../data/tapgame.db");
        assert.strictEqual(leak1.status, 404);
        assert.strictEqual(leak2.status, 404);

        // Socket.IO client bundle and Engine.IO HTTP polling handshake
        const sioScript = await httpRequest(port, "/socket.io/socket.io.js");
        assert.strictEqual(sioScript.status, 200);
        const poll = await httpRequest(port, "/socket.io/?EIO=4&transport=polling");
        assert.strictEqual(poll.status, 200);
        assert.match(poll.body, /^0\{"sid":/);

        // Full WebSocket Socket.IO tap flow + authoritative ack + stamp unlock
        const clientId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
        const client = await connectSocketIO(port, "/socket.io/", clientId);
        const initial = await client.waitFor("initialState");
        assert.strictEqual(initial.user.clientId, clientId);
        assert.strictEqual(initial.user.taps, 0);

        const ack = await client.emitWithAck("tapBatch", 5);
        assert.strictEqual(ack.ok, true);
        assert.strictEqual(ack.granted, 5);
        assert.strictEqual(ack.taps, 5);
        assert.strictEqual(ack.combo, 5);
        assert.strictEqual(ack.visitTaps, 5);

        const stamps = await client.waitFor("stampsAccepted");
        assert.ok(stamps.includes("pats-1"));

        await client.close();
    } finally {
        await srv.shutdown();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("subpath BASE_PATH=/TaoPat: redirect, case A (stripped), case B (kept), polling & WebSocket", async () => {
    const dir = makeTempDir("taopat-sub-");
    const srv = createAppServer({
        port: 0,
        host: "127.0.0.1",
        basePath: "/TaoPat",
        dbPath: path.join(dir, "tapgame.db"),
        silent: true,
        unrefTimers: true
    });

    try {
        const { port } = await srv.start();

        // Bare prefix redirects 301 -> /TaoPat/ preserving query string
        const redir = await httpRequest(port, "/TaoPat");
        assert.strictEqual(redir.status, 301);
        assert.strictEqual(redir.headers.location, "/TaoPat/");

        const redirQ = await httpRequest(port, "/TaoPat?debug=1");
        assert.strictEqual(redirQ.status, 301);
        assert.strictEqual(redirQ.headers.location, "/TaoPat/?debug=1");

        // Case B (proxy keeps prefix): /TaoPat/, /TaoPat/healthz, /TaoPat/api/status, static, socket.io
        const pageB = await httpRequest(port, "/TaoPat/");
        assert.strictEqual(pageB.status, 200);
        assert.match(pageB.body, /name="app-base-path" content="\/TaoPat"/);
        assert.match(pageB.body, /<base href="\/TaoPat\/">/);

        const healthB = await httpRequest(port, "/TaoPat/healthz");
        assert.strictEqual(healthB.status, 200);
        assert.strictEqual(healthB.body, "ok");

        const statusB = await httpRequest(port, "/TaoPat/api/status");
        assert.strictEqual(statusB.status, 200);

        const cssB = await httpRequest(port, "/TaoPat/css/style.css");
        assert.strictEqual(cssB.status, 200);

        const sioScriptB = await httpRequest(port, "/TaoPat/socket.io/socket.io.js");
        assert.strictEqual(sioScriptB.status, 200);

        const pollB = await httpRequest(port, "/TaoPat/socket.io/?EIO=4&transport=polling");
        assert.strictEqual(pollB.status, 200);
        assert.match(pollB.body, /^0\{"sid":/);

        // Case A (proxy strips prefix before forwarding): /, /healthz, /api/status, /socket.io/
        const pageA = await httpRequest(port, "/");
        assert.strictEqual(pageA.status, 200);
        assert.match(pageA.body, /<base href="\/TaoPat\/">/);

        const healthRoot = await httpRequest(port, "/healthz");
        assert.strictEqual(healthRoot.status, 200);
        assert.strictEqual(healthRoot.body, "ok");

        // WebSocket upgrade under /TaoPat/socket.io/
        const clientId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
        const client = await connectSocketIO(port, "/TaoPat/socket.io/", clientId);
        const initial = await client.waitFor("initialState");
        assert.strictEqual(initial.user.clientId, clientId);
        const ack = await client.emitWithAck("tapBatch", 3);
        assert.strictEqual(ack.granted, 3);
        await client.close();
    } finally {
        await srv.shutdown();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("session semantics: multi-tab and quick reload share one session & visitTaps; idle timeout starts new session", async () => {
    const dir = makeTempDir("taopat-sess-");
    let fakeWall = 1_700_000_000_000;

    const srv = createAppServer({
        port: 0,
        host: "127.0.0.1",
        basePath: "",
        dbPath: path.join(dir, "tapgame.db"),
        sessionIdleMs: 5000,
        wallNow: () => fakeWall,
        silent: true,
        unrefTimers: true
    });

    try {
        const { port } = await srv.start();
        const clientId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

        // Tab 1 connects -> session 1
        const tab1 = await connectSocketIO(port, "/socket.io/", clientId);
        const init1 = await tab1.waitFor("initialState");
        assert.strictEqual(init1.user.sessions, 1);
        assert.strictEqual(init1.user.visitTaps, 0);

        await tab1.emitWithAck("tapBatch", 6);

        // Tab 2 opens simultaneously -> still session 1, shares visitTaps = 6
        const tab2 = await connectSocketIO(port, "/socket.io/", clientId);
        const init2 = await tab2.waitFor("initialState");
        assert.strictEqual(init2.user.sessions, 1);
        assert.strictEqual(init2.user.visitTaps, 6);

        await tab2.emitWithAck("tapBatch", 4);
        await tab1.close();
        await tab2.close();
        while (srv.profiles.get(clientId).sockets.size > 0) {
            await new Promise((r) => setTimeout(r, 10));
        }

        // Quick reload after 2 s (<= 5000 ms idle window) -> still session 1, visitTaps preserved (10)
        fakeWall += 2000;
        const tab3 = await connectSocketIO(port, "/socket.io/", clientId);
        const init3 = await tab3.waitFor("initialState");
        assert.strictEqual(init3.user.sessions, 1);
        assert.strictEqual(init3.user.visitTaps, 10);
        await tab3.close();
        while (srv.profiles.get(clientId).sockets.size > 0) {
            await new Promise((r) => setTimeout(r, 10));
        }

        // Idle timeout (> 5000 ms) -> new session 2, visitTaps resets to 0
        fakeWall += 6000;
        const tab4 = await connectSocketIO(port, "/socket.io/", clientId);
        const init4 = await tab4.waitFor("initialState");
        assert.strictEqual(init4.user.sessions, 2);
        assert.strictEqual(init4.user.visitTaps, 0);
        await tab4.close();
    } finally {
        await srv.shutdown();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("security: malformed payload, unknown event, and legacy event flood are rate-limited", async () => {
    const dir = makeTempDir("taopat-sec-");
    const srv = createAppServer({
        port: 0,
        host: "127.0.0.1",
        basePath: "",
        dbPath: path.join(dir, "tapgame.db"),
        limitOverrides: { EVENT_BURST: 5, EVENT_PER_SEC: 1, BAN_SCORE: 6, EVENT_FLOOD_POINTS: 2 },
        silent: true,
        unrefTimers: true
    });

    try {
        const { port } = await srv.start();
        const clientId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
        const client = await connectSocketIO(port, "/socket.io/", clientId);
        await client.waitFor("initialState");

        // Malformed batch returns ok: false
        const bad = await client.emitWithAck("tapBatch", -50);
        assert.strictEqual(bad.ok, false);
        assert.strictEqual(bad.granted, 0);

        // Flood legacy "stamps" event -> exceeds EVENT_BURST and triggers ban
        for (let i = 0; i < 15; i++) {
            client.emit("stamps", { fake: true });
        }

        // Wait briefly for server to process and ban
        await new Promise((r) => setTimeout(r, 80));

        // Reconnect should now be rejected with "banned"
        await assert.rejects(
            () => connectSocketIO(port, "/socket.io/", clientId),
            /banned/
        );
        await client.close();
    } finally {
        await srv.shutdown();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
