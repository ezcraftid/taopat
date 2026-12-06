// lib/basepath.js
// Server-side helpers for deployments under a URL prefix (e.g. /TaoPat).
// Pure and dependency-free (apart from tao-core), so every rule here is
// unit-tested without a running server.
//
// The configured BASE_PATH is authoritative. Forwarding headers are untrusted:
// X-Forwarded-Prefix is only accepted when it normalizes to an explicit
// allowlist entry, never reflected verbatim into generated URLs.
"use strict";

const core = require("../public/js/tao-core.js");

const normalizeBasePath = core.normalizeBasePath;
const withBase = core.withBase;
const stripBase = core.stripBase;

// Returns a validated prefix from X-Forwarded-Prefix, or "".
// Multiple header values are rejected (a proxy that appends cannot be trusted
// to describe a single prefix), and anything outside the allowlist is ignored.
function safeForwardedPrefix(headers, allowlist) {
    if (!headers) return "";

    const raw = headers["x-forwarded-prefix"];
    if (typeof raw !== "string" || raw === "") return "";
    if (raw.indexOf(",") !== -1) return "";
    if (raw.slice(0, 2) === "//") return "";

    const normalized = normalizeBasePath(raw);
    if (!normalized) return "";

    const allowed = (allowlist || []).map(normalizeBasePath).filter(Boolean);
    return allowed.indexOf(normalized) !== -1 ? normalized : "";
}

// The base path a request should generate URLs with. The configured value wins;
// a forwarded prefix is considered only when no base is configured, proxy trust
// is enabled, and the value matches the allowlist.
function requestBasePath(configuredBase, headers, trustMode, allowlist) {
    const configured = normalizeBasePath(configuredBase);
    if (configured) return configured;

    const mode = typeof trustMode === "string" ? trustMode.toLowerCase() : "";
    if (!mode || mode === "off" || mode === "none") return "";

    return safeForwardedPrefix(headers, allowlist);
}

const DEFAULT_PUBLIC_ORIGIN = "https://taopat.deni26.games";

function normalizeOrigin(value) {
    if (typeof value !== "string") return "";
    const trimmed = value.trim();
    if (!trimmed || /[\u0000-\u001f\u007f"'<>\\\s]/.test(trimmed)) return "";
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
        return parsed.origin;
    } catch (_) {
        return "";
    }
}

function canonicalPublicUrl(publicOrigin, basePath, route) {
    const origin = normalizeOrigin(publicOrigin) || DEFAULT_PUBLIC_ORIGIN;
    const pathPart = withBase(basePath, route || "/");
    return origin + pathPart;
}

// Injects the deployment prefix and canonical/social absolute URLs into the
// initial HTML response so crawlers receive accurate metadata without JS.
// normalizeBasePath and normalizeOrigin reject quotes/angle brackets, keeping
// attribute values safe.
function renderIndexHtml(html, basePath, publicOrigin) {
    const base = normalizeBasePath(basePath);
    const canonical = canonicalPublicUrl(publicOrigin, base, "/");
    const ogImage = canonicalPublicUrl(publicOrigin, base, "/assets/og-image.png");

    let out = String(html).replace(
        'name="app-base-path" content=""',
        `name="app-base-path" content="${base}"`
    );

    if (canonical !== DEFAULT_PUBLIC_ORIGIN + "/") {
        out = out.split(DEFAULT_PUBLIC_ORIGIN + "/assets/og-image.png").join(ogImage);
        out = out.split(DEFAULT_PUBLIC_ORIGIN + "/").join(canonical);
    }

    if (base) {
        out = out.replace("<head>", `<head>\n    <base href="${base}/">`);
    }

    return out;
}

function renderRobotsTxt(publicOrigin, basePath) {
    const base = normalizeBasePath(basePath);
    const sitemapUrl = canonicalPublicUrl(publicOrigin, base, "/sitemap.xml");
    const allowRoot = base ? base + "/" : "/";
    const apiPrefix = withBase(base, "/api/");
    const socketPrefix = withBase(base, "/socket.io/");
    const healthPath = withBase(base, "/healthz");

    return [
        "User-agent: *",
        `Allow: ${allowRoot}`,
        `Disallow: ${apiPrefix}`,
        `Disallow: ${socketPrefix}`,
        `Disallow: ${healthPath}`,
        "",
        `Sitemap: ${sitemapUrl}`,
        ""
    ].join("\n");
}

function renderSitemapXml(publicOrigin, basePath) {
    const canonical = canonicalPublicUrl(publicOrigin, basePath, "/");
    return [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        "  <url>",
        `    <loc>${canonical}</loc>`,
        "  </url>",
        "</urlset>",
        ""
    ].join("\n");
}

// Returns the canonical redirect target ("/TaoPat/" + optional query) when a
// browser hits the bare prefix without a trailing slash ("/TaoPat"), or null.
function redirectBareBase(basePath, url) {
    const base = normalizeBasePath(basePath);
    if (!base || typeof url !== "string" || url === "") return null;

    const queryIndex = url.indexOf("?");
    const pathname = queryIndex === -1 ? url : url.slice(0, queryIndex);
    const search = queryIndex === -1 ? "" : url.slice(queryIndex);

    return pathname === base ? base + "/" + search : null;
}

module.exports = {
    DEFAULT_PUBLIC_ORIGIN,
    normalizeBasePath,
    normalizeOrigin,
    canonicalPublicUrl,
    withBase,
    stripBase,
    safeForwardedPrefix,
    requestBasePath,
    renderIndexHtml,
    renderRobotsTxt,
    renderSitemapXml,
    redirectBareBase
};
