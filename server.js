// ======================================================
// TAOPAT SERVER
//
// Threat model: the browser is untrusted. Anyone can open DevTools, write a Node
// script with socket.io-client, or forge any payload. So the server never accepts
// a client-reported number as truth. It grants taps from rate-limited buckets
// and derives combo, speed, session, record stats and stamps by itself.
//
// Environment: all variables are read in config.js and documented in
// .env.example. Copy .env.example to .env to configure the server.
// ======================================================
"use strict";

const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");
const { Server } = require("socket.io");
const { createShutdownController } = require("./lib/shutdown");
const guardLib = require("./lib/guard");
const basepath = require("./lib/basepath");
const config = require("./config");
const core = require("./public/js/tao-core.js");

const PROJECT_ROOT = __dirname;
const PUBLIC_DIR = path.join(PROJECT_ROOT, "public");
const INDEX_HTML_PATH = path.join(PUBLIC_DIR, "index.html");

const DB_SCHEMA_VERSION = 4;
const ALLOWED_SCHEMA_TABLES = new Set(["users", "regions", "global_stats"]);

// A profile that never tapped is not persisted, so it is dropped quickly.
// Players who tapped stay cached for one session idle window (10 minutes).
// A visit/session stays active across multi-tab usage and quick reloads; a new
// session begins only after all tabs have been idle longer than SESSION_IDLE_MS.
const PROFILE_IDLE_EMPTY_MS = 30 * 1000;
const SESSION_IDLE_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const REGION_LOCAL = Object.freeze({ code: "LOCAL", name: "Local Network", flag: "🌐" });
const REGION_UNKNOWN = Object.freeze({ code: "UNKNOWN", name: "Unknown", flag: "🌐" });

const REGION_TTL_MS = 6 * 60 * 60 * 1000;
const REGION_FAIL_TTL_MS = 60 * 1000;
const REGION_TIMEOUT_MS = 2500;

const IGNORED_LEGACY_EVENTS = new Set(["stamps", "stats"]);
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });


// ======================================================
// PURE HELPERS
// ======================================================

function getFlagEmoji(countryCode) {
    if (!countryCode || countryCode.length !== 2) {
        return "🌐";
    }

    return countryCode
        .toUpperCase()
        .split("")
        .map((char) => String.fromCodePoint(127397 + char.charCodeAt(0)))
        .join("");
}

function safeParseStamps(raw) {
    if (!raw || typeof raw !== "string") {
        return {};
    }

    try {
        const parsed = JSON.parse(raw);

        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            const clean = {};
            for (const key of Object.keys(parsed)) {
                if (FORBIDDEN_KEYS.has(key) || key.length === 0 || key.length > 64) {
                    continue;
                }
                const val = parsed[key];
                if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
                    clean[key] = Math.floor(val);
                }
            }
            return clean;
        }
    } catch (_) {
        /* ignore corrupt value */
    }

    return {};
}

function pruneBackups(backupDir, keep) {
    const limit = Math.max(1, Number(keep) || 14);
    try {
        const files = fs.readdirSync(backupDir)
            .filter((name) => /^tapgame-.*\.db$/.test(name))
            .sort();

        for (const name of files.slice(0, Math.max(0, files.length - limit))) {
            fs.unlinkSync(path.join(backupDir, name));
        }
    } catch (_) {
        /* best-effort retention */
    }
}

let backupSeq = 0;

function writeConsistentBackup(db, backupDir, keep) {
    if (!fs.existsSync(backupDir)) {
        fs.mkdirSync(backupDir, { recursive: true });
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    backupSeq = (backupSeq + 1) % 100000;
    const seq = String(backupSeq).padStart(5, "0");
    const dest = path.join(backupDir, `tapgame-${stamp}-${process.pid}-${seq}.db`);
    db.prepare("VACUUM INTO ?").run(dest);
    pruneBackups(backupDir, keep);
    return dest;
}


// ======================================================
// SERVER FACTORY
// Testable in-process with isolated SQLite DB & ephemeral ports.
// ======================================================

function createAppServer(options = {}) {
    const PORT = options.port !== undefined ? options.port : config.PORT;
    const HOST = options.host !== undefined ? options.host : config.HOST;
    const BASE_PATH = basepath.normalizeBasePath(
        options.basePath !== undefined ? options.basePath : config.BASE_PATH
    );
    const PUBLIC_ORIGIN = basepath.normalizeOrigin(
        options.publicOrigin !== undefined ? options.publicOrigin : config.PUBLIC_ORIGIN
    ) || basepath.DEFAULT_PUBLIC_ORIGIN;
    const TRUST_PROXY = String(
        options.trustProxy !== undefined ? options.trustProxy : config.TRUST_PROXY
    ).toLowerCase();
    const ALLOWED_ORIGINS = Array.isArray(options.allowedOrigins)
        ? options.allowedOrigins
        : config.ALLOWED_ORIGINS;
    const BACKUP_KEEP = options.backupKeep !== undefined ? options.backupKeep : config.BACKUP_KEEP;
    const sessionIdleMs = options.sessionIdleMs !== undefined ? options.sessionIdleMs : SESSION_IDLE_MS;
    const emptyIdleMs = options.emptyIdleMs !== undefined ? options.emptyIdleMs : PROFILE_IDLE_EMPTY_MS;
    const silent = !!options.silent;
    const wallClock = typeof options.wallNow === "function" ? options.wallNow : () => Date.now();
    const lookupRegionImpl = typeof options.lookupRegion === "function" ? options.lookupRegion : null;
    const exitFn = typeof options.exit === "function" ? options.exit : null;

    const log = (...args) => { if (!silent) console.log(...args); };
    const warn = (...args) => { if (!silent) console.warn(...args); };
    const logError = (...args) => { if (!silent) console.error(...args); };

    const guard = guardLib.createGuard({
        limits: Object.assign({}, config.LIMIT_OVERRIDES, options.limitOverrides || {}),
        now: options.guardNow
    });
    const LIMITS = guard.limits;


    // ======================================================
    // APP + HTTP + SOCKET.IO
    // ======================================================

    const app = express();
    const server = http.createServer(app);

    const io = new Server(server, {
        // Socket.IO stays at the origin root. A proxy that keeps the public prefix
        // is normalized below, before Engine.IO inspects req.url.
        path: "/socket.io/",

        // Real payloads are a few bytes. The default (1 MB) invites memory abuse.
        maxHttpBufferSize: 4 * 1024,

        connectTimeout: 10000,

        // Optional: lock browser sockets to your own site. Non-browser clients can
        // omit Origin entirely, so this is NOT a cheat defense; the buckets are.
        allowRequest: (req, callback) => {
            if (!ALLOWED_ORIGINS.length) {
                return callback(null, true);
            }

            const origin = req.headers.origin;
            callback(null, !origin || ALLOWED_ORIGINS.includes(origin));
        }
    });

    const INDEX_HTML = basepath.renderIndexHtml(
        fs.readFileSync(INDEX_HTML_PATH, "utf8"),
        BASE_PATH,
        PUBLIC_ORIGIN
    );
    const ROBOTS_TXT = basepath.renderRobotsTxt(PUBLIC_ORIGIN, BASE_PATH);
    const SITEMAP_XML = basepath.renderSitemapXml(PUBLIC_ORIGIN, BASE_PATH);

    // A proxy may forward the public prefix unchanged (case B) or strip it (case A).
    // Normalize before Engine.IO and Express see the request so both shapes behave
    // identically. prependListener runs before Engine.IO's request/upgrade handlers.
    if (BASE_PATH) {
        const normalizeHttpRequest = (req) => {
            if (req.method === "GET" || req.method === "HEAD") {
                const redirectTo = basepath.redirectBareBase(BASE_PATH, req.url);
                if (redirectTo) {
                    req._taoRedirectTo = redirectTo;
                    // Route to Express redirect middleware; never match Engine.IO.
                    req.url = "/__tao_base_redirect__";
                    return;
                }
            }

            const stripped = basepath.stripBase(BASE_PATH, req.url);
            if (stripped !== null) {
                req.url = stripped;
            }
        };

        const normalizeUpgrade = (req) => {
            const stripped = basepath.stripBase(BASE_PATH, req.url);
            if (stripped !== null) {
                req.url = stripped;
            }
        };

        server.prependListener("request", normalizeHttpRequest);
        server.prependListener("upgrade", normalizeUpgrade);
    }


    // ======================================================
    // DATABASE
    // ======================================================

    const DATA_DIR = options.dataDir || path.join(PROJECT_ROOT, "data");
    const DB_PATH = options.dbPath || path.join(DATA_DIR, "tapgame.db");
    const BACKUP_DIR = options.backupDir || path.join(path.dirname(DB_PATH), "backups");

    const dbDir = path.dirname(DB_PATH);
    if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
    }

    const db = new Database(DB_PATH);

    db.pragma("journal_mode = WAL");
    db.pragma("synchronous = NORMAL");
    db.pragma("busy_timeout = 5000");

    let dbClosed = false;
    let shuttingDown = false;


    // ======================================================
    // DATABASE TABLES + ADDITIVE MIGRATION
    //   v2: best_combo, best_rate, sessions, stamps
    //   v3: active_days, last_active_day
    //   v4: last_seen_at (supports restart-safe session idle policy)
    // ======================================================

    db.exec(`
        CREATE TABLE IF NOT EXISTS global_stats (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            total_taps INTEGER NOT NULL DEFAULT 0,
            updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS regions (
            country_code TEXT PRIMARY KEY,
            country_name TEXT NOT NULL,
            flag TEXT NOT NULL,
            total_taps INTEGER NOT NULL DEFAULT 0,
            updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS users (
            user_id TEXT PRIMARY KEY,
            region_code TEXT NOT NULL,
            total_taps INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
    `);

    function tableHasColumn(table, column) {
        if (!ALLOWED_SCHEMA_TABLES.has(table)) {
            throw new Error(`Disallowed schema table: ${table}`);
        }
        return db
            .prepare(`PRAGMA table_info(${table})`)
            .all()
            .some((c) => c.name === column);
    }

    function migrateDatabase() {
        const wanted = [
            ["best_combo", "INTEGER NOT NULL DEFAULT 0"],
            ["best_rate", "INTEGER NOT NULL DEFAULT 0"],
            ["sessions", "INTEGER NOT NULL DEFAULT 0"],
            ["stamps", "TEXT NOT NULL DEFAULT '{}'"],
            ["active_days", "INTEGER NOT NULL DEFAULT 0"],
            ["last_active_day", "INTEGER NOT NULL DEFAULT 0"],
            ["last_seen_at", "INTEGER NOT NULL DEFAULT 0"]
        ];

        const columns = wanted
            .filter(([name]) => !tableHasColumn("users", name))
            .map(([name, definition]) => `${name} ${definition}`);

        if (columns.length) {
            // Consistent online SQLite backup via VACUUM INTO before altering.
            try {
                const backupPath = writeConsistentBackup(db, BACKUP_DIR, BACKUP_KEEP);
                log("Database backup written before migration:", path.basename(backupPath));
            } catch (error) {
                warn("Database backup skipped:", error.message);
            }

            const migrate = db.transaction(() => {
                for (const column of columns) {
                    db.exec(`ALTER TABLE users ADD COLUMN ${column}`);
                }
            });

            migrate();

            log(`Database migrated to schema v${DB_SCHEMA_VERSION}: added ${columns.length} user column(s)`);
        }

        db.pragma(`user_version = ${DB_SCHEMA_VERSION}`);
    }

    migrateDatabase();


    // ======================================================
    // INITIAL GLOBAL ROW + LOAD STATE
    // ======================================================

    const existingGlobal = db
        .prepare("SELECT id FROM global_stats WHERE id = 1")
        .get();

    if (!existingGlobal) {
        db.prepare(
            "INSERT INTO global_stats (id, total_taps, updated_at) VALUES (1, 0, ?)"
        ).run(wallClock());
    }

    let globalTaps =
        db.prepare("SELECT total_taps FROM global_stats WHERE id = 1").get()?.total_taps || 0;
    let globalDirty = false;

    const profiles = new Map();
    const regions = new Map();
    const ipConnections = new Map();

    const savedRegions = db
        .prepare("SELECT country_code, country_name, flag, total_taps FROM regions")
        .all();

    for (const region of savedRegions) {
        regions.set(region.country_code, {
            code: region.country_code,
            name: region.country_name,
            flag: region.flag,
            taps: region.total_taps,
            currentWindowTaps: 0,
            tapsPerSecond: 0,
            dirty: false
        });
    }

    log(`Loaded ${regions.size} regions`);
    log(`Global taps: ${globalTaps.toLocaleString()}`);


    // ======================================================
    // STATIC FILES + RESPONSE HEADERS
    // ======================================================

    app.disable("x-powered-by");

    // Canonical trailing-slash redirect for bare BASE_PATH (e.g. /TaoPat -> /TaoPat/).
    if (BASE_PATH) {
        app.use((req, res, next) => {
            if (req._taoRedirectTo) {
                res.setHeader("Cache-Control", "no-cache");
                return res.redirect(301, req._taoRedirectTo);
            }
            next();
        });
    }

    app.use((req, res, next) => {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
        res.setHeader("Content-Security-Policy", "object-src 'none'; base-uri 'self'");
        next();
    });

    function sendIndex(req, res) {
        res.set("Cache-Control", "no-cache").type("html").send(INDEX_HTML);
    }

    app.get("/", sendIndex);
    app.get("/index.html", sendIndex);

    // Search/crawler metadata endpoints (base-aware via request normalization).
    app.get("/robots.txt", (req, res) => {
        res.set("Cache-Control", "public, max-age=3600").type("text/plain; charset=utf-8").send(ROBOTS_TXT);
    });

    app.get("/sitemap.xml", (req, res) => {
        res.set("Cache-Control", "public, max-age=3600").type("application/xml; charset=utf-8").send(SITEMAP_XML);
    });

    // Health check for the tunnel / monitoring. 503 while shutting down.
    app.get("/healthz", (req, res) => {
        res.set("Cache-Control", "no-store");
        res.set("X-Robots-Tag", "noindex, nofollow");

        if (shuttingDown || dbClosed) {
            return res.status(503).type("text/plain").send("stopping");
        }

        res.type("text/plain").send("ok");
    });

    // Only public/ is exposed. The SQLite database lives in ../data, outside this
    // directory, so it can never be served as a static file.
    app.use(
        express.static(PUBLIC_DIR, {
            etag: true,
            setHeaders(res, filePath) {
                if (/\.webmanifest$/i.test(filePath)) {
                    res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
                    res.setHeader("Cache-Control", "no-cache");
                } else if (/(?:og-image\.(?:png|svg)|favicon\.(?:ico|svg)|favicon-\d+x\d+\.png|apple-touch-icon\.png|web-app-manifest-\d+x\d+\.png)$/i.test(filePath)) {
                    res.setHeader("Cache-Control", "public, max-age=86400");
                } else if (/\.(png|jpe?g|gif|webp|mp3|ogg|woff2)$/i.test(filePath)) {
                    res.setHeader("Cache-Control", "public, max-age=604800");
                } else {
                    res.setHeader("Cache-Control", "no-cache");
                }
            }
        })
    );

    app.get("/api/status", (req, res) => {
        res.set("Cache-Control", "no-store");
        res.set("X-Robots-Tag", "noindex, nofollow");

        res.json({
            users: [...profiles.values()].filter((profile) => profile.sockets.size > 0).length,
            profiles: profiles.size,
            regions: regions.size,
            globalTaps,
            database: "SQLite"
        });
    });


    // ======================================================
    // REGION FROM IP
    // ======================================================

    const regionCache = new Map();      // ip -> { region, expires }
    const regionInflight = new Map();   // ip -> Promise<region>
    const lookupBudget = guardLib.createBucket(20, 40 / 60, guard.now());

    async function defaultLookupRegion(ip) {
        if (guardLib.takeTokens(lookupBudget, 1, guard.now()) < 1) {
            return { region: REGION_UNKNOWN, ttl: REGION_FAIL_TTL_MS };
        }

        try {
            const response = await fetch(
                `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,countryCode`,
                { signal: AbortSignal.timeout(REGION_TIMEOUT_MS) }
            );

            const data = await response.json();

            if (
                data &&
                data.status === "success" &&
                typeof data.countryCode === "string" &&
                /^[A-Z]{2}$/.test(data.countryCode)
            ) {
                return {
                    region: {
                        code: data.countryCode,
                        name: String(data.country || data.countryCode).slice(0, 64),
                        flag: getFlagEmoji(data.countryCode)
                    },
                    ttl: REGION_TTL_MS
                };
            }
        } catch (error) {
            logError("IP lookup error:", error.message);
        }

        return { region: REGION_UNKNOWN, ttl: REGION_FAIL_TTL_MS };
    }

    function resolveRegion(ip) {
        if (!ip) {
            return Promise.resolve(REGION_UNKNOWN);
        }

        if (guardLib.isPrivateIP(ip)) {
            return Promise.resolve(REGION_LOCAL);
        }

        const now = wallClock();
        const cached = regionCache.get(ip);

        if (cached && cached.expires > now) {
            return Promise.resolve(cached.region);
        }

        if (regionInflight.has(ip)) {
            return regionInflight.get(ip);
        }

        const task = (lookupRegionImpl ? lookupRegionImpl(ip) : defaultLookupRegion(ip))
            .then(({ region, ttl }) => {
                regionCache.set(ip, { region, expires: wallClock() + ttl });

                while (regionCache.size > 5000) {
                    regionCache.delete(regionCache.keys().next().value);
                }

                return region;
            })
            .finally(() => regionInflight.delete(ip));

        regionInflight.set(ip, task);
        return task;
    }

    function regionFromCloudflare(headers) {
        if (TRUST_PROXY !== "cloudflare") {
            return null;
        }

        const raw = headers["cf-ipcountry"];
        const value = Array.isArray(raw) ? raw[raw.length - 1] : raw;

        if (typeof value !== "string" || !/^[A-Za-z]{2}$/.test(value)) {
            return null;
        }

        const code = value.toUpperCase();
        if (code === "XX" || code === "T1") {
            return null;
        }

        let name = code;
        try { name = regionNames.of(code) || code; } catch (_) { /* keep code */ }

        return { code, name, flag: getFlagEmoji(code) };
    }

    function getOrCreateRegion(region) {
        if (!regions.has(region.code)) {
            regions.set(region.code, {
                code: region.code,
                name: region.name,
                flag: region.flag,
                taps: 0,
                currentWindowTaps: 0,
                tapsPerSecond: 0,
                dirty: true
            });
        }
        return regions.get(region.code);
    }


    // ======================================================
    // PROFILE HELPERS
    // ======================================================

    function isPersistable(profile) {
        return profile.taps > 0 || Object.keys(profile.stamps).length > 0;
    }

    function emitToProfile(profile, event, payload) {
        for (const socketId of profile.sockets) {
            const socket = io.sockets.sockets.get(socketId);
            if (socket) {
                socket.emit(event, payload);
            }
        }
    }

    function kickProfile(profile) {
        for (const socketId of [...profile.sockets]) {
            const socket = io.sockets.sockets.get(socketId);
            if (socket) {
                socket.disconnect(true);
            }
        }
    }

    function penalize(profile, points) {
        if (guard.penalize(profile.id, points)) {
            warn(`Temporarily blocked client ${profile.id.slice(0, 8)} (abuse score)`);
            kickProfile(profile);
        }
    }


    // ======================================================
    // PREPARED STATEMENTS
    // ======================================================

    const updateGlobal = db.prepare(`
        UPDATE global_stats
        SET total_taps = ?, updated_at = ?
        WHERE id = 1
    `);

    const updateRegion = db.prepare(`
        INSERT INTO regions (
            country_code, country_name, flag, total_taps, updated_at
        )
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(country_code)
        DO UPDATE SET
            country_name = excluded.country_name,
            flag = excluded.flag,
            total_taps = excluded.total_taps,
            updated_at = excluded.updated_at
    `);

    const selectUser = db.prepare(`
        SELECT
            user_id,
            region_code,
            total_taps,
            created_at,
            updated_at,
            best_combo,
            best_rate,
            sessions,
            stamps,
            active_days,
            last_active_day,
            last_seen_at
        FROM users
        WHERE user_id = ?
    `);

    const upsertUser = db.prepare(`
        INSERT INTO users (
            user_id,
            region_code,
            total_taps,
            created_at,
            updated_at,
            best_combo,
            best_rate,
            sessions,
            stamps,
            active_days,
            last_active_day,
            last_seen_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id)
        DO UPDATE SET
            region_code = excluded.region_code,
            total_taps = excluded.total_taps,
            updated_at = excluded.updated_at,
            best_combo = excluded.best_combo,
            best_rate = excluded.best_rate,
            sessions = excluded.sessions,
            stamps = excluded.stamps,
            active_days = excluded.active_days,
            last_active_day = excluded.last_active_day,
            last_seen_at = excluded.last_seen_at
    `);


    // ======================================================
    // PROFILE LOAD / CREATE & EXPLICIT SESSION POLICY
    //   - One active visit/session starts when no session is currently active
    //     or when the profile has been disconnected for > sessionIdleMs.
    //   - Multi-tab: never doubles `sessions`; tabs share `visitTaps`.
    //   - Quick reload/reconnect (<= sessionIdleMs): never doubles `sessions`
    //     and preserves `visitTaps`.
    //   - Idle timeout (> sessionIdleMs): starts a new session and resets
    //     `visitTaps` to 0. Historical `sessions` values are never altered.
    // ======================================================

    function loadOrCreateProfile(clientId) {
        const now = wallClock();
        const row = selectUser.get(clientId);

        const base = {
            id: clientId,
            visitTaps: 0,
            currentWindowTaps: 0,
            tapsPerSecond: 0,
            sockets: new Set(),
            guard: guard.newPlayerState(),
            dirty: false,
            sessionActive: false,
            lastSeen: 0
        };

        if (row) {
            return Object.assign(base, {
                region: row.region_code,
                taps: row.total_taps,
                bestCombo: row.best_combo || 0,
                bestRate: row.best_rate || 0,
                sessions: row.sessions || 0,
                firstSeen: row.created_at,
                stamps: safeParseStamps(row.stamps),
                activeDays: row.active_days || 0,
                lastActiveDay: row.last_active_day || 0,
                lastSeen: row.last_seen_at || row.updated_at || 0
            });
        }

        return Object.assign(base, {
            region: "UNKNOWN",
            taps: 0,
            bestCombo: 0,
            bestRate: 0,
            sessions: 0,
            firstSeen: now,
            stamps: {},
            activeDays: 0,
            lastActiveDay: 0,
            lastSeen: 0
        });
    }

    function acquireProfile(clientId) {
        const now = wallClock();
        let profile = profiles.get(clientId);

        if (!profile) {
            profile = loadOrCreateProfile(clientId);
            profiles.set(clientId, profile);
        }

        // Only evaluate session transition when no socket is currently open.
        if (profile.sockets.size === 0) {
            const withinIdleWindow = profile.lastSeen > 0 && (now - profile.lastSeen) <= sessionIdleMs;

            if (profile.sessionActive && withinIdleWindow) {
                // Quick reload or brief network blip: same visit, keep visitTaps.
            } else if (profile.sessions > 0 && withinIdleWindow) {
                // Resumed shortly after a server restart: same visit, no double-count.
                profile.sessionActive = true;
            } else {
                // Brand new visit (or previous visit expired after idle timeout).
                profile.sessions += 1;
                profile.visitTaps = 0;
                profile.sessionActive = true;
                profile.dirty = true;
            }
        }

        profile.lastSeen = now;
        return profile;
    }


    // ======================================================
    // SOCKET IDENTITY + ADMISSION MIDDLEWARE
    // ======================================================

    io.use((socket, next) => {
        const auth = socket.handshake.auth || {};
        const rawId = auth.clientId;
        const clientId = core.sanitizeClientId(rawId);
        const ip = guardLib.resolveClientIP(socket.handshake, TRUST_PROXY);
        const existing = profiles.get(clientId);

        const reason = guard.admit({
            ip,
            clientId,
            ipConnections: ipConnections.get(ip) || 0,
            clientSockets: existing ? existing.sockets.size : 0
        });

        if (reason) {
            return next(new Error(reason));
        }

        socket.data.clientId = clientId;
        socket.data.clientWasValid = core.isValidClientId(rawId);
        socket.data.ip = ip;

        next();
    });


    // ======================================================
    // SOCKET CONNECTION
    // ======================================================

    io.on("connection", (socket) => {
        const clientId = socket.data.clientId;
        const ip = socket.data.ip;
        const profile = acquireProfile(clientId);

        profile.sockets.add(socket.id);
        profile.lastSeen = wallClock();

        ipConnections.set(ip, (ipConnections.get(ip) || 0) + 1);

        socket.data.regionCode = null;
        socket.data.pendingRegionTaps = 0;

        const socketGuard = guard.newSocketState();

        log(`Connected: ${socket.id} | ${ip} | client ${clientId.slice(0, 8)}`);

        if (guardLib.evaluateStamps(
            profile,
            { combo: profile.bestCombo, rate: profile.bestRate },
            wallClock()
        ).length) {
            profile.dirty = true;
        }

        // EVENT GUARD (rate limit EVERY incoming packet before allowlist/legacy ignore)
        socket.use((packet, next) => {
            const event = packet[0];

            if (!guard.eventAllowed(socketGuard)) {
                penalize(profile, LIMITS.EVENT_FLOOD_POINTS);
                return;
            }

            if (event === "tapBatch") {
                return next();
            }

            if (!IGNORED_LEGACY_EVENTS.has(event)) {
                penalize(profile, LIMITS.UNKNOWN_EVENT_POINTS);
            }
        });

        // TAP BATCH (supports optional ack callback for authoritative reconciliation)
        socket.on("tapBatch", (amount, ack) => {
            const reply = typeof ack === "function" ? ack : null;

            if (!guard.isValidBatch(amount)) {
                penalize(profile, LIMITS.MALFORMED_POINTS);
                if (reply) {
                    const live = profile.guard.meter.peek(guard.now());
                    reply({
                        ok: false,
                        granted: 0,
                        taps: profile.taps,
                        visitTaps: profile.visitTaps,
                        combo: live.combo,
                        rate: live.rate,
                        bestCombo: profile.bestCombo,
                        bestRate: profile.bestRate
                    });
                }
                return;
            }

            const result = guard.takeTaps(profile.guard, ip, amount);

            if (result.droppedByPlayer > 0) {
                penalize(profile, result.droppedByPlayer * LIMITS.DROP_POINTS);
            }

            const granted = result.granted;
            const wallNow = wallClock();
            profile.lastSeen = wallNow;

            if (granted <= 0) {
                if (reply) {
                    const live = profile.guard.meter.peek(result.now);
                    reply({
                        ok: true,
                        granted: 0,
                        taps: profile.taps,
                        visitTaps: profile.visitTaps,
                        combo: live.combo,
                        rate: live.rate,
                        bestCombo: profile.bestCombo,
                        bestRate: profile.bestRate
                    });
                }
                return;
            }

            // USER
            profile.taps += granted;
            profile.visitTaps += granted;
            profile.currentWindowTaps += granted;
            profile.dirty = true;

            const today = Math.floor(wallNow / DAY_MS);
            if (profile.lastActiveDay !== today) {
                profile.lastActiveDay = today;
                profile.activeDays += 1;
            }

            const measure = profile.guard.meter.record(granted, result.now);
            if (measure.combo > profile.bestCombo) {
                profile.bestCombo = measure.combo;
            }
            if (measure.rate > profile.bestRate) {
                profile.bestRate = measure.rate;
            }

            const fresh = guardLib.evaluateStamps(profile, measure, wallNow);
            if (fresh.length) {
                emitToProfile(profile, "stampsAccepted", fresh);
            }

            // REGION
            const regionData = socket.data.regionCode
                ? regions.get(socket.data.regionCode)
                : null;

            if (regionData) {
                regionData.taps += granted;
                regionData.currentWindowTaps += granted;
                regionData.dirty = true;
            } else {
                socket.data.pendingRegionTaps += granted;
            }

            // GLOBAL
            globalTaps += granted;
            globalDirty = true;

            if (reply) {
                reply({
                    ok: true,
                    granted,
                    taps: profile.taps,
                    visitTaps: profile.visitTaps,
                    combo: measure.combo,
                    rate: measure.rate,
                    bestCombo: profile.bestCombo,
                    bestRate: profile.bestRate
                });
            }
        });

        // DISCONNECT
        socket.on("disconnect", () => {
            log(`Disconnected: ${socket.id}`);

            profile.sockets.delete(socket.id);
            profile.lastSeen = wallClock();
            if (isPersistable(profile)) {
                profile.dirty = true;
            }

            const remaining = (ipConnections.get(ip) || 1) - 1;
            if (remaining > 0) {
                ipConnections.set(ip, remaining);
            } else {
                ipConnections.delete(ip);
            }
        });

        // REGION (async), then INITIAL STATE
        const cfRegion = regionFromCloudflare(socket.handshake.headers);

        (cfRegion ? Promise.resolve(cfRegion) : resolveRegion(ip))
            .then((region) => {
                const regionData = getOrCreateRegion(region);
                socket.data.regionCode = region.code;

                if (socket.data.pendingRegionTaps > 0) {
                    regionData.taps += socket.data.pendingRegionTaps;
                    regionData.currentWindowTaps += socket.data.pendingRegionTaps;
                    regionData.dirty = true;
                    socket.data.pendingRegionTaps = 0;
                }

                if (profile.region !== region.code) {
                    profile.region = region.code;
                    profile.dirty = true;
                }

                if (socket.disconnected) {
                    return;
                }

                const live = profile.guard.meter.peek(guard.now());

                socket.emit("initialState", {
                    user: {
                        clientId,
                        clientIdValid: socket.data.clientWasValid,
                        taps: profile.taps,
                        visitTaps: profile.visitTaps,
                        combo: live.combo,
                        tapsPerSecond: profile.tapsPerSecond,
                        bestCombo: profile.bestCombo,
                        bestRate: profile.bestRate,
                        sessions: profile.sessions,
                        activeDays: profile.activeDays,
                        firstSeen: profile.firstSeen,
                        stamps: profile.stamps
                    },
                    region: {
                        code: regionData.code,
                        name: regionData.name,
                        flag: regionData.flag,
                        taps: regionData.taps,
                        tapsPerSecond: regionData.tapsPerSecond
                    },
                    global: {
                        taps: globalTaps
                    }
                });
            })
            .catch((error) => {
                logError("Connection setup error:", error);
            });
    });


    // ======================================================
    // SAVE DATABASE + IDLE EVICTION
    // ======================================================

    function saveDatabase() {
        if (dbClosed || !db.open) {
            return false;
        }

        const now = wallClock();
        const savedRegions = [];
        const savedProfiles = [];

        try {
            const transaction = db.transaction(() => {
                if (globalDirty) {
                    updateGlobal.run(globalTaps, now);
                }

                for (const region of regions.values()) {
                    if (!region.dirty) continue;
                    updateRegion.run(region.code, region.name, region.flag, region.taps, now);
                    savedRegions.push(region);
                }

                for (const profile of profiles.values()) {
                    if (!profile.dirty || !isPersistable(profile)) continue;

                    upsertUser.run(
                        profile.id,
                        profile.region,
                        profile.taps,
                        profile.firstSeen,
                        now,
                        profile.bestCombo,
                        profile.bestRate,
                        profile.sessions,
                        JSON.stringify(profile.stamps || {}),
                        profile.activeDays,
                        profile.lastActiveDay,
                        profile.lastSeen || now
                    );
                    savedProfiles.push(profile);
                }
            });

            transaction();

            globalDirty = false;
            for (const region of savedRegions) region.dirty = false;
            for (const profile of savedProfiles) profile.dirty = false;

            return true;
        } catch (error) {
            logError("Database save error:", error);
            return false;
        }
    }

    function evictIdleProfiles() {
        const now = wallClock();

        for (const [clientId, profile] of profiles) {
            if (profile.sockets.size > 0) continue;

            // Mark session inactive and reset visitTaps once the idle window passes,
            // even if a dirty write is still pending.
            if (profile.sessionActive && (now - profile.lastSeen) > sessionIdleMs) {
                profile.sessionActive = false;
                profile.visitTaps = 0;
            }

            if (profile.dirty && isPersistable(profile)) continue;

            const idleLimit = isPersistable(profile) ? sessionIdleMs : emptyIdleMs;
            if ((now - profile.lastSeen) > idleLimit) {
                profiles.delete(clientId);
            }
        }
    }


    // ======================================================
    // PERIODIC JOBS
    // ======================================================

    function rateTick() {
        if (shuttingDown) return;

        const guardNow = guard.now();

        for (const profile of profiles.values()) {
            profile.tapsPerSecond = profile.currentWindowTaps;
            profile.currentWindowTaps = 0;

            if (profile.sockets.size > 0) {
                const live = profile.guard.meter.peek(guardNow);
                emitToProfile(profile, "userStats", {
                    taps: profile.taps,
                    tapsPerSecond: profile.tapsPerSecond,
                    visitTaps: profile.visitTaps,
                    combo: live.combo,
                    bestCombo: profile.bestCombo,
                    bestRate: profile.bestRate,
                    sessions: profile.sessions,
                    activeDays: profile.activeDays
                });
            }
        }

        for (const region of regions.values()) {
            region.tapsPerSecond = region.currentWindowTaps;
            region.currentWindowTaps = 0;
        }
    }

    function saveTick() {
        if (shuttingDown) return;

        if (saveDatabase()) {
            evictIdleProfiles();
        }
    }

    function sweepTick() {
        if (shuttingDown) return;

        guard.sweep();
        evictIdleProfiles();

        // Keep WAL file bounded on long-running deployments.
        if (!dbClosed && db.open) {
            try { db.pragma("wal_checkpoint(PASSIVE)"); } catch (_) { /* ignore */ }
        }
    }

    function leaderboardTick() {
        if (shuttingDown) return;

        const leaderboard = [...regions.values()]
            .sort((a, b) => b.taps - a.taps)
            .slice(0, 20)
            .map((region) => ({
                code: region.code,
                name: region.name,
                flag: region.flag,
                taps: region.taps,
                tapsPerSecond: region.tapsPerSecond
            }));

        io.emit("leaderboard", {
            global: { taps: globalTaps },
            regions: leaderboard
        });
    }

    const timers = {
        rate: setInterval(rateTick, options.rateTickMs || 1000),
        save: setInterval(saveTick, options.saveTickMs || 1000),
        leaderboard: setInterval(leaderboardTick, options.leaderboardTickMs || 500),
        sweep: setInterval(sweepTick, options.sweepTickMs || 60 * 1000)
    };

    for (const key of Object.keys(timers)) {
        if (timers[key] && typeof timers[key].unref === "function" && options.unrefTimers) {
            timers[key].unref();
        }
    }

    function clearTimers() {
        for (const key of Object.keys(timers)) {
            if (timers[key]) {
                clearInterval(timers[key]);
                timers[key] = null;
            }
        }
    }


    // ======================================================
    // GRACEFUL SHUTDOWN (idempotent)
    // ======================================================

    const shutdownController = createShutdownController({
        save: saveDatabase,
        checkpoint: () => db.pragma("wal_checkpoint(TRUNCATE)"),
        closeDatabase: () => {
            if (dbClosed || !db.open) return;
            db.close();
            dbClosed = true;
        },
        closeServers: (finish) => {
            try {
                io.close(() => {
                    try {
                        server.close(() => finish(0));
                    } catch (_) {
                        finish(0);
                    }
                });
            } catch (_) {
                finish(0);
            }
        },
        closeTimeoutMs: options.closeTimeoutMs || 3000,
        onComplete: (saved) => {
            if (saved) {
                log("Database saved.");
            } else {
                warn("Database save did not complete cleanly.");
            }
        },
        onError: (error) => {
            logError("Shutdown error:", error);
        },
        exit: exitFn
    });

    function shutdown() {
        if (shuttingDown) {
            return shutdownController.done;
        }
        shuttingDown = true;
        clearTimers();
        log("Saving database...");
        return shutdownController.run();
    }

    function start() {
        if (TRUST_PROXY === "cloudflare" && HOST !== "127.0.0.1" && HOST !== "::1") {
            warn(
                "WARNING: TRUST_PROXY=cloudflare but HOST is not loopback. " +
                "Anyone who can reach this port directly can spoof CF-Connecting-IP. " +
                "Set HOST=127.0.0.1 when using Cloudflare Tunnel."
            );
        }

        if (TRUST_PROXY === "cloudflare" && !ALLOWED_ORIGINS.length) {
            warn(
                "WARNING: TRUST_PROXY=cloudflare with empty ALLOWED_ORIGINS. " +
                "Set ALLOWED_ORIGINS to your public site origin(s) in production. " +
                "(Note: Origin checks restrict browser cross-site use, not non-browser scripts.)"
            );
        }

        return new Promise((resolve, reject) => {
            const listenOptions = { port: PORT };
            if (HOST) listenOptions.host = HOST;

            const onError = (err) => reject(err);
            server.once("error", onError);

            server.listen(listenOptions, () => {
                server.removeListener("error", onError);
                const addr = server.address();
                const boundPort = addr && typeof addr === "object" ? addr.port : PORT;

                log(`
========================================
 TAP CHARACTER SERVER
========================================

Port:
${boundPort}

Host:
${HOST || "all interfaces"}

Base path:
${BASE_PATH || "/"}

Database:
${DB_PATH}

Schema version:
${DB_SCHEMA_VERSION}

Global taps:
${globalTaps.toLocaleString()}

Loaded regions:
${regions.size}

Proxy trust mode:
${TRUST_PROXY}

========================================
                `);

                resolve({ port: boundPort, address: addr });
            });
        });
    }

    return {
        app,
        server,
        io,
        db,
        guard,
        profiles,
        regions,
        timers,
        saveDatabase,
        evictIdleProfiles,
        rateTick,
        saveTick,
        sweepTick,
        clearTimers,
        shutdown,
        start,
        get dbPath() { return DB_PATH; },
        get backupDir() { return BACKUP_DIR; },
        get dbClosed() { return dbClosed; },
        get shuttingDown() { return shuttingDown; },
        get globalTaps() { return globalTaps; }
    };
}


// ======================================================
// STANDALONE ENTRYPOINT
// ======================================================

if (require.main === module) {
    const instance = createAppServer({
        exit: (code) => process.exit(code)
    });

    process.on("SIGINT", () => instance.shutdown());
    process.on("SIGTERM", () => instance.shutdown());

    // A stray rejected promise must not take the whole game down.
    process.on("unhandledRejection", (reason) => {
        console.error("Unhandled rejection:", reason);
    });

    instance.start().catch((error) => {
        console.error("Failed to start server:", error);
        process.exit(1);
    });
}

module.exports = {
    createAppServer,
    safeParseStamps,
    writeConsistentBackup,
    pruneBackups,
    DB_SCHEMA_VERSION,
    SESSION_IDLE_MS
};
