"use strict";

const test = require("node:test");
const assert = require("node:assert");
const core = require("../public/js/tao-core.js");
const musicLib = require("../public/js/music.js");

// ------------------------------------------------------
// Legacy helper tests (kept intact)
// ------------------------------------------------------

test("pickIndexAvoidingRepeat returns a valid index for every count", () => {
    assert.strictEqual(core.pickIndexAvoidingRepeat(0, -1), -1);
    assert.strictEqual(core.pickIndexAvoidingRepeat(1, 0), 0);

    for (let i = 0; i < 500; i++) {
        const idx = core.pickIndexAvoidingRepeat(3, -1);
        assert.ok(idx >= 0 && idx < 3);
    }
});

test("three tracks are all reachable and never repeat back-to-back", () => {
    const counts = [0, 0, 0];
    let last = -1;
    for (let i = 0; i < 5000; i++) {
        const idx = core.pickIndexAvoidingRepeat(3, last);
        assert.notStrictEqual(idx, last, "must not immediately repeat");
        counts[idx] += 1;
        last = idx;
    }
    for (const c of counts) assert.ok(c > 1000, `track under-selected: ${counts}`);
});

test("with one usable track the same track is returned (no dead loop)", () => {
    let last = -1;
    for (let i = 0; i < 100; i++) {
        last = core.pickIndexAvoidingRepeat(1, last);
        assert.strictEqual(last, 0);
    }
});

// ------------------------------------------------------
// Deterministic Web Audio / DOM / Fetch / Storage Harness
// ------------------------------------------------------

function createDeferred() {
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

function createHarness(opts = {}) {
    const timers = new Map();
    let nextTimerId = 1;
    const warnings = [];
    const infos = [];
    const contexts = [];
    const allSources = [];
    let activeSources = 0;
    let fetchCount = 0;
    let decodeCount = 0;
    const fetchedUrls = [];

    class MockGainParam {
        constructor() {
            this.value = 0;
            this.events = [];
        }
        cancelAndHoldAtTime(t) { this.events.push(["cancelAndHold", t]); }
        cancelScheduledValues(t) { this.events.push(["cancel", t]); }
        setValueAtTime(v, t) { this.value = v; this.events.push(["set", v, t]); }
        linearRampToValueAtTime(v, t) { this.value = v; this.events.push(["ramp", v, t]); }
    }

    class MockGainNode {
        constructor() {
            this.gain = new MockGainParam();
            this.connectedTo = null;
        }
        connect(dest) { this.connectedTo = dest; }
    }

    class MockSourceNode {
        constructor() {
            this.buffer = null;
            this.loop = false;
            this.loopStart = 0;
            this.loopEnd = 0;
            this.onended = null;
            this.started = false;
            this.stopped = false;
            this.disconnected = false;
            this.startArgs = null;
            this.connectedTo = null;
            allSources.push(this);
        }
        connect(dest) { this.connectedTo = dest; }
        start(when = 0, offset = 0) {
            if (opts.startThrows) throw new Error("start failed");
            this.started = true;
            this.startArgs = { when, offset };
            activeSources += 1;
        }
        stop() {
            if (this.started && !this.stopped) {
                this.stopped = true;
                activeSources -= 1;
            }
        }
        disconnect() { this.disconnected = true; }
    }

    class MockAudioContext {
        constructor() {
            this.state = opts.initialCtxState || "suspended";
            this.currentTime = 1.0;
            this.destination = { id: "destination" };
            this._listeners = new Map();
            this.resumeCalls = 0;
            this.suspendCalls = 0;
            this.closed = false;
            contexts.push(this);
        }
        addEventListener(type, fn) {
            if (!this._listeners.has(type)) this._listeners.set(type, new Set());
            this._listeners.get(type).add(fn);
        }
        _emitState(nextState) {
            this.state = nextState;
            const set = this._listeners.get("statechange");
            if (set) for (const fn of set) fn();
        }
        createGain() { return new MockGainNode(); }
        createBufferSource() { return new MockSourceNode(); }
        resume() {
            this.resumeCalls += 1;
            if (opts.blockResume && opts.blockResume()) {
                return Promise.reject(new Error("NotAllowedError"));
            }
            this.state = "running";
            return Promise.resolve();
        }
        suspend() {
            this.suspendCalls += 1;
            this.state = "suspended";
            return Promise.resolve();
        }
        close() {
            this.closed = true;
            this.state = "closed";
            return Promise.resolve();
        }
        decodeAudioData(data, onOk, onErr) {
            decodeCount += 1;
            if (opts.decodeFail) {
                const err = new Error("EncodingError");
                if (typeof onErr === "function") onErr(err);
                return Promise.reject(err);
            }
            const buf = { duration: opts.bufferDuration !== undefined ? opts.bufferDuration : 120.001 };
            if (typeof onOk === "function") onOk(buf);
            return Promise.resolve(buf);
        }
    }

    const storageMap = new Map(Object.entries(opts.initialStorage || {}));
    const localStorage = opts.blockStorage
        ? {
            getItem() { throw new Error("SecurityError"); },
            setItem() { throw new Error("SecurityError"); }
        }
        : {
            getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
            setItem: (k, v) => { storageMap.set(k, String(v)); }
        };

    const btnListeners = new Map();
    const stateSpan = { textContent: "On" };
    const musicBtn = {
        attrs: {},
        setAttribute(k, v) { this.attrs[k] = v; },
        getAttribute(k) { return this.attrs[k]; },
        querySelector: () => stateSpan,
        addEventListener(type, fn) { btnListeners.set(type, fn); },
        removeEventListener(type) { btnListeners.delete(type); },
        click() { const fn = btnListeners.get("click"); if (fn) fn(); }
    };

    const toastClasses = new Set();
    const musicToast = {
        hidden: true,
        classList: {
            add: (c) => toastClasses.add(c),
            remove: (c) => toastClasses.delete(c),
            has: (c) => toastClasses.has(c)
        }
    };
    const musicToastTitle = { textContent: "" };

    const winListeners = new Map();
    const docListeners = new Map();

    const win = {
        addEventListener(type, fn) {
            if (!winListeners.has(type)) winListeners.set(type, new Set());
            winListeners.get(type).add(fn);
        },
        removeEventListener(type, fn) {
            if (winListeners.has(type)) winListeners.get(type).delete(fn);
        },
        dispatch(type) {
            const set = winListeners.get(type);
            if (set) for (const fn of [...set]) fn();
        }
    };

    const doc = {
        visibilityState: opts.initialVisibility || "visible",
        getElementById(id) {
            if (id === "musicBtn") return musicBtn;
            if (id === "musicToast") return musicToast;
            if (id === "musicToastTitle") return musicToastTitle;
            return null;
        },
        addEventListener(type, fn) {
            if (!docListeners.has(type)) docListeners.set(type, new Set());
            docListeners.get(type).add(fn);
        },
        removeEventListener(type, fn) {
            if (docListeners.has(type)) docListeners.get(type).delete(fn);
        },
        setVisibility(state) {
            this.visibilityState = state;
            const set = docListeners.get("visibilitychange");
            if (set) for (const fn of [...set]) fn();
        }
    };

    const fetchDeferreds = [];
    const fetchFn = (url) => {
        fetchCount += 1;
        fetchedUrls.push(url);
        if (opts.manualFetch) {
            const d = createDeferred();
            fetchDeferreds.push(d);
            return d.promise;
        }
        if (opts.fetchStatus && opts.fetchStatus !== 200) {
            return Promise.resolve({ ok: false, status: opts.fetchStatus });
        }
        return Promise.resolve({
            ok: true,
            status: 200,
            arrayBuffer: () => Promise.resolve(new ArrayBuffer(16))
        });
    };

    const controller = musicLib.createMusicController({
        window: win,
        document: doc,
        fetch: fetchFn,
        localStorage,
        navigator: { audioSession: { type: "auto" } },
        AudioContext: opts.noWebAudio ? null : MockAudioContext,
        assetUrl: opts.assetUrl || ((rel) => core.resolveAssetUrl(rel, opts.baseURI || "http://localhost:3000/")),
        track: opts.track,
        console: {
            warn: (...args) => warnings.push(args.join(" ")),
            info: (...args) => infos.push(args.join(" "))
        },
        setTimeout: (fn, ms) => {
            const id = nextTimerId++;
            timers.set(id, { fn, ms });
            return id;
        },
        clearTimeout: (id) => { timers.delete(id); },
        requestAnimationFrame: (fn) => fn()
    });

    function flushTimers() {
        let guard = 0;
        while (timers.size > 0 && guard++ < 20) {
            for (const [id, entry] of [...timers.entries()]) {
                timers.delete(id);
                entry.fn();
            }
        }
    }

    async function drainMicrotasks() {
        await new Promise((resolve) => setImmediate(resolve));
        await new Promise((resolve) => setImmediate(resolve));
    }

    return {
        controller,
        win,
        doc,
        musicBtn,
        musicToast,
        musicToastTitle,
        toastClasses,
        stateSpan,
        storageMap,
        contexts,
        allSources,
        warnings,
        infos,
        fetchedUrls,
        fetchDeferreds,
        timers,
        flushTimers,
        drainMicrotasks,
        get activeSources() { return activeSources; },
        get fetchCount() { return fetchCount; },
        get decodeCount() { return decodeCount; }
    };
}

// ------------------------------------------------------
// Web Audio Endless BGM Mandatory Test Matrix
// ------------------------------------------------------

test("no autoplay on initial page load; audio starts only after first user gesture", async () => {
    const h = createHarness();

    assert.strictEqual(h.contexts.length, 0, "AudioContext must be lazy");
    assert.strictEqual(h.fetchCount, 0, "must not fetch audio before gesture");
    assert.strictEqual(h.activeSources, 0);
    assert.strictEqual(h.musicToast.hidden, true);

    // First user gesture
    h.win.dispatch("pointerdown");
    await h.drainMicrotasks();

    assert.strictEqual(h.contexts.length, 1);
    assert.strictEqual(h.contexts[0].state, "running");
    assert.strictEqual(h.fetchCount, 1);
    assert.strictEqual(h.decodeCount, 1);
    assert.strictEqual(h.activeSources, 1);

    // Intro plays once from 0, then loops [loopStart, loopEnd]
    const src = h.allSources[0];
    assert.strictEqual(src.startArgs.offset, 0);
    assert.strictEqual(src.loop, true);
    assert.strictEqual(src.loopStart, musicLib.DEFAULT_TRACK.loopStart);
    assert.strictEqual(src.loopEnd, musicLib.DEFAULT_TRACK.loopEnd);

    // Toast shown once on real playback start
    assert.strictEqual(h.musicToast.hidden, false);
    assert.strictEqual(h.musicToastTitle.textContent, musicLib.DEFAULT_TRACK.title);
    assert.strictEqual(h.toastClasses.has("is-shown"), true);
});

test("repeated gestures during in-flight fetch produce one fetch, one decode, and one active source", async () => {
    const h = createHarness({ manualFetch: true });

    h.win.dispatch("pointerdown");
    h.win.dispatch("click");
    h.win.dispatch("keydown");
    h.win.dispatch("touchend");

    assert.strictEqual(h.fetchCount, 1, "fetch must be deduplicated");
    assert.strictEqual(h.contexts.length, 1, "only one AudioContext");

    h.fetchDeferreds[0].resolve({
        ok: true,
        status: 200,
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(16))
    });
    await h.drainMicrotasks();

    assert.strictEqual(h.decodeCount, 1);
    assert.strictEqual(h.activeSources, 1, "strictly one active source");
    assert.strictEqual(h.allSources.length, 1);
});

test("muting while fetch is in flight prevents playback from starting after load completes", async () => {
    const h = createHarness({ manualFetch: true });

    h.win.dispatch("pointerdown");
    assert.strictEqual(h.fetchCount, 1);

    // User mutes before fetch resolves
    h.musicBtn.click();
    assert.strictEqual(h.controller.isMuted(), true);
    assert.strictEqual(h.musicBtn.getAttribute("aria-pressed"), "true");
    assert.strictEqual(h.stateSpan.textContent, "Off");

    h.fetchDeferreds[0].resolve({
        ok: true,
        status: 200,
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(16))
    });
    await h.drainMicrotasks();

    assert.strictEqual(h.activeSources, 0, "must stay silent when muted during load");
    assert.strictEqual(h.musicToast.hidden, true, "must not show toast when muted");
});

test("mute fades to 0 then suspends context; unmute resumes cleanly without duplicate source or restarting intro", async () => {
    const h = createHarness();

    h.win.dispatch("click");
    await h.drainMicrotasks();
    assert.strictEqual(h.activeSources, 1);

    // Mute
    h.musicBtn.click();
    assert.strictEqual(h.controller.isMuted(), true);
    assert.strictEqual(h.storageMap.get("tao-music-muted"), "1");
    assert.strictEqual(h.controller._internal.getGainNode().gain.value, 0);

    // Flush mute suspend timer -> AudioContext suspends
    h.flushTimers();
    assert.strictEqual(h.contexts[0].state, "suspended");

    // Unmute -> resumes existing context & source, no new source created
    h.musicBtn.click();
    await h.drainMicrotasks();
    assert.strictEqual(h.controller.isMuted(), false);
    assert.strictEqual(h.storageMap.get("tao-music-muted"), "0");
    assert.strictEqual(h.contexts[0].state, "running");
    assert.strictEqual(h.activeSources, 1);
    assert.strictEqual(h.allSources.length, 1, "must reuse active source instead of restarting intro");
    assert.strictEqual(h.contexts.length, 1, "must reuse existing AudioContext");
});

test("rapid mute/unmute clicks never create overlapping BGM sources", async () => {
    const h = createHarness();

    for (let i = 0; i < 12; i++) {
        h.musicBtn.click();
    }
    await h.drainMicrotasks();

    assert.ok(h.activeSources <= 1, `expected <= 1 active source, got ${h.activeSources}`);
    assert.strictEqual(h.contexts.length, 1);
});

test("fetch 404 and decode failure never crash, emit controlled warning, and keep button usable", async () => {
    const h404 = createHarness({ fetchStatus: 404 });
    h404.win.dispatch("click");
    await h404.drainMicrotasks();
    assert.strictEqual(h404.activeSources, 0);
    assert.strictEqual(h404.musicToast.hidden, true);
    assert.strictEqual(h404.warnings.length, 1);

    // Repeated gesture should not spam console warnings
    h404.win.dispatch("click");
    await h404.drainMicrotasks();
    assert.strictEqual(h404.warnings.length, 1);
    h404.musicBtn.click();
    assert.strictEqual(h404.controller.isMuted(), true);

    const hDec = createHarness({ decodeFail: true });
    hDec.win.dispatch("click");
    await hDec.drainMicrotasks();
    assert.strictEqual(hDec.activeSources, 0);
    assert.strictEqual(hDec.musicToast.hidden, true);
    assert.strictEqual(hDec.warnings.length, 1);
});

test("invalid loop bounds reject playback with clear diagnostics (never silently clamp to duration)", async () => {
    const check1 = musicLib.validateLoopBounds({ duration: 100 }, 10, 117.33);
    assert.strictEqual(check1.valid, false);
    assert.match(check1.reason, /refusing to silently clamp/i);

    const check2 = musicLib.validateLoopBounds({ duration: 120 }, 50, 40);
    assert.strictEqual(check2.valid, false);

    const h = createHarness({ bufferDuration: 90 });
    h.win.dispatch("click");
    await h.drainMicrotasks();

    assert.strictEqual(h.activeSources, 0, "must refuse playback when loopEnd > buffer.duration");
    assert.ok(h.warnings.some((w) => /loopEnd/i.test(w)));
});

test("visibility hidden suspends context; visible resumes without restarting intro or showing toast again", async () => {
    const h = createHarness();

    h.win.dispatch("pointerdown");
    await h.drainMicrotasks();
    assert.strictEqual(h.activeSources, 1);
    assert.strictEqual(h.fetchCount, 1);

    // Dismiss initial toast
    h.flushTimers();
    assert.strictEqual(h.musicToast.hidden, true);

    // Hide tab
    h.doc.setVisibility("hidden");
    await h.drainMicrotasks();
    assert.strictEqual(h.contexts[0].state, "suspended");
    assert.strictEqual(h.activeSources, 1, "source preserved for seamless resume");

    // Return to visible tab
    h.doc.setVisibility("visible");
    await h.drainMicrotasks();
    assert.strictEqual(h.contexts[0].state, "running");
    assert.strictEqual(h.fetchCount, 1, "must NOT re-fetch on visibility resume");
    assert.strictEqual(h.allSources.length, 1, "must NOT restart intro from 0");
    assert.strictEqual(h.musicToast.hidden, true, "must NOT re-show toast on visibility resume");
});

test("AudioContext interrupted state recovers safely via resume or next user gesture", async () => {
    let blocked = false;
    const h = createHarness({ blockResume: () => blocked });

    h.win.dispatch("click");
    await h.drainMicrotasks();
    assert.strictEqual(h.contexts[0].state, "running");

    // Simulate OS interruption where automatic resume is initially blocked by policy
    blocked = true;
    h.contexts[0]._emitState("interrupted");
    await h.drainMicrotasks();
    assert.strictEqual(h.controller.getDebugInfo().needsGestureRecovery, true);

    // Policy now allows resume on user gesture
    blocked = false;
    h.win.dispatch("pointerdown");
    await h.drainMicrotasks();
    assert.strictEqual(h.contexts[0].state, "running");
    assert.strictEqual(h.controller.getDebugInfo().needsGestureRecovery, false);
    assert.strictEqual(h.activeSources, 1);
});

test("blocked localStorage still allows BGM mute/unmute during the session", async () => {
    const h = createHarness({ blockStorage: true });

    h.win.dispatch("click");
    await h.drainMicrotasks();
    assert.strictEqual(h.activeSources, 1);

    assert.doesNotThrow(() => h.musicBtn.click());
    assert.strictEqual(h.controller.isMuted(), true);
    assert.doesNotThrow(() => h.musicBtn.click());
    await h.drainMicrotasks();
    assert.strictEqual(h.controller.isMuted(), false);
});

test("asset URL resolves accurately for both root (/) and subpath (/TaoPat/) deployments", async () => {
    const hRoot = createHarness({ baseURI: "https://taopat.deni26.games/" });
    hRoot.win.dispatch("click");
    await hRoot.drainMicrotasks();
    assert.strictEqual(hRoot.fetchedUrls[0], "https://taopat.deni26.games/assets/audio/unwelcome-school.mp3");

    const hSub = createHarness({ baseURI: "https://deni26.games/TaoPat/" });
    hSub.win.dispatch("click");
    await hSub.drainMicrotasks();
    assert.strictEqual(hSub.fetchedUrls[0], "https://deni26.games/TaoPat/assets/audio/unwelcome-school.mp3");
});

test("testLoop validates bounds, previews near loopEnd without duplicate sources, and resetLoop restores defaults", async () => {
    const h = createHarness({ bufferDuration: 120.001 });

    // Start normal playback first
    h.win.dispatch("click");
    await h.drainMicrotasks();
    assert.strictEqual(h.activeSources, 1);

    // Invalid bounds rejected
    const bad = await h.controller.testLoop(50, 200);
    assert.strictEqual(bad.ok, false);
    assert.strictEqual(h.activeSources, 1);

    // Valid tuning preview replaces active source (never duplicates) and starts ~4s before loopEnd
    const res = await h.controller.testLoop(10.67, 117.33);
    assert.strictEqual(res.ok, true);
    assert.strictEqual(h.activeSources, 1, "old source destroyed before creating preview source");
    assert.strictEqual(h.allSources[0].stopped, true);
    assert.ok(res.previewOffset >= 113 && res.previewOffset < 117.33);

    // Stale onended from source 0 must never clear source 1
    if (h.allSources[0].onended) h.allSources[0].onended();
    assert.ok(h.controller._internal.getSource() === h.allSources[1]);

    // Session-only override resets cleanly to defaults
    await h.controller.testLoop(12, 100);
    assert.strictEqual(h.controller.tracks[0].loopStart, 12);
    const restored = h.controller.resetLoop();
    assert.strictEqual(restored.loopStart, musicLib.DEFAULT_TRACK.loopStart);
    assert.strictEqual(restored.loopEnd, musicLib.DEFAULT_TRACK.loopEnd);
});
