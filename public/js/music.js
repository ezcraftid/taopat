// public/js/music.js
// Single-track endless gapless BGM engine powered by the Web Audio API.
// - Plays the intro once from 0 s, then loops [loopStart, loopEnd] seamlessly.
// - Owns its own AudioContext & GainNode, completely independent from fx.js SFX.
// - Safe against rapid mute/unmute, concurrent gestures, visibility suspend/resume,
//   interrupted contexts, missing files, invalid loop bounds, and blocked storage.
(function (root) {
    "use strict";

    const DEFAULT_TRACK = Object.freeze({
        file: "assets/audio/unwelcome-school.mp3",
        title: "Unwelcome School — Mitsukiyo",
        loopStart: 10.67,
        loopEnd: 117.33
    });

    const VOLUME = 0.14;
    const FADE_SEC = 0.18;
    const MUTE_SUSPEND_DELAY_MS = Math.ceil(FADE_SEC * 1000) + 40;
    const TOAST_MS = 2600;
    const TOAST_HIDE_MS = 320;
    const MIN_LOOP_SPAN_SEC = 1.0;
    const TEST_LOOP_LEAD_SEC = 4.0;
    const STORAGE_KEY = "tao-music-muted";
    const GESTURE_EVENTS = ["pointerdown", "touchend", "click", "keydown"];

    function validateLoopBounds(buffer, loopStart, loopEnd) {
        if (!buffer || typeof buffer.duration !== "number" || !Number.isFinite(buffer.duration) || buffer.duration <= 0) {
            return {
                valid: false,
                reason: "AudioBuffer is missing or has an invalid duration.",
                duration: 0,
                loopStart,
                loopEnd,
                loopLength: 0
            };
        }

        const duration = buffer.duration;
        if (typeof loopStart !== "number" || !Number.isFinite(loopStart) || loopStart < 0) {
            return {
                valid: false,
                reason: `Invalid loopStart (${loopStart}): must be a finite number >= 0.`,
                duration,
                loopStart,
                loopEnd,
                loopLength: 0
            };
        }

        if (typeof loopEnd !== "number" || !Number.isFinite(loopEnd)) {
            return {
                valid: false,
                reason: `Invalid loopEnd (${loopEnd}): must be a finite number.`,
                duration,
                loopStart,
                loopEnd,
                loopLength: 0
            };
        }

        if (loopStart >= loopEnd) {
            return {
                valid: false,
                reason: `Invalid loop range (${loopStart}s >= ${loopEnd}s): loopStart must be less than loopEnd.`,
                duration,
                loopStart,
                loopEnd,
                loopLength: 0
            };
        }

        if (loopEnd > duration) {
            return {
                valid: false,
                reason: `Invalid loopEnd (${loopEnd}s > buffer duration ${duration.toFixed(3)}s): refusing to silently clamp into outro.`,
                duration,
                loopStart,
                loopEnd,
                loopLength: loopEnd - loopStart
            };
        }

        const loopLength = loopEnd - loopStart;
        if (loopLength < MIN_LOOP_SPAN_SEC) {
            return {
                valid: false,
                reason: `Loop segment too short (${loopLength.toFixed(3)}s < ${MIN_LOOP_SPAN_SEC}s).`,
                duration,
                loopStart,
                loopEnd,
                loopLength
            };
        }

        return {
            valid: true,
            reason: "ok",
            duration,
            loopStart,
            loopEnd,
            loopLength
        };
    }

    function createMusicController(env) {
        const win = env.window;
        const doc = env.document;
        const fetchFn = env.fetch;
        const storage = env.localStorage;
        const nav = env.navigator || {};
        const logger = env.console || console;
        const setTimeoutFn = env.setTimeout || setTimeout;
        const clearTimeoutFn = env.clearTimeout || clearTimeout;
        const rafFn = env.requestAnimationFrame || ((cb) => setTimeoutFn(cb, 0));
        const AudioCtxCtor = env.AudioContext || (win && (win.AudioContext || win.webkitAudioContext)) || null;
        const assetUrl = typeof env.assetUrl === "function"
            ? env.assetUrl
            : (rel) => (win && win.TaoCore && typeof win.TaoCore.assetUrl === "function"
                ? win.TaoCore.assetUrl(rel) : rel);

        const track = Object.assign({}, DEFAULT_TRACK, env.track || {});
        const btn = doc && typeof doc.getElementById === "function" ? doc.getElementById("musicBtn") : null;
        const toast = doc && typeof doc.getElementById === "function" ? doc.getElementById("musicToast") : null;
        const toastTitle = doc && typeof doc.getElementById === "function" ? doc.getElementById("musicToastTitle") : null;

        let muted = false;
        try {
            if (storage && typeof storage.getItem === "function") {
                muted = storage.getItem(STORAGE_KEY) === "1";
            }
        } catch (_) { /* storage blocked: continue with session-only state */ }

        let ctx = null;
        let gainNode = null;
        let source = null;
        let audioBuffer = null;
        let loadingPromise = null;
        let started = false;
        let hasPlayedSuccessfully = false;
        let toastShown = false;
        let needsGestureRecovery = false;
        let visibilityResuming = false;
        let playGen = 0;

        let suspendTimer = null;
        let toastTimer = null;
        let toastHideTimer = null;

        const warnedReasons = new Set();

        function warnOnce(key, ...args) {
            if (warnedReasons.has(key)) return;
            warnedReasons.add(key);
            if (logger && typeof logger.warn === "function") {
                logger.warn("TaoPat BGM:", ...args);
            }
        }

        function isHidden() {
            return !!(doc && doc.visibilityState === "hidden");
        }

        function persistMute() {
            try {
                if (storage && typeof storage.setItem === "function") {
                    storage.setItem(STORAGE_KEY, muted ? "1" : "0");
                }
            } catch (_) { /* ignore blocked localStorage */ }
        }

        function setAudioSessionPlayback() {
            try {
                if (nav && nav.audioSession && "type" in nav.audioSession) {
                    nav.audioSession.type = "playback";
                }
            } catch (_) { /* best-effort only */ }
        }

        function syncButtonUI() {
            if (!btn) return;
            btn.setAttribute("aria-pressed", String(muted));
            btn.setAttribute("aria-label", muted ? "Unmute background music" : "Mute background music");
            const stateEl = typeof btn.querySelector === "function" ? btn.querySelector(".menu-item-state") : null;
            if (stateEl) stateEl.textContent = muted ? "Off" : "On";
        }

        function clearToastTimers() {
            if (toastTimer !== null) {
                clearTimeoutFn(toastTimer);
                toastTimer = null;
            }
            if (toastHideTimer !== null) {
                clearTimeoutFn(toastHideTimer);
                toastHideTimer = null;
            }
        }

        function showToast(title) {
            if (!toast || !toastTitle) return;
            clearToastTimers();
            toastTitle.textContent = title;
            toast.hidden = false;
            rafFn(() => {
                if (toast && toast.classList) toast.classList.add("is-shown");
            });
            toastTimer = setTimeoutFn(() => {
                toastTimer = null;
                if (toast && toast.classList) toast.classList.remove("is-shown");
                toastHideTimer = setTimeoutFn(() => {
                    toastHideTimer = null;
                    if (toast) toast.hidden = true;
                }, TOAST_HIDE_MS);
            }, TOAST_MS);
        }

        function cancelSuspendTimer() {
            if (suspendTimer !== null) {
                clearTimeoutFn(suspendTimer);
                suspendTimer = null;
            }
        }

        function ensureContext() {
            if (ctx) return ctx;
            if (!AudioCtxCtor) {
                warnOnce("no-webaudio", "Web Audio API is not supported in this browser.");
                return null;
            }

            setAudioSessionPlayback();

            try {
                ctx = new AudioCtxCtor();
                gainNode = ctx.createGain();
                gainNode.gain.value = 0;
                gainNode.connect(ctx.destination);

                const onStateChange = () => {
                    if (!ctx) return;
                    if (ctx.state === "interrupted") {
                        needsGestureRecovery = true;
                        if (!muted && !isHidden()) {
                            safeResumeContext();
                        }
                    } else if (ctx.state === "running") {
                        needsGestureRecovery = false;
                    }
                };

                if (typeof ctx.addEventListener === "function") {
                    ctx.addEventListener("statechange", onStateChange);
                } else {
                    ctx.onstatechange = onStateChange;
                }
            } catch (err) {
                warnOnce("ctx-init", "Failed to initialize AudioContext:", err && err.message ? err.message : err);
                ctx = null;
                gainNode = null;
                return null;
            }

            return ctx;
        }

        function safeResumeContext() {
            if (!ctx || typeof ctx.resume !== "function") {
                return Promise.resolve(false);
            }
            if (ctx.state === "running") {
                return Promise.resolve(true);
            }
            try {
                const p = ctx.resume();
                if (p && typeof p.then === "function") {
                    return p.then(
                        () => !!(ctx && ctx.state === "running"),
                        () => {
                            needsGestureRecovery = true;
                            return false;
                        }
                    );
                }
                return Promise.resolve(ctx.state === "running");
            } catch (_) {
                needsGestureRecovery = true;
                return Promise.resolve(false);
            }
        }

        function safeSuspendContext() {
            if (!ctx || typeof ctx.suspend !== "function") {
                return Promise.resolve(false);
            }
            if (ctx.state === "suspended" || ctx.state === "closed") {
                return Promise.resolve(true);
            }
            try {
                const p = ctx.suspend();
                if (p && typeof p.then === "function") {
                    return p.then(() => true, () => false);
                }
                return Promise.resolve(true);
            } catch (_) {
                return Promise.resolve(false);
            }
        }

        function decode(arrayBuffer) {
            return new Promise((resolve, reject) => {
                if (!ctx || typeof ctx.decodeAudioData !== "function") {
                    reject(new Error("AudioContext.decodeAudioData is unavailable"));
                    return;
                }
                let settled = false;
                const ok = (buf) => { if (!settled) { settled = true; resolve(buf); } };
                const fail = (err) => { if (!settled) { settled = true; reject(err || new Error("Decode failed")); } };

                try {
                    const maybePromise = ctx.decodeAudioData(arrayBuffer, ok, fail);
                    if (maybePromise && typeof maybePromise.then === "function") {
                        maybePromise.then(ok, fail);
                    }
                } catch (err) {
                    fail(err);
                }
            });
        }

        function loadTrack() {
            if (audioBuffer) {
                return Promise.resolve(audioBuffer);
            }
            if (loadingPromise) {
                return loadingPromise;
            }
            if (typeof fetchFn !== "function") {
                warnOnce("no-fetch", "fetch API is not available for BGM loading.");
                return Promise.resolve(null);
            }

            const context = ensureContext();
            if (!context) {
                return Promise.resolve(null);
            }

            const url = assetUrl(track.file);
            let req;
            try {
                req = Promise.resolve(fetchFn(url));
            } catch (err) {
                req = Promise.reject(err);
            }
            loadingPromise = req
                .then((response) => {
                    if (!response || !response.ok) {
                        const status = response ? response.status : "network error";
                        throw new Error(`HTTP ${status} while loading ${url}`);
                    }
                    return response.arrayBuffer();
                })
                .then((raw) => decode(raw))
                .then((decoded) => {
                    audioBuffer = decoded;
                    return decoded;
                })
                .catch((err) => {
                    warnOnce("load-fail", `Could not load BGM (${track.file}):`, err && err.message ? err.message : err);
                    return null;
                })
                .finally(() => {
                    loadingPromise = null;
                });

            return loadingPromise;
        }

        function rampVolume(target, durationSec) {
            if (!ctx || !gainNode || !gainNode.gain) return;
            const param = gainNode.gain;
            const now = typeof ctx.currentTime === "number" ? ctx.currentTime : 0;
            const dur = Math.max(0, Number(durationSec) || 0);

            try {
                if (typeof param.cancelAndHoldAtTime === "function") {
                    param.cancelAndHoldAtTime(now);
                } else {
                    if (typeof param.cancelScheduledValues === "function") {
                        param.cancelScheduledValues(now);
                    }
                    if (typeof param.setValueAtTime === "function") {
                        param.setValueAtTime(param.value, now);
                    }
                }

                if (dur <= 0 || typeof param.linearRampToValueAtTime !== "function") {
                    if (typeof param.setValueAtTime === "function") {
                        param.setValueAtTime(target, now);
                    } else {
                        param.value = target;
                    }
                } else {
                    param.linearRampToValueAtTime(target, now + dur);
                }
            } catch (_) {
                param.value = target;
            }
        }

        function destroySource() {
            const old = source;
            source = null;
            if (!old) return;
            try { old.onended = null; } catch (_) { /* ignore */ }
            try { old.stop(); } catch (_) { /* already stopped */ }
            try { old.disconnect(); } catch (_) { /* ignore */ }
        }

        function playFrom(offsetSec, opts) {
            const options = opts || {};
            const loopStart = options.loopStart !== undefined ? options.loopStart : track.loopStart;
            const loopEnd = options.loopEnd !== undefined ? options.loopEnd : track.loopEnd;
            const showToastOnStart = options.showToastOnStart !== false;

            const bounds = validateLoopBounds(audioBuffer, loopStart, loopEnd);
            if (!bounds.valid) {
                warnOnce("invalid-bounds-" + loopStart + "-" + loopEnd, bounds.reason, bounds);
                return { ok: false, bounds };
            }

            if (!ctx || !gainNode) {
                return { ok: false, bounds, reason: "AudioContext not initialized" };
            }

            // Guarantee strictly one active BGM source node at a time.
            destroySource();

            const safeOffset = Math.max(0, Math.min(Number(offsetSec) || 0, Math.max(0, bounds.duration - 0.05)));

            let node;
            try {
                node = ctx.createBufferSource();
                node.buffer = audioBuffer;
                node.loop = true;
                node.loopStart = bounds.loopStart;
                node.loopEnd = bounds.loopEnd;
                node.connect(gainNode);
            } catch (err) {
                warnOnce("source-create", "Failed to create AudioBufferSourceNode:", err && err.message ? err.message : err);
                return { ok: false, bounds, reason: "Failed to create source node" };
            }

            source = node;
            node.onended = () => {
                // Only clear reference if this node is still the current owner.
                if (source === node) {
                    source = null;
                }
            };

            try {
                rampVolume(0, 0);
                node.start(0, safeOffset);
            } catch (err) {
                if (source === node) source = null;
                try { node.disconnect(); } catch (_) { /* ignore */ }
                warnOnce("source-start", "Failed to start BGM source:", err && err.message ? err.message : err);
                return { ok: false, bounds, reason: "Failed to start source" };
            }

            hasPlayedSuccessfully = true;
            rampVolume(VOLUME, FADE_SEC);

            if (showToastOnStart && !toastShown) {
                toastShown = true;
                showToast(track.title);
            }

            return { ok: true, bounds, offset: safeOffset };
        }

        function startOrResume(opts) {
            const fromGesture = !!(opts && opts.fromGesture);
            const gen = ++playGen;

            if (muted || isHidden()) {
                return Promise.resolve(false);
            }

            started = true;
            cancelSuspendTimer();

            const context = ensureContext();
            if (!context) {
                return Promise.resolve(false);
            }

            // CRITICAL (Safari / iOS): invoke ctx.resume() synchronously inside
            // the user-gesture call stack BEFORE awaiting fetch() or decode().
            const resumePromise = safeResumeContext();

            // If we already have an active source, just resume & ramp up without restarting intro.
            if (source && audioBuffer) {
                return resumePromise.then((running) => {
                    if (gen !== playGen || muted || isHidden()) return false;
                    if (!running) {
                        needsGestureRecovery = true;
                        return false;
                    }
                    needsGestureRecovery = false;
                    rampVolume(VOLUME, FADE_SEC);
                    return true;
                });
            }

            return loadTrack().then((buffer) => {
                if (gen !== playGen || muted || isHidden() || !buffer) {
                    return false;
                }

                return resumePromise.then((running) => {
                    if (gen !== playGen || muted || isHidden()) return false;
                    if (!running) {
                        return safeResumeContext();
                    }
                    return true;
                }).then((running) => {
                    if (gen !== playGen || muted || isHidden()) return false;
                    if (!running) {
                        needsGestureRecovery = true;
                        if (!fromGesture) {
                            warnOnce("resume-blocked", "AudioContext resume requires a user gesture.");
                        }
                        return false;
                    }

                    needsGestureRecovery = false;
                    if (source) {
                        rampVolume(VOLUME, FADE_SEC);
                        return true;
                    }

                    // Normal mode always starts at offset 0 so the intro plays once,
                    // then Web Audio loops [loopStart, loopEnd] continuously.
                    const result = playFrom(0, {
                        loopStart: track.loopStart,
                        loopEnd: track.loopEnd,
                        showToastOnStart: true
                    });
                    return result.ok;
                });
            });
        }

        function applyMute(opts) {
            const skipFade = !!(opts && opts.skipFade);
            syncButtonUI();
            cancelSuspendTimer();

            if (muted) {
                // Cancel any in-flight start/load playback continuation.
                ++playGen;

                if (ctx && gainNode) {
                    const fade = skipFade ? 0 : FADE_SEC;
                    rampVolume(0, fade);

                    if (ctx.state === "running") {
                        if (fade <= 0) {
                            safeSuspendContext();
                        } else {
                            suspendTimer = setTimeoutFn(() => {
                                suspendTimer = null;
                                if (muted && ctx && ctx.state === "running") {
                                    safeSuspendContext();
                                }
                            }, MUTE_SUSPEND_DELAY_MS);
                        }
                    }
                }
                return Promise.resolve(false);
            }

            if (isHidden()) {
                return Promise.resolve(false);
            }

            return startOrResume({ fromGesture: true });
        }

        function handleVisibilityChange() {
            if (!doc) return;

            if (isHidden()) {
                cancelSuspendTimer();
                // Prevent any in-flight initial load from starting while hidden,
                // while preserving any existing active source position for resume.
                if (!source) {
                    ++playGen;
                }
                if (ctx && ctx.state === "running") {
                    rampVolume(0, 0.05);
                    safeSuspendContext();
                }
                return;
            }

            // Tab returned to visible: resume without restarting intro if already started.
            if (muted || (!started && !source) || visibilityResuming) {
                return;
            }

            visibilityResuming = true;
            startOrResume({ fromGesture: false }).finally(() => {
                visibilityResuming = false;
            });
        }

        function handleUserGesture() {
            if (muted || isHidden()) return;
            if (!started || needsGestureRecovery || !source || (ctx && ctx.state !== "running")) {
                startOrResume({ fromGesture: true });
            }
        }

        function handleButtonClick() {
            muted = !muted;
            persistMute();
            applyMute({ skipFade: false });
        }

        function setMuted(value) {
            const nextMuted = !!value;
            muted = nextMuted;
            persistMute();
            return applyMute({ skipFade: false });
        }

        // Phase 2: Loop Tuning / Debug API (session-only overrides)
        function testLoop(start, end) {
            const loopStart = Number(start);
            const loopEnd = Number(end);
            const gen = ++playGen;

            const context = ensureContext();
            if (!context) {
                return Promise.resolve({ ok: false, reason: "Web Audio API unavailable" });
            }

            cancelSuspendTimer();
            const resumePromise = safeResumeContext();

            return loadTrack().then((buffer) => {
                if (gen !== playGen) {
                    return { ok: false, reason: "Superseded by a newer playback command" };
                }

                const bounds = validateLoopBounds(buffer, loopStart, loopEnd);
                if (logger && typeof logger.info === "function") {
                    logger.info(
                        `TaoPat BGM testLoop: duration=${bounds.duration.toFixed(3)}s, ` +
                        `loopStart=${loopStart}s, loopEnd=${loopEnd}s, ` +
                        `loopLength=${bounds.loopLength.toFixed(3)}s, status=${bounds.reason}`
                    );
                }

                if (!bounds.valid) {
                    if (logger && typeof logger.warn === "function") {
                        logger.warn("TaoPat BGM testLoop rejected:", bounds.reason);
                    }
                    return Object.assign({ ok: false, contextState: ctx ? ctx.state : "none" }, bounds);
                }

                return resumePromise.then((running) => {
                    if (gen !== playGen) {
                        return { ok: false, reason: "Superseded by a newer playback command" };
                    }
                    if (!running) {
                        if (logger && typeof logger.warn === "function") {
                            logger.warn(
                                "TaoPat BGM testLoop: browser blocked AudioContext.resume() from console. " +
                                "Click the page first, then call TaoMusic.testLoop(start, end) again."
                            );
                        }
                        needsGestureRecovery = true;
                        return Object.assign(
                            { ok: false, reason: "AudioContext resume blocked by browser autoplay policy", contextState: ctx ? ctx.state : "none" },
                            bounds
                        );
                    }

                    // Apply session-only tuning overrides.
                    track.loopStart = bounds.loopStart;
                    track.loopEnd = bounds.loopEnd;
                    muted = false;
                    started = true;
                    syncButtonUI();

                    const previewOffset = Math.max(bounds.loopStart, bounds.loopEnd - TEST_LOOP_LEAD_SEC);
                    const result = playFrom(previewOffset, {
                        loopStart: bounds.loopStart,
                        loopEnd: bounds.loopEnd,
                        showToastOnStart: false
                    });

                    return Object.assign({
                        ok: result.ok,
                        previewOffset,
                        contextState: ctx ? ctx.state : "none"
                    }, bounds);
                });
            });
        }

        function resetLoop() {
            track.loopStart = DEFAULT_TRACK.loopStart;
            track.loopEnd = DEFAULT_TRACK.loopEnd;
            if (source && audioBuffer) {
                const bounds = validateLoopBounds(audioBuffer, track.loopStart, track.loopEnd);
                if (bounds.valid) {
                    source.loopStart = bounds.loopStart;
                    source.loopEnd = bounds.loopEnd;
                }
            }
            return {
                loopStart: track.loopStart,
                loopEnd: track.loopEnd
            };
        }

        function getDebugInfo() {
            const bounds = audioBuffer
                ? validateLoopBounds(audioBuffer, track.loopStart, track.loopEnd)
                : null;
            return {
                track: Object.assign({}, track),
                defaults: Object.assign({}, DEFAULT_TRACK),
                muted,
                started,
                hasPlayedSuccessfully,
                hasBuffer: !!audioBuffer,
                hasSource: !!source,
                bufferDuration: audioBuffer ? audioBuffer.duration : 0,
                contextState: ctx ? ctx.state : "uninitialized",
                needsGestureRecovery,
                loopValidation: bounds
            };
        }

        function dispose() {
            ++playGen;
            cancelSuspendTimer();
            clearToastTimers();
            destroySource();
            if (win && typeof win.removeEventListener === "function") {
                GESTURE_EVENTS.forEach((type) => win.removeEventListener(type, handleUserGesture, true));
            }
            if (doc && typeof doc.removeEventListener === "function") {
                doc.removeEventListener("visibilitychange", handleVisibilityChange);
            }
            if (btn && typeof btn.removeEventListener === "function") {
                btn.removeEventListener("click", handleButtonClick);
            }
            if (ctx && typeof ctx.close === "function") {
                try { ctx.close(); } catch (_) { /* ignore */ }
            }
        }

        // Wire browser listeners (never autoplay on load).
        if (win && typeof win.addEventListener === "function") {
            GESTURE_EVENTS.forEach((type) => {
                win.addEventListener(type, handleUserGesture, { passive: true, capture: true });
            });
            win.addEventListener("pagehide", () => {
                cancelSuspendTimer();
                clearToastTimers();
            });
        }

        if (doc && typeof doc.addEventListener === "function") {
            doc.addEventListener("visibilitychange", handleVisibilityChange);
        }

        if (btn && typeof btn.addEventListener === "function") {
            btn.addEventListener("click", handleButtonClick);
        }

        syncButtonUI();

        return {
            isMuted: () => muted,
            setMuted,
            testLoop,
            resetLoop,
            getDebugInfo,
            get tracks() { return [Object.assign({}, track)]; },
            // Internal lifecycle hooks exposed on controller for deterministic unit testing
            _internal: {
                ensureContext,
                loadTrack,
                decode,
                startOrResume,
                playFrom,
                rampVolume,
                applyMute,
                showToast,
                handleVisibilityChange,
                handleUserGesture,
                destroySource,
                dispose,
                getContext: () => ctx,
                getGainNode: () => gainNode,
                getSource: () => source,
                getBuffer: () => audioBuffer
            }
        };
    }

    // Browser auto-bootstrap
    if (typeof window !== "undefined" && typeof document !== "undefined") {
        const controller = createMusicController({
            window,
            document,
            fetch: typeof fetch === "function" ? fetch.bind(window) : null,
            localStorage: (() => { try { return window.localStorage; } catch (_) { return null; } })(),
            navigator: typeof navigator !== "undefined" ? navigator : {},
            console,
            setTimeout: window.setTimeout.bind(window),
            clearTimeout: window.clearTimeout.bind(window),
            requestAnimationFrame: typeof window.requestAnimationFrame === "function"
                ? window.requestAnimationFrame.bind(window)
                : undefined
        });

        window.TaoMusic = {
            isMuted: controller.isMuted,
            setMuted: controller.setMuted,
            testLoop: controller.testLoop,
            resetLoop: controller.resetLoop,
            getDebugInfo: controller.getDebugInfo,
            get tracks() { return controller.tracks; }
        };
    }

    if (typeof module !== "undefined" && module.exports) {
        module.exports = {
            DEFAULT_TRACK,
            VOLUME,
            FADE_SEC,
            MUTE_SUSPEND_DELAY_MS,
            TOAST_MS,
            STORAGE_KEY,
            validateLoopBounds,
            createMusicController
        };
    }
})(typeof window !== "undefined" ? window : globalThis);
