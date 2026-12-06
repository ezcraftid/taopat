// public/js/app.js
//
// Everything lives inside one closure: `socket`, the tap buffer and the counters
// are not reachable from the DevTools console, and pats only count from real
// (isTrusted) user input. The real security boundary is server-side
// (server.js + lib/guard.js), which treats every client number as untrusted.
(() => {
"use strict";

// ======================================================
// CLIENT IDENTITY (pseudonymous, persisted in first-party localStorage)
// ======================================================

const CLIENT_ID_KEY = "tao-client-id-v1";

function getClientId() {
    if (!window.TaoCore) return undefined;

    let id = null;
    try { id = localStorage.getItem(CLIENT_ID_KEY); } catch (_) { /* ignore */ }

    if (!TaoCore.isValidClientId(id)) {
        id = TaoCore.generateClientId();
        try { localStorage.setItem(CLIENT_ID_KEY, id); } catch (_) { /* ignore */ }
    }
    return id;
}

const socket = io({
    path: window.TaoCore ? TaoCore.appUrl("/socket.io/") : "/socket.io/",
    auth: {
        clientId: getClientId()
    }
});

// ======================================================
// STATE
// ======================================================

const BATCH_INTERVAL_MS = (window.TaoCore && window.TaoCore.BATCH_INTERVAL_MS) || 250;
const MAX_TAPS_PER_BATCH = (window.TaoCore && window.TaoCore.MAX_TAPS_PER_BATCH) || 6;
const MAX_BUFFERED_TAPS = 300;

let confirmedTaps = 0;      // Server-authoritative lifetime pats
let localTapBuffer = 0;     // Unsent local taps waiting to be sent
let inFlightTaps = 0;       // Sent in a batch awaiting server ack
let queueSaturated = false; // True when localTapBuffer hit MAX_BUFFERED_TAPS
let userTPS = 0;

let lastBatchSentAt = -Infinity;
let flushTimer = null;

let currentRegion = null;
let lastRegions = [];
let topCode = null;

let prevGlobalTaps = null;
let prevGlobalAt = 0;
let globalTPS = 0;

const NO_FLAG_CODES = new Set(["XX", "ZZ", "UN"]);
const rowMap = new Map();

const compactFormat = new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1
});

// ======================================================
// ELEMENTS
// ======================================================

const characterElement = document.getElementById("character");
const characterStage = document.getElementById("characterStage");
const statusElement = document.querySelector(".status");
const userTapsElement = document.getElementById("userTaps");
const userTPSElement = document.getElementById("userTPS");
const pendingQueueElement = document.getElementById("pendingQueue");

const connectionText = document.getElementById("connectionText");

const boardElement = document.getElementById("board");
const boardToggle = document.getElementById("boardToggle");
const topFlagElement = document.getElementById("topFlag");
const topTapsElement = document.getElementById("topTaps");
const myRegionElement = document.getElementById("myRegion");
const myRegionFlagElement = document.getElementById("myRegionFlag");
const regionTapsElement = document.getElementById("regionTaps");
const regionTPSElement = document.getElementById("regionTPS");
const globalTapsElement = document.getElementById("globalTaps");
const globalTPSElement = document.getElementById("globalTPS");
const leaderboardElement = document.getElementById("leaderboard");

// ======================================================
// HELPERS
// ======================================================

const GLOBE = '<svg class="icon"><use href="#i-globe"></use></svg>';

function formatCompact(value) {
    return value < 10000
        ? value.toLocaleString()
        : compactFormat.format(value);
}

function isCountryCode(code) {
    return /^[A-Za-z]{2}$/.test(code || "") &&
        !NO_FLAG_CODES.has(String(code).toUpperCase());
}

function setFlag(element, code, fallbackEmoji) {
    element.replaceChildren();

    if (!isCountryCode(code)) {
        element.innerHTML = GLOBE;
        return;
    }

    const lower = String(code).toLowerCase();
    const img = document.createElement("img");

    img.className = "flag-img";
    img.alt = String(code).toUpperCase();
    img.width = 28;
    img.height = 20;
    img.src = `https://flagcdn.com/w40/${lower}.png`;
    img.srcset = `https://flagcdn.com/w80/${lower}.png 2x`;

    img.addEventListener("error", () => {
        element.textContent = fallbackEmoji || String(code).toUpperCase();
    }, { once: true });

    element.appendChild(img);
}

function displayedTotal() {
    return confirmedTaps + localTapBuffer + inFlightTaps;
}

function renderTally() {
    const pending = localTapBuffer + inFlightTaps;
    const shown = displayedTotal();

    userTapsElement.textContent = shown.toLocaleString();
    userTapsElement.dataset.confirmed = String(confirmedTaps);

    if (pendingQueueElement) {
        if (!socket.connected && pending > 0) {
            pendingQueueElement.hidden = false;
            pendingQueueElement.dataset.state = queueSaturated ? "full" : "offline";
            pendingQueueElement.textContent = queueSaturated
                ? `+${pending.toLocaleString()} queued · offline (limit reached)`
                : `+${pending.toLocaleString()} queued · offline`;
        } else if (pending >= MAX_TAPS_PER_BATCH) {
            pendingQueueElement.hidden = false;
            pendingQueueElement.dataset.state = "syncing";
            pendingQueueElement.textContent = `+${pending.toLocaleString()} syncing`;
        } else {
            pendingQueueElement.hidden = true;
            pendingQueueElement.dataset.state = "idle";
        }
    }
}

function scheduleFlush() {
    if (flushTimer || localTapBuffer <= 0 || !socket.connected) return;

    const elapsed = performance.now() - lastBatchSentAt;
    const delay = elapsed >= BATCH_INTERVAL_MS ? 0 : Math.ceil(BATCH_INTERVAL_MS - elapsed);

    if (delay === 0) {
        flushBatch();
    } else {
        flushTimer = setTimeout(() => {
            flushTimer = null;
            flushBatch();
        }, delay);
    }
}

function flushBatch() {
    if (localTapBuffer <= 0 || !socket.connected) return;

    const amount = Math.min(localTapBuffer, MAX_TAPS_PER_BATCH);
    localTapBuffer -= amount;
    if (localTapBuffer < MAX_BUFFERED_TAPS) {
        queueSaturated = false;
    }
    inFlightTaps += amount;
    lastBatchSentAt = performance.now();
    renderTally();

    socket.emit("tapBatch", amount, (res) => {
        inFlightTaps = Math.max(0, inFlightTaps - amount);

        if (res && typeof res === "object" && typeof res.taps === "number") {
            confirmedTaps = res.taps;
            if (window.TaoGame && typeof window.TaoGame.onServerSync === "function") {
                window.TaoGame.onServerSync(res);
            }
        }

        renderTally();

        if (localTapBuffer > 0 && socket.connected) {
            scheduleFlush();
        }
    });

    if (localTapBuffer > 0) {
        scheduleFlush();
    }
}

// ======================================================
// TAP (only clicks/touches ON THE CHARACTER)
// ======================================================

function tap() {
    if (localTapBuffer < MAX_BUFFERED_TAPS) {
        localTapBuffer += 1;
        queueSaturated = false;
    } else {
        queueSaturated = true;
    }

    renderTally();
    document.body.classList.add("has-tapped");

    if (window.TaoFX) {
        TaoFX.onTap(displayedTotal());
    }

    scheduleFlush();
}

const activePointers = new Set();

function syncPressedState() {
    if (characterStage) {
        characterStage.classList.toggle("is-pressed", activePointers.size > 0);
    }
}

characterElement.addEventListener("pointerdown", (event) => {
    if (!event.isTrusted) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    activePointers.add(event.pointerId);
    syncPressedState();
    tap();
});

const releasePointer = (event) => {
    if (activePointers.delete(event.pointerId)) {
        syncPressedState();
    }
};
characterElement.addEventListener("pointerup", releasePointer);
characterElement.addEventListener("pointercancel", releasePointer);
characterElement.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse") releasePointer(event);
});

characterElement.addEventListener("keydown", (event) => {
    if (!event.isTrusted || event.repeat) return;
    if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        if (characterStage) characterStage.classList.add("is-pressed");
        tap();
    }
});

characterElement.addEventListener("keyup", (event) => {
    if (event.key === " " || event.key === "Enter") {
        if (characterStage && activePointers.size === 0) {
            characterStage.classList.remove("is-pressed");
        }
    }
});

characterElement.addEventListener("contextmenu", (event) => event.preventDefault());

window.addEventListener("pagehide", () => {
    clearTimeout(flushTimer);
    flushTimer = null;
});

// ======================================================
// CONNECTION
// ======================================================

socket.on("connect", () => {
    connectionText.textContent = "Live";
    statusElement.dataset.state = "live";

    if (window.TaoFX) {
        TaoFX.onConnect();
    }

    renderTally();
    if (localTapBuffer > 0) {
        scheduleFlush();
    }
});

socket.on("disconnect", () => {
    // Any in-flight batch whose ack never returned goes back into the bounded
    // queue until reconnect (reconciled authoritatively on initialState).
    if (inFlightTaps > 0) {
        localTapBuffer = Math.min(MAX_BUFFERED_TAPS, localTapBuffer + inFlightTaps);
        inFlightTaps = 0;
    }

    clearTimeout(flushTimer);
    flushTimer = null;

    connectionText.textContent = "Offline";
    statusElement.dataset.state = "offline";
    renderTally();

    if (window.TaoFX) {
        TaoFX.onDisconnect();
    }
});

socket.on("connect_error", (err) => {
    connectionText.textContent = "Offline";
    statusElement.dataset.state = "offline";
    renderTally();

    if (err && err.message === "banned") {
        socket.disconnect();
    }
});

// ======================================================
// INITIAL STATE
// ======================================================

socket.on("initialState", (data) => {
    currentRegion = data.region.code;

    myRegionElement.textContent = data.region.name;
    setFlag(myRegionFlagElement, data.region.code, data.region.flag);

    regionTapsElement.textContent = formatCompact(data.region.taps);
    globalTapsElement.textContent = data.global.taps.toLocaleString();

    if (data.user) {
        if (data.user.clientId && window.TaoCore && !data.user.clientIdValid) {
            try { localStorage.setItem(CLIENT_ID_KEY, data.user.clientId); } catch (_) { /* ignore */ }
        }

        confirmedTaps = Number(data.user.taps) || 0;
        renderTally();

        if (window.TaoGame && typeof window.TaoGame.onServerState === "function") {
            window.TaoGame.onServerState(data.user);
        }
    }

    if (localTapBuffer > 0 && socket.connected) {
        scheduleFlush();
    }
});

// ======================================================
// USER STATS
// ======================================================

socket.on("userStats", (data) => {
    if (typeof data.taps === "number") {
        // Authoritative reconciliation: when no local taps are in flight, adopt
        // exact server count so rejected/throttled batches never cause permanent drift.
        confirmedTaps = data.taps;
    }
    userTPS = Number(data.tapsPerSecond) || 0;

    renderTally();
    userTPSElement.textContent = userTPS.toLocaleString();

    if (window.TaoGame && typeof window.TaoGame.onServerSync === "function") {
        window.TaoGame.onServerSync(data);
    }
});

socket.on("stampsAccepted", (ids) => {
    if (window.TaoGame && typeof window.TaoGame.onServerStamps === "function") {
        window.TaoGame.onServerStamps(ids);
    }
});

// ======================================================
// LEADERBOARD
// ======================================================

socket.on("leaderboard", (data) => {
    lastRegions = data.regions;

    const now = performance.now();
    globalTapsElement.textContent = data.global.taps.toLocaleString();

    if (prevGlobalTaps !== null && now > prevGlobalAt) {
        const rate = (data.global.taps - prevGlobalTaps) / ((now - prevGlobalAt) / 1000);
        globalTPS = globalTPS * 0.6 + Math.max(rate, 0) * 0.4;
    }

    prevGlobalTaps = data.global.taps;
    prevGlobalAt = now;

    if (globalTPS >= 0.5) {
        globalTPSElement.textContent = `${(Math.round(globalTPS * 10) / 10).toLocaleString()} pats/s`;
        globalTPSElement.hidden = false;
    } else {
        globalTPSElement.hidden = true;
    }

    const top = data.regions[0];
    if (top) {
        topTapsElement.textContent = formatCompact(top.taps);

        if (topCode !== top.code) {
            topCode = top.code;
            setFlag(topFlagElement, top.code, top.flag);
        }
    }

    const mine = data.regions.find((item) => item.code === currentRegion);
    if (mine) {
        regionTapsElement.textContent = formatCompact(mine.taps);
        regionTPSElement.textContent = mine.tapsPerSecond.toLocaleString();
    }

    if (isBoardOpen()) {
        renderLeaderboard(lastRegions);
    }
});

// ======================================================
// LEADERBOARD ROWS
// ======================================================

function createRow() {
    const row = document.createElement("div");

    row.className = "lb-row";
    row.innerHTML =
        '<span class="lb-rank"></span>' +
        '<span class="lb-flag"></span>' +
        '<span class="lb-name"></span>' +
        '<span class="lb-pps" hidden></span>' +
        '<strong class="lb-taps"></strong>';

    return row;
}

function updateRow(row, region, index) {
    row.querySelector(".lb-rank").textContent = String(index + 1).padStart(2, "0");
    row.querySelector(".lb-name").textContent = region.name;
    row.querySelector(".lb-taps").textContent = region.taps.toLocaleString();

    const pps = row.querySelector(".lb-pps");
    if (region.tapsPerSecond > 0) {
        pps.textContent = `${region.tapsPerSecond.toLocaleString()} pats/s`;
        pps.hidden = false;
    } else {
        pps.hidden = true;
    }

    row.classList.toggle("is-mine", region.code === currentRegion);
}

function renderLeaderboard(regions) {
    if (!regions.length) {
        rowMap.clear();
        leaderboardElement.innerHTML = '<div class="loading">No data yet.</div>';
        return;
    }

    const fragment = document.createDocumentFragment();
    const seen = new Set();

    regions.forEach((region, index) => {
        let row = rowMap.get(region.code);

        if (!row) {
            row = createRow();
            setFlag(row.querySelector(".lb-flag"), region.code, region.flag);
            rowMap.set(region.code, row);
        }

        updateRow(row, region, index);
        seen.add(region.code);
        fragment.appendChild(row);
    });

    for (const code of [...rowMap.keys()]) {
        if (!seen.has(code)) {
            rowMap.get(code).remove();
            rowMap.delete(code);
        }
    }

    leaderboardElement.replaceChildren(fragment);
}

// ======================================================
// LEADERBOARD BAR OPEN / CLOSE
// ======================================================

function isBoardOpen() {
    return boardElement.dataset.open === "true";
}

function setBoardOpen(open) {
    boardElement.dataset.open = String(open);
    boardToggle.setAttribute("aria-expanded", String(open));

    if (open) {
        renderLeaderboard(lastRegions);
    }
}

boardToggle.addEventListener("click", (event) => {
    setBoardOpen(!isBoardOpen());
    event.currentTarget.blur();
});

window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isBoardOpen()) {
        setBoardOpen(false);
    }
});

window.TaoBoard = Object.freeze({
    open: () => setBoardOpen(true),
    close: () => setBoardOpen(false),
    toggle: () => setBoardOpen(!isBoardOpen())
});

})();
