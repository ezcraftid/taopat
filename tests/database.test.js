"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Database = require("better-sqlite3");
const {
    createAppServer,
    safeParseStamps,
    writeConsistentBackup,
    DB_SCHEMA_VERSION
} = require("../server.js");

function makeTempDir(prefix) {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("safeParseStamps handles valid, corrupt, and prototype-polluting JSON safely", () => {
    assert.deepStrictEqual(safeParseStamps(""), {});
    assert.deepStrictEqual(safeParseStamps(null), {});
    assert.deepStrictEqual(safeParseStamps("{not-json"), {});
    assert.deepStrictEqual(safeParseStamps("[1,2,3]"), {});
    assert.deepStrictEqual(
        safeParseStamps('{"pats-1":1700000000000,"bad":"str","neg":-5,"nan":null,"__proto__":123,"constructor":456}'),
        { "pats-1": 1700000000000 }
    );
    const parsed = safeParseStamps('{"__proto__":123}');
    assert.strictEqual(Object.prototype.hasOwnProperty.call(parsed, "__proto__"), false);
});

test("migration from legacy v1 schema preserves existing data, writes backup, and updates user_version", async () => {
    const dir = makeTempDir("taopat-mig-");
    const dbPath = path.join(dir, "tapgame.db");
    const backupDir = path.join(dir, "backups");

    try {
        // Create legacy v1 DB with only original 5 columns on users
        const legacy = new Database(dbPath);
        legacy.exec(`
            CREATE TABLE global_stats (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                total_taps INTEGER NOT NULL DEFAULT 0,
                updated_at INTEGER NOT NULL
            );
            CREATE TABLE regions (
                country_code TEXT PRIMARY KEY,
                country_name TEXT NOT NULL,
                flag TEXT NOT NULL,
                total_taps INTEGER NOT NULL DEFAULT 0,
                updated_at INTEGER NOT NULL
            );
            CREATE TABLE users (
                user_id TEXT PRIMARY KEY,
                region_code TEXT NOT NULL,
                total_taps INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
        `);
        legacy.prepare("INSERT INTO global_stats VALUES (1, 1234, 1000)").run();
        legacy.prepare("INSERT INTO regions VALUES ('ID', 'Indonesia', '🇮🇩', 1234, 1000)").run();
        legacy.prepare("INSERT INTO users VALUES ('11111111-1111-4111-8111-111111111111', 'ID', 500, 900, 1000)").run();
        legacy.pragma("user_version = 1");
        legacy.close();

        const srv = createAppServer({
            port: 0,
            host: "127.0.0.1",
            basePath: "",
            dbPath,
            backupDir,
            silent: true,
            unrefTimers: true
        });

        try {
            assert.strictEqual(srv.globalTaps, 1234);
            assert.strictEqual(srv.db.pragma("user_version", { simple: true }), DB_SCHEMA_VERSION);

            const cols = srv.db.prepare("PRAGMA table_info(users)").all().map((c) => c.name);
            for (const expected of ["best_combo", "best_rate", "sessions", "stamps", "active_days", "last_active_day", "last_seen_at"]) {
                assert.ok(cols.includes(expected), `missing migrated column: ${expected}`);
            }

            const row = srv.db.prepare("SELECT * FROM users WHERE user_id = ?")
                .get("11111111-1111-4111-8111-111111111111");
            assert.strictEqual(row.total_taps, 500);
            assert.strictEqual(row.region_code, "ID");
            assert.strictEqual(row.stamps, "{}");

            // Pre-migration backup should exist and be a valid SQLite file
            const backups = fs.readdirSync(backupDir).filter((f) => /^tapgame-.*\.db$/.test(f));
            assert.strictEqual(backups.length, 1);
            const backupDb = new Database(path.join(backupDir, backups[0]), { readonly: true });
            const backupRow = backupDb.prepare("SELECT total_taps FROM users WHERE user_id = ?")
                .get("11111111-1111-4111-8111-111111111111");
            backupDb.close();
            assert.strictEqual(backupRow.total_taps, 500);
        } finally {
            await srv.shutdown();
        }
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("restart persistence, corrupt stamps recovery, idempotent shutdown, and no writes after close", async () => {
    const dir = makeTempDir("taopat-persist-");
    const dbPath = path.join(dir, "tapgame.db");
    const clientId = "22222222-2222-4222-8222-222222222222";

    try {
        // First server run: seed data and save
        const srv1 = createAppServer({
            port: 0,
            host: "127.0.0.1",
            basePath: "",
            dbPath,
            silent: true,
            unrefTimers: true
        });

        srv1.db.prepare(`
            INSERT INTO users (
                user_id, region_code, total_taps, created_at, updated_at,
                best_combo, best_rate, sessions, stamps, active_days, last_active_day, last_seen_at
            ) VALUES (?, 'ID', 150, 1000, 2000, 25, 10, 3, '{"pats-1":1000,"pats-100":1500}', 2, 100, 2000)
        `).run(clientId);
        srv1.db.prepare("INSERT INTO users (user_id, region_code, total_taps, created_at, updated_at, stamps) VALUES (?, 'LOCAL', 10, 1000, 2000, '{corrupt')")
            .run("33333333-3333-4333-8333-333333333333");

        // Double shutdown must be idempotent
        const p1 = srv1.shutdown();
        const p2 = srv1.shutdown();
        assert.strictEqual(p1, p2);
        await p1;

        assert.strictEqual(srv1.dbClosed, true);
        // Timers / manual save calls after close must be no-ops and never throw
        assert.strictEqual(srv1.saveDatabase(), false);
        assert.doesNotThrow(() => srv1.saveTick());
        assert.doesNotThrow(() => srv1.sweepTick());
        assert.doesNotThrow(() => srv1.rateTick());

        // Second server run: verify persisted data and backup/restore roundtrip
        const srv2 = createAppServer({
            port: 0,
            host: "127.0.0.1",
            basePath: "",
            dbPath,
            silent: true,
            unrefTimers: true
        });

        try {
            const row = srv2.db.prepare("SELECT total_taps, best_combo, sessions, stamps FROM users WHERE user_id = ?").get(clientId);
            assert.strictEqual(row.total_taps, 150);
            assert.strictEqual(row.best_combo, 25);
            assert.strictEqual(row.sessions, 3);
            assert.deepStrictEqual(safeParseStamps(row.stamps), { "pats-1": 1000, "pats-100": 1500 });

            const corruptRow = srv2.db.prepare("SELECT stamps FROM users WHERE user_id = ?")
                .get("33333333-3333-4333-8333-333333333333");
            assert.deepStrictEqual(safeParseStamps(corruptRow.stamps), {});

            // Consistent online backup + retention pruning (keep=2)
            const backupDir = path.join(dir, "backups");
            const b1 = writeConsistentBackup(srv2.db, backupDir, 2);
            const b2 = writeConsistentBackup(srv2.db, backupDir, 2);
            const b3 = writeConsistentBackup(srv2.db, backupDir, 2);
            assert.ok(fs.existsSync(b3));
            const remaining = fs.readdirSync(backupDir).filter((f) => /^tapgame-.*\.db$/.test(f));
            assert.ok(remaining.length <= 2, `expected retention <= 2, got ${remaining.length}`);
            void b1;
            void b2;

            // Restore test: open backup directly and verify row exists
            const restored = new Database(b3, { readonly: true });
            const restoredRow = restored.prepare("SELECT total_taps, stamps FROM users WHERE user_id = ?").get(clientId);
            restored.close();
            assert.strictEqual(restoredRow.total_taps, 150);
            assert.deepStrictEqual(safeParseStamps(restoredRow.stamps), { "pats-1": 1000, "pats-100": 1500 });
        } finally {
            await srv2.shutdown();
        }
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
