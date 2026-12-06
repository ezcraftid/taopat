"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const basepath = require("../lib/basepath.js");
const { createAppServer } = require("../server.js");

const PUBLIC_DIR = path.join(__dirname, "..", "public");
const INDEX_HTML = path.join(PUBLIC_DIR, "index.html");
const MANIFEST_PATH = path.join(PUBLIC_DIR, "assets", "site.webmanifest");
const OG_PNG_PATH = path.join(PUBLIC_DIR, "assets", "og-image.png");

function httpGet(port, reqPath) {
    return new Promise((resolve, reject) => {
        http.get({ hostname: "127.0.0.1", port, path: reqPath }, (res) => {
            const chunks = [];
            res.on("data", (c) => chunks.push(c));
            res.on("end", () => resolve({
                status: res.statusCode,
                headers: res.headers,
                body: Buffer.concat(chunks).toString("utf8")
            }));
        }).on("error", reject);
    });
}

test("index.html has non-duplicated SEO, Open Graph, Twitter, icon, manifest, and factual JSON-LD metadata", () => {
    const html = fs.readFileSync(INDEX_HTML, "utf8");

    assert.strictEqual((html.match(/<title>/g) || []).length, 1, "exactly one <title>");
    assert.strictEqual((html.match(/name="description"/g) || []).length, 1, "exactly one description");
    assert.strictEqual((html.match(/rel="canonical"/g) || []).length, 1, "exactly one canonical");
    assert.strictEqual((html.match(/property="og:url"/g) || []).length, 1, "exactly one og:url");
    assert.strictEqual((html.match(/property="og:image"/g) || []).length, 1, "exactly one og:image");
    assert.strictEqual((html.match(/name="twitter:card"/g) || []).length, 1, "exactly one twitter:card");

    const canonical = html.match(/<link rel="canonical" href="([^"]+)">/);
    const ogUrl = html.match(/<meta property="og:url" content="([^"]+)">/);
    const ogImg = html.match(/<meta property="og:image" content="([^"]+)">/);
    const ogImgSec = html.match(/<meta property="og:image:secure_url" content="([^"]+)">/);
    const twImg = html.match(/<meta name="twitter:image" content="([^"]+)">/);

    assert.ok(canonical && canonical[1].startsWith("https://"), "canonical must be absolute HTTPS");
    assert.doesNotMatch(canonical[1], /REAL-PRODUCTION-DOMAIN|example\.com|localhost/i);
    assert.strictEqual(ogUrl[1], canonical[1], "og:url must match canonical");
    assert.strictEqual(ogImg[1], ogImgSec[1], "og:image:secure_url must match og:image");
    assert.strictEqual(twImg[1], ogImg[1], "twitter:image must match og:image");
    assert.doesNotMatch(html, /name="robots" content="[^"]*noindex/i, "home page must not be noindex");

    // Factual JSON-LD validation (no fabricated ratings/reviews/offers)
    const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(ldMatch, "JSON-LD block present");
    const ld = JSON.parse(ldMatch[1]);
    assert.strictEqual(ld["@type"], "WebApplication");
    assert.strictEqual(ld.name, "TaoPat");
    assert.strictEqual(ld.url, canonical[1]);
    assert.strictEqual(ld.image, ogImg[1]);
    assert.strictEqual(ld.aggregateRating, undefined);
    assert.strictEqual(ld.review, undefined);
});

test("site.webmanifest is valid JSON, brand-consistent, and resolves cleanly at root and subpath", () => {
    const raw = fs.readFileSync(MANIFEST_PATH, "utf8");
    const manifest = JSON.parse(raw);

    assert.strictEqual(manifest.name, "TaoPat");
    assert.strictEqual(manifest.short_name, "TaoPat");
    assert.strictEqual(manifest.theme_color, "#17110f");
    assert.strictEqual(manifest.background_color, "#17110f");
    assert.strictEqual(manifest.start_url, "../");
    assert.strictEqual(manifest.scope, "../");
    assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);

    const manifestDir = path.dirname(MANIFEST_PATH);
    for (const icon of manifest.icons) {
        assert.ok(icon.src.startsWith("./"), `manifest icon src must be relative: ${icon.src}`);
        assert.ok(fs.existsSync(path.join(manifestDir, icon.src)), `missing manifest icon: ${icon.src}`);
    }

    // Verify URL resolution at both root and /TaoPat/
    assert.strictEqual(new URL(manifest.start_url, "https://taopat.deni26.games/assets/site.webmanifest").href, "https://taopat.deni26.games/");
    assert.strictEqual(new URL(manifest.start_url, "https://deni26.games/TaoPat/assets/site.webmanifest").href, "https://deni26.games/TaoPat/");
    assert.strictEqual(new URL(manifest.icons[0].src, "https://deni26.games/TaoPat/assets/site.webmanifest").href, "https://deni26.games/TaoPat/assets/web-app-manifest-192x192.png");
});

test("og-image.png is a valid 1200x630 PNG and all referenced icons exist on disk", () => {
    const buf = fs.readFileSync(OG_PNG_PATH);
    // PNG magic bytes + IHDR width/height
    assert.deepStrictEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    assert.strictEqual(width, 1200);
    assert.strictEqual(height, 630);

    for (const rel of [
        "favicon.ico",
        "favicon.svg",
        "apple-touch-icon.png",
        "assets/favicon-96x96.png",
        "assets/web-app-manifest-192x192.png",
        "assets/web-app-manifest-512x512.png",
        "assets/site.webmanifest",
        "assets/og-image.png",
        "assets/og-image.svg"
    ]) {
        assert.ok(fs.existsSync(path.join(PUBLIC_DIR, rel)), `missing SEO/icon file: ${rel}`);
    }
});

test("normalizeOrigin rejects unsafe or non-http(s) origins", () => {
    assert.strictEqual(basepath.normalizeOrigin("https://taopat.deni26.games/"), "https://taopat.deni26.games");
    assert.strictEqual(basepath.normalizeOrigin("https://deni26.games/TaoPat"), "https://deni26.games");
    assert.strictEqual(basepath.normalizeOrigin("javascript:alert(1)"), "");
    assert.strictEqual(basepath.normalizeOrigin('https://bad.example/"<script>'), "");
    assert.strictEqual(basepath.normalizeOrigin(""), "");
});

test("server serves crawler-ready HTML, OG image, icons, manifest, robots.txt, and sitemap.xml on root and subpath", async () => {
    const dir1 = fs.mkdtempSync(path.join(os.tmpdir(), "taopat-seo-root-"));
    const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), "taopat-seo-sub-"));
    const rootSrv = createAppServer({
        port: 0,
        host: "127.0.0.1",
        basePath: "",
        publicOrigin: "https://taopat.deni26.games",
        dbPath: path.join(dir1, "tapgame.db"),
        silent: true,
        unrefTimers: true
    });
    const subSrv = createAppServer({
        port: 0,
        host: "127.0.0.1",
        basePath: "/TaoPat",
        publicOrigin: "https://deni26.games",
        dbPath: path.join(dir2, "tapgame.db"),
        silent: true,
        unrefTimers: true
    });

    try {
        const { port: pRoot } = await rootSrv.start();
        const { port: pSub } = await subSrv.start();

        // Root checks
        const rootHtml = await httpGet(pRoot, "/");
        assert.strictEqual(rootHtml.status, 200);
        assert.match(rootHtml.body, /<link rel="canonical" href="https:\/\/taopat\.deni26\.games\/">/);
        assert.match(rootHtml.body, /<meta property="og:image" content="https:\/\/taopat\.deni26\.games\/assets\/og-image\.png">/);

        const ogRoot = await httpGet(pRoot, "/assets/og-image.png");
        assert.strictEqual(ogRoot.status, 200);
        assert.match(ogRoot.headers["content-type"], /^image\/png/i);

        const manifestRoot = await httpGet(pRoot, "/assets/site.webmanifest");
        assert.strictEqual(manifestRoot.status, 200);
        assert.match(manifestRoot.headers["content-type"], /application\/manifest\+json/i);

        const favIco = await httpGet(pRoot, "/favicon.ico");
        const favSvg = await httpGet(pRoot, "/favicon.svg");
        const appleIcon = await httpGet(pRoot, "/apple-touch-icon.png");
        assert.strictEqual(favIco.status, 200);
        assert.strictEqual(favSvg.status, 200);
        assert.match(favSvg.headers["content-type"], /image\/svg\+xml/i);
        assert.strictEqual(appleIcon.status, 200);
        assert.match(appleIcon.headers["content-type"], /image\/png/i);

        const robotsRoot = await httpGet(pRoot, "/robots.txt");
        assert.strictEqual(robotsRoot.status, 200);
        assert.match(robotsRoot.body, /Allow: \//);
        assert.match(robotsRoot.body, /Disallow: \/api\//);
        assert.doesNotMatch(robotsRoot.body, /Disallow: \/assets\//);
        assert.match(robotsRoot.body, /Sitemap: https:\/\/taopat\.deni26\.games\/sitemap\.xml/);

        const sitemapRoot = await httpGet(pRoot, "/sitemap.xml");
        assert.strictEqual(sitemapRoot.status, 200);
        assert.match(sitemapRoot.headers["content-type"], /application\/xml/i);
        assert.match(sitemapRoot.body, /<loc>https:\/\/taopat\.deni26\.games\/<\/loc>/);

        const apiStatus = await httpGet(pRoot, "/api/status");
        const healthz = await httpGet(pRoot, "/healthz");
        assert.strictEqual(apiStatus.headers["x-robots-tag"], "noindex, nofollow");
        assert.strictEqual(healthz.headers["x-robots-tag"], "noindex, nofollow");

        // Subpath (/TaoPat) checks
        const subHtml = await httpGet(pSub, "/TaoPat/");
        assert.strictEqual(subHtml.status, 200);
        assert.match(subHtml.body, /<base href="\/TaoPat\/">/);
        assert.match(subHtml.body, /<link rel="canonical" href="https:\/\/deni26\.games\/TaoPat\/">/);
        assert.match(subHtml.body, /<meta property="og:url" content="https:\/\/deni26\.games\/TaoPat\/">/);
        assert.match(subHtml.body, /<meta property="og:image" content="https:\/\/deni26\.games\/TaoPat\/assets\/og-image\.png">/);

        const ogSub = await httpGet(pSub, "/TaoPat/assets/og-image.png");
        assert.strictEqual(ogSub.status, 200);
        assert.match(ogSub.headers["content-type"], /^image\/png/i);

        const robotsSub = await httpGet(pSub, "/TaoPat/robots.txt");
        assert.strictEqual(robotsSub.status, 200);
        assert.match(robotsSub.body, /Allow: \/TaoPat\//);
        assert.match(robotsSub.body, /Sitemap: https:\/\/deni26\.games\/TaoPat\/sitemap\.xml/);

        const sitemapSub = await httpGet(pSub, "/TaoPat/sitemap.xml");
        assert.strictEqual(sitemapSub.status, 200);
        assert.match(sitemapSub.body, /<loc>https:\/\/deni26\.games\/TaoPat\/<\/loc>/);
    } finally {
        await Promise.all([rootSrv.shutdown(), subSrv.shutdown()]);
        fs.rmSync(dir1, { recursive: true, force: true });
        fs.rmSync(dir2, { recursive: true, force: true });
    }
});
