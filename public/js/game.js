// public/js/game.js
// Client game presentation layer: combo meter & tier progress, Stamp Collection
// Book (with category/completion filters, rarity motifs, next-stamp preview),
// stamp toast queue, and accessible modal focus management.
// Server remains authoritative for all totals, bests, sessions, days, and stamps.
(() => {
    "use strict";

    const STORE_KEY = "taopat-stats-v1";
    const CORE = window.TaoCore;
    const COMBO_GAP_MS = (CORE && CORE.COMBO_GAP_MS) || 1200;
    const RATE_WINDOW_MS = (CORE && CORE.RATE_WINDOW_MS) || 1000;
    const MIN_COMBO_SHOWN = 3;
    const MAX_QUEUED_STAMPS = 4;

    const CATEGORY_LABEL = {
        milestone: "Milestone",
        combo: "Combo",
        speed: "Speed",
        session: "Session",
        dedication: "Dedication"
    };
    const CATEGORY_ICON = {
        milestone: "#i-cat-milestone",
        combo: "#i-cat-combo",
        speed: "#i-cat-speed",
        session: "#i-cat-session",
        dedication: "#i-cat-dedication"
    };
    const RARITY_LABEL = {
        common: "Common",
        uncommon: "Uncommon",
        rare: "Rare",
        epic: "Epic",
        legendary: "Legendary"
    };
    const CELEBRATION_RARITIES = new Set(["rare", "epic", "legendary"]);

    const ACHIEVEMENTS = CORE && CORE.ACHIEVEMENTS
        ? CORE.ACHIEVEMENTS.map((a) => Object.assign({
            label: CATEGORY_LABEL[a.category] || "Stamp",
            rarity: a.rarity || "common"
        }, a))
        : [];

    const $ = (id) => document.getElementById(id);
    const els = {
        combo: $("combo"),
        comboCount: $("comboCount"),
        comboBar: $("comboBar"),
        comboTierMeta: $("comboTierMeta"),
        comboTierBar: $("comboTierBar"),
        stamp: $("stamp"),
        stampLabel: $("stampLabel"),
        stampRarity: $("stampRarity"),
        stampTitle: $("stampTitle"),
        recordBtn: $("recordBtn"),
        collectionBtn: $("collectionBtn"),
        quickStampCount: $("quickStampCount"),
        nextGoalCue: $("nextGoalCue"),
        nextGoalTitle: $("nextGoalTitle"),
        nextGoalFill: $("nextGoalFill"),
        nextGoalMeta: $("nextGoalMeta"),
        record: $("record"),
        recordScrim: $("recordScrim"),
        recordClose: $("recordClose"),
        recordStats: $("recordStats"),
        recordStamps: $("recordStamps"),
        stampCount: $("stampCount"),
        collectionBar: $("collectionBar"),
        nextStampsSection: $("nextStampsSection"),
        nextStampsList: $("nextStampsList"),
        stampStateTabs: $("stampStateTabs"),
        stampCategoryFilters: $("stampCategoryFilters"),
        userTaps: $("userTaps")
    };

    const REQUIRED = ["combo", "comboCount", "comboBar", "stamp", "stampLabel", "stampTitle",
        "recordBtn", "record", "recordScrim", "recordClose", "recordStats", "recordStamps"];

    if (REQUIRED.some((key) => !els[key])) {
        window.TaoGame = {
            onTap: () => ({ combo: 0, tier: 0, tierUp: false, rate: 0 }),
            onServerState() {},
            onServerSync() {},
            onServerStamps() {}
        };
        return;
    }

    function isReducedMotion() {
        if (window.TaoFX && typeof window.TaoFX.isReducedMotion === "function") {
            return window.TaoFX.isReducedMotion();
        }
        return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    }

    // ------------------------------------------------------
    // LOCAL DISPLAY CACHE (never treated as authority; server always wins)
    // ------------------------------------------------------
    function defaultState() {
        return {
            v: 1,
            firstSeen: Date.now(),
            sessions: 0,
            activeDays: 0,
            bestCombo: 0,
            bestRate: 0,
            lastTotal: 0,
            unlocked: {}
        };
    }

    function sanitizeNumber(v, fallback) {
        return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fallback;
    }

    function sanitizeUnlocked(raw) {
        const out = {};
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
        for (const key of Object.keys(raw)) {
            if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
            const val = raw[key];
            if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
                out[key] = Math.floor(val);
            }
        }
        return out;
    }

    function load() {
        const base = defaultState();
        try {
            const raw = localStorage.getItem(STORE_KEY);
            if (!raw) return base;
            const saved = JSON.parse(raw);
            if (!saved || typeof saved !== "object") return base;
            return {
                v: 1,
                firstSeen: sanitizeNumber(saved.firstSeen, base.firstSeen),
                sessions: sanitizeNumber(saved.sessions, 0),
                activeDays: sanitizeNumber(saved.activeDays, 0),
                bestCombo: sanitizeNumber(saved.bestCombo, 0),
                bestRate: sanitizeNumber(saved.bestRate, 0),
                lastTotal: sanitizeNumber(saved.lastTotal, 0),
                unlocked: sanitizeUnlocked(saved.unlocked)
            };
        } catch (_) {
            return base;
        }
    }

    const state = load();
    let saveTimer = null;

    function saveNow() {
        clearTimeout(saveTimer);
        saveTimer = null;
        try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (_) { /* ignore */ }
    }

    function scheduleSave() {
        if (saveTimer) return;
        saveTimer = setTimeout(saveNow, 1500);
    }

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") saveNow();
    });
    window.addEventListener("pagehide", () => {
        saveNow();
        clearTimeout(breakTimer);
    });

    // ------------------------------------------------------
    // COMBO + TIER PROGRESS
    // ------------------------------------------------------
    let combo = 0;
    let visitTaps = 0;
    let serverConnected = false;
    let tier = 0;
    let lastTapAt = -Infinity;
    let breakTimer = null;
    let comboAnim = null;
    const recentTaps = [];

    // Filter state for Stamp Collection Book
    let stateFilter = "all";      // all | earned | locked
    let categoryFilter = "all";   // all | milestone | combo | speed | session | dedication

    function setTier(next) {
        tier = next;
        document.body.dataset.tier = String(next);
    }

    function endCombo() {
        combo = 0;
        setTier(0);
        els.combo.hidden = true;
        if (comboAnim) { comboAnim.cancel(); comboAnim = null; }
        if (window.TaoFX && typeof window.TaoFX.onComboEnd === "function") {
            window.TaoFX.onComboEnd();
        }
    }

    function renderComboTier() {
        if (!els.comboTierMeta || !els.comboTierBar || !CORE || !CORE.nextComboTierInfo) return;
        const info = CORE.nextComboTierInfo(combo);
        if (info.nextThreshold === null) {
            els.comboTierMeta.textContent = "MAX TIER";
            els.comboTierBar.style.transform = "scaleX(1)";
        } else {
            els.comboTierMeta.textContent = `${info.remaining} to \u00d7${info.nextThreshold}`;
            els.comboTierBar.style.transform = `scaleX(${info.progress.toFixed(3)})`;
        }
    }

    function renderCombo() {
        if (combo < MIN_COMBO_SHOWN) {
            els.combo.hidden = true;
            return;
        }

        els.combo.hidden = false;
        els.comboCount.textContent = "\u00d7" + combo;
        renderComboTier();

        if (isReducedMotion()) {
            if (comboAnim) { comboAnim.cancel(); comboAnim = null; }
            els.comboBar.style.transform = "scaleX(1)";
            return;
        }

        if (comboAnim) comboAnim.cancel();
        comboAnim = els.comboBar.animate(
            [{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }],
            { duration: COMBO_GAP_MS, easing: "linear", fill: "forwards" }
        );
    }

    // ------------------------------------------------------
    // STAMPS TOAST QUEUE (one at a time, capped)
    // ------------------------------------------------------
    const stampQueue = [];
    let stampShowing = false;

    function showStamp(achievement) {
        stampQueue.push({
            label: achievement.label,
            title: achievement.title,
            rarity: achievement.rarity || "common"
        });
        while (stampQueue.length > MAX_QUEUED_STAMPS) stampQueue.shift();
        pumpStamps();
    }

    function pumpStamps() {
        if (stampShowing || !stampQueue.length) return;
        stampShowing = true;

        const item = stampQueue.shift();
        els.stampLabel.textContent = item.label;
        if (els.stampRarity) {
            els.stampRarity.textContent = RARITY_LABEL[item.rarity] || "";
        }
        els.stampTitle.textContent = item.title;
        els.stamp.dataset.rarity = item.rarity;
        els.stamp.hidden = false;

        if (window.TaoFX && typeof window.TaoFX.onStampShow === "function") {
            window.TaoFX.onStampShow();
        }
        if (CELEBRATION_RARITIES.has(item.rarity) && window.TaoFX && typeof window.TaoFX.celebrate === "function") {
            window.TaoFX.celebrate(item.rarity);
        }

        const reduce = isReducedMotion();
        const base = "translate(-50%, -50%) rotate(-4deg)";
        const frames = reduce
            ? [{ opacity: 0, transform: base }, { opacity: 1, transform: base, offset: 0.1 },
               { opacity: 1, transform: base, offset: 0.85 }, { opacity: 0, transform: base }]
            : [{ opacity: 0, transform: "translate(-50%, -50%) rotate(-10deg) scale(1.65)" },
               { opacity: 1, transform: base + " scale(1)", offset: 0.12 },
               { opacity: 1, transform: base + " scale(1)", offset: 0.82 },
               { opacity: 0, transform: base + " translateY(-10px)" }];

        const anim = els.stamp.animate(frames, {
            duration: reduce ? 1400 : 1900,
            easing: "ease-out"
        });

        let finished = false;
        const done = () => {
            if (finished) return;
            finished = true;
            els.stamp.hidden = true;
            stampShowing = false;
            pumpStamps();
        };
        anim.onfinish = done;
        anim.oncancel = done;
    }

    // ------------------------------------------------------
    // CURRENT STATS SNAPSHOT & NEXT-GOAL CUE
    // ------------------------------------------------------
    function currentStats() {
        const confirmedAttr = els.userTaps ? Number(els.userTaps.dataset.confirmed) : NaN;
        const total = Number.isFinite(confirmedAttr) ? confirmedAttr : state.lastTotal;
        return {
            total,
            combo: Math.max(state.bestCombo, combo),
            rate: state.bestRate,
            session: visitTaps,
            sessions: state.sessions,
            days: state.activeDays
        };
    }

    function updateQuickCounters() {
        const earned = ACHIEVEMENTS.filter((a) => state.unlocked[a.id] !== undefined).length;
        if (els.quickStampCount) {
            els.quickStampCount.textContent = `${earned}/${ACHIEVEMENTS.length}`;
        }

        if (!els.nextGoalCue || !CORE || !CORE.closestAchievements) return;
        const closest = CORE.closestAchievements(ACHIEVEMENTS, state.unlocked, currentStats(), 1);
        if (!closest.length) {
            els.nextGoalCue.hidden = true;
            return;
        }
        const top = closest[0];
        els.nextGoalCue.hidden = false;
        if (els.nextGoalTitle) els.nextGoalTitle.textContent = top.achievement.title;
        if (els.nextGoalFill) {
            els.nextGoalFill.style.transform = `scaleX(${Math.max(0.02, top.ratio).toFixed(3)})`;
        }
        if (els.nextGoalMeta) {
            els.nextGoalMeta.textContent =
                `${top.progress.value.toLocaleString()} / ${top.progress.target.toLocaleString()}`;
        }
    }

    // ------------------------------------------------------
    // TAP (called by fx.js)
    // ------------------------------------------------------
    function onTap(total) {
        const now = performance.now();

        combo = (combo > 0 && now - lastTapAt <= COMBO_GAP_MS) ? combo + 1 : 1;
        lastTapAt = now;
        visitTaps += 1;

        recentTaps.push(now);
        while (recentTaps.length && recentTaps[0] < now - RATE_WINDOW_MS) recentTaps.shift();
        const rate = recentTaps.length;

        const nextTier = CORE && CORE.comboTierFor ? CORE.comboTierFor(combo) : 0;
        const tierUp = nextTier > tier;
        setTier(nextTier);

        clearTimeout(breakTimer);
        breakTimer = setTimeout(endCombo, COMBO_GAP_MS + 40);
        renderCombo();

        state.lastTotal = total;
        scheduleSave();
        updateQuickCounters();

        return { combo, tier, tierUp, rate };
    }

    // ------------------------------------------------------
    // SERVER-AUTHORITATIVE STATE & SYNC
    // ------------------------------------------------------
    function onServerState(user) {
        if (!user || typeof user !== "object") return;
        serverConnected = true;

        // Server is the single source of truth for all persisted stats & stamps.
        state.unlocked = sanitizeUnlocked(user.stamps);
        state.bestCombo = sanitizeNumber(Number(user.bestCombo), 0);
        state.bestRate = sanitizeNumber(Number(user.bestRate), 0);
        state.sessions = sanitizeNumber(Number(user.sessions), 0);
        state.activeDays = sanitizeNumber(Number(user.activeDays), 0);
        if (Number(user.firstSeen) > 0) state.firstSeen = Number(user.firstSeen);
        if (Number.isFinite(Number(user.taps))) state.lastTotal = Number(user.taps);
        if (Number.isFinite(Number(user.visitTaps))) visitTaps = Number(user.visitTaps);

        saveNow();
        updateQuickCounters();
        if (!els.record.hidden) renderRecord();
    }

    function onServerSync(payload) {
        if (!payload || typeof payload !== "object") return;
        serverConnected = true;

        let changed = false;
        if (typeof payload.taps === "number" && Number.isFinite(payload.taps)) {
            state.lastTotal = payload.taps;
        }
        if (typeof payload.visitTaps === "number" && Number.isFinite(payload.visitTaps)) {
            visitTaps = payload.visitTaps;
        }
        if (typeof payload.bestCombo === "number" && Number.isFinite(payload.bestCombo) && payload.bestCombo !== state.bestCombo) {
            state.bestCombo = payload.bestCombo;
            changed = true;
        }
        if (typeof payload.bestRate === "number" && Number.isFinite(payload.bestRate) && payload.bestRate !== state.bestRate) {
            state.bestRate = payload.bestRate;
            changed = true;
        }
        if (typeof payload.sessions === "number" && Number.isFinite(payload.sessions) && payload.sessions !== state.sessions) {
            state.sessions = payload.sessions;
            changed = true;
        }
        if (typeof payload.activeDays === "number" && Number.isFinite(payload.activeDays) && payload.activeDays !== state.activeDays) {
            state.activeDays = payload.activeDays;
            changed = true;
        }

        // Reconcile active combo if server reset due to network delay or background tab
        if (typeof payload.combo === "number" && payload.combo === 0 && combo > 0 && (performance.now() - lastTapAt) > 400) {
            endCombo();
        }

        if (changed) scheduleSave();
        updateQuickCounters();
        if (!els.record.hidden) renderRecord();
    }

    function onServerStamps(ids) {
        const now = Date.now();
        let fresh = 0;

        (Array.isArray(ids) ? ids : []).forEach((id) => {
            const a = ACHIEVEMENTS.find((item) => item.id === id);
            if (!a || state.unlocked[id] !== undefined) return;
            state.unlocked[id] = now;
            fresh += 1;
            showStamp(a);
        });

        if (fresh) {
            saveNow();
            updateQuickCounters();
            if (window.TaoFX && typeof window.TaoFX.onGift === "function") window.TaoFX.onGift();
            if (!els.record.hidden) renderRecord();
        }
    }

    // ------------------------------------------------------
    // STAMP COLLECTION BOOK (Record Modal)
    // ------------------------------------------------------
    function formatDate(ms) {
        try { return new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }); }
        catch (_) { return "-"; }
    }

    function createCategorySvg(category) {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "stamp-motif");
        svg.setAttribute("aria-hidden", "true");
        const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
        use.setAttribute("href", CATEGORY_ICON[category] || "#i-cat-milestone");
        svg.appendChild(use);
        return svg;
    }

    function addStat(label, value) {
        const item = document.createElement("div");
        item.className = "record-stat";
        const dt = document.createElement("dt");
        dt.textContent = label;
        const dd = document.createElement("dd");
        dd.textContent = value;
        item.append(dt, dd);
        els.recordStats.append(item);
    }

    function renderNextStamps(stats) {
        if (!els.nextStampsSection || !els.nextStampsList || !CORE || !CORE.closestAchievements) return;
        const closest = CORE.closestAchievements(ACHIEVEMENTS, state.unlocked, stats, 3);
        els.nextStampsList.textContent = "";

        if (!closest.length) {
            els.nextStampsSection.hidden = true;
            return;
        }

        els.nextStampsSection.hidden = false;
        closest.forEach(({ achievement, progress, ratio, remaining }) => {
            const li = document.createElement("li");
            li.className = "next-stamp-item";
            li.dataset.category = achievement.category;
            li.dataset.rarity = achievement.rarity;

            const top = document.createElement("div");
            top.className = "next-stamp-top";
            const title = document.createElement("strong");
            title.className = "next-stamp-title";
            title.textContent = achievement.title;
            const rem = document.createElement("span");
            rem.className = "next-stamp-rem";
            rem.textContent = remaining === 1 ? "1 left" : `${remaining.toLocaleString()} left`;
            top.append(createCategorySvg(achievement.category), title, rem);

            const track = document.createElement("div");
            track.className = "stamp-prog-track";
            const fill = document.createElement("div");
            fill.className = "stamp-prog-fill";
            fill.style.width = `${Math.round(ratio * 100)}%`;
            track.appendChild(fill);

            const foot = document.createElement("div");
            foot.className = "next-stamp-foot";
            foot.textContent = `${achievement.desc} (${progress.value.toLocaleString()} / ${progress.target.toLocaleString()})`;

            li.append(top, track, foot);
            els.nextStampsList.appendChild(li);
        });
    }

    function renderRecord() {
        const stats = currentStats();
        const earned = ACHIEVEMENTS.filter((a) => state.unlocked[a.id] !== undefined).length;
        const pct = ACHIEVEMENTS.length ? Math.round((earned / ACHIEVEMENTS.length) * 100) : 0;

        els.recordStats.textContent = "";
        addStat("Confirmed pats", stats.total.toLocaleString());
        addStat("Best combo", "\u00d7" + state.bestCombo.toLocaleString());
        addStat("Peak speed", state.bestRate.toLocaleString() + " pats/s");
        addStat("Visits", (serverConnected ? state.sessions : state.sessions).toLocaleString());
        addStat("Days played", state.activeDays.toLocaleString());
        addStat("Playing since", formatDate(state.firstSeen));

        if (els.stampCount) els.stampCount.textContent = `${earned} / ${ACHIEVEMENTS.length} (${pct}%)`;
        if (els.collectionBar) els.collectionBar.style.width = `${pct}%`;

        renderNextStamps(stats);

        // Filter stamps
        const filtered = ACHIEVEMENTS.filter((a) => {
            const isEarned = state.unlocked[a.id] !== undefined;
            if (stateFilter === "earned" && !isEarned) return false;
            if (stateFilter === "locked" && isEarned) return false;
            if (categoryFilter !== "all" && a.category !== categoryFilter) return false;
            return true;
        });

        els.recordStamps.textContent = "";

        if (!filtered.length) {
            const empty = document.createElement("li");
            empty.className = "record-empty";
            empty.textContent = stateFilter === "earned"
                ? "No stamps earned in this category yet. Keep patting!"
                : "All stamps in this category have been collected!";
            els.recordStamps.appendChild(empty);
            return;
        }

        filtered.forEach((a) => {
            const at = state.unlocked[a.id];
            const isEarned = at !== undefined;
            const p = CORE && CORE.progressFor ? CORE.progressFor(a, stats) : null;
            const ratio = p && p.target > 0 ? Math.min(1, p.value / p.target) : 0;
            const almost = !isEarned && ratio >= 0.5;

            const li = document.createElement("li");
            li.className = "record-stamp" + (isEarned ? " is-earned" : " is-locked") + (almost ? " is-near" : "");
            li.dataset.category = a.category;
            li.dataset.rarity = a.rarity;

            const head = document.createElement("div");
            head.className = "record-stamp-head";
            const catBadge = document.createElement("span");
            catBadge.className = "record-stamp-cat";
            catBadge.append(createCategorySvg(a.category), document.createTextNode(a.label));
            const rarityBadge = document.createElement("span");
            rarityBadge.className = "record-stamp-rarity";
            rarityBadge.textContent = RARITY_LABEL[a.rarity] || "Common";
            head.append(catBadge, rarityBadge);

            const title = document.createElement("span");
            title.className = "record-stamp-title";
            title.textContent = a.title;

            const desc = document.createElement("span");
            desc.className = "record-stamp-desc";
            desc.textContent = a.desc || "";

            const foot = document.createElement("div");
            foot.className = "record-stamp-foot";

            if (isEarned) {
                const meta = document.createElement("span");
                meta.className = "record-stamp-meta";
                meta.textContent = at === 0 ? "Stamped earlier" : "Stamped " + formatDate(at);
                foot.appendChild(meta);
            } else {
                const track = document.createElement("div");
                track.className = "stamp-prog-track";
                const fill = document.createElement("div");
                fill.className = "stamp-prog-fill";
                fill.style.width = `${Math.round(ratio * 100)}%`;
                track.appendChild(fill);

                const meta = document.createElement("span");
                meta.className = "record-stamp-meta";
                if (p) {
                    const rem = Math.max(0, p.target - p.value);
                    meta.textContent = almost
                        ? `${p.value.toLocaleString()} / ${p.target.toLocaleString()} · ${rem.toLocaleString()} to go`
                        : `${p.value.toLocaleString()} / ${p.target.toLocaleString()}`;
                } else {
                    meta.textContent = "Locked";
                }
                foot.append(track, meta);
            }

            li.append(head, title, desc, foot);
            els.recordStamps.append(li);
        });
    }

    // ------------------------------------------------------
    // FILTER CONTROLS
    // ------------------------------------------------------
    if (els.stampStateTabs) {
        els.stampStateTabs.addEventListener("click", (event) => {
            const btn = event.target.closest("[data-state-filter]");
            if (!btn) return;
            stateFilter = btn.dataset.stateFilter || "all";
            els.stampStateTabs.querySelectorAll("[data-state-filter]").forEach((b) => {
                b.setAttribute("aria-pressed", String(b === btn));
            });
            renderRecord();
        });
    }

    if (els.stampCategoryFilters) {
        els.stampCategoryFilters.addEventListener("click", (event) => {
            const btn = event.target.closest("[data-cat-filter]");
            if (!btn) return;
            categoryFilter = btn.dataset.catFilter || "all";
            els.stampCategoryFilters.querySelectorAll("[data-cat-filter]").forEach((b) => {
                b.setAttribute("aria-pressed", String(b === btn));
            });
            renderRecord();
        });
    }

    // ------------------------------------------------------
    // ACCESSIBLE MODAL (focus trap + Escape + visible trigger restore)
    // ------------------------------------------------------
    const FOCUSABLE_SEL = 'button:not([disabled]):not([hidden]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    let lastTrigger = null;

    function isVisibleElement(el) {
        return !!(el && el.isConnected && !el.hidden && el.offsetParent !== null);
    }

    function getModalFocusables() {
        return [...els.record.querySelectorAll(FOCUSABLE_SEL)].filter(isVisibleElement);
    }

    function openRecord(trigger) {
        lastTrigger = trigger || document.activeElement;
        renderRecord();
        els.recordScrim.hidden = false;
        els.record.hidden = false;
        els.recordBtn.setAttribute("aria-expanded", "true");
        if (els.collectionBtn) els.collectionBtn.setAttribute("aria-expanded", "true");
        els.recordClose.focus();
    }

    function closeRecord() {
        if (els.record.hidden) return;
        els.recordScrim.hidden = true;
        els.record.hidden = true;
        els.recordBtn.setAttribute("aria-expanded", "false");
        if (els.collectionBtn) els.collectionBtn.setAttribute("aria-expanded", "false");

        if (isVisibleElement(lastTrigger)) {
            lastTrigger.focus();
        } else if (window.TaoMenu && typeof window.TaoMenu.focusTrigger === "function") {
            window.TaoMenu.focusTrigger();
        } else if (els.collectionBtn && isVisibleElement(els.collectionBtn)) {
            els.collectionBtn.focus();
        }
        lastTrigger = null;
    }

    els.recordBtn.addEventListener("click", () => (els.record.hidden ? openRecord(els.recordBtn) : closeRecord()));
    if (els.collectionBtn) {
        els.collectionBtn.addEventListener("click", () => (els.record.hidden ? openRecord(els.collectionBtn) : closeRecord()));
    }
    if (els.nextGoalCue) {
        els.nextGoalCue.addEventListener("click", () => openRecord(els.nextGoalCue));
    }
    els.recordClose.addEventListener("click", closeRecord);
    els.recordScrim.addEventListener("click", closeRecord);

    document.addEventListener("keydown", (event) => {
        if (els.record.hidden) return;

        if (event.key === "Escape") {
            event.preventDefault();
            closeRecord();
            return;
        }

        if (event.key === "Tab") {
            const focusables = getModalFocusables();
            if (!focusables.length) return;
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            const active = document.activeElement;

            if (event.shiftKey) {
                if (active === first || !els.record.contains(active)) {
                    event.preventDefault();
                    last.focus();
                }
            } else {
                if (active === last || !els.record.contains(active)) {
                    event.preventDefault();
                    first.focus();
                }
            }
        }
    });

    updateQuickCounters();

    window.TaoGame = {
        onTap,
        onServerState,
        onServerSync,
        onServerStamps,
        openRecord,
        closeRecord,
        get combo() { return combo; },
        get tier() { return tier; }
    };
})();
