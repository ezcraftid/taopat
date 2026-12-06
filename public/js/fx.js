// public/js/fx.js
// Pat effect (sprite hand + squash & stretch), audio, and Quiet Mode support.
// Fail-safe: assets that do not exist are ignored without errors.
(() => {
    "use strict";

    const IMG_DIR = "assets/img/";
    const AUDIO_DIR = "assets/audio/";
    const asset = (path) => (window.TaoCore && window.TaoCore.assetUrl
        ? window.TaoCore.assetUrl(path) : path);

    const CONFIG = {
        images: {
            base: "tao-base.png",
            happy: "tao-happy.png",
            combo: "tao-combo.png",
            milestone: "tao-milestone.png",
            offline: "tao-offline.png",
            sleepy: "tao-sleepy.png"
        },
        faceFallback: { happy: "base", combo: "happy", milestone: "happy", offline: "base", sleepy: "base" },
        sprite: { file: "patpat.png", frames: 5 },
        audio: {
            pat: ["pat.ogg", "pat1.ogg", "pat2.ogg"],
            milestone: ["milestone-01.mp3", "milestone-02.mp3", "milestone-03.mp3"],
            hello: ["hello-01.mp3"],
            idle: ["idle-01.mp3", "idle-02.mp3", "idle-03.mp3"],
            combo: ["combo-01.mp3", "combo-02.mp3", "combo-03.mp3",
                    "combo-04.mp3", "combo-05.mp3", "combo-06.mp3"],
            hype: ["hype-01.mp3", "hype-02.mp3", "hype-03.mp3"],
            gift: ["gift-01.mp3", "gift-02.mp3", "gift-03.mp3"],
            stamp: ["stamp-01.mp3", "stamp-02.mp3"],
            lowHp: ["lowhp-01.mp3"],
            healed: ["healed-01.mp3"]
        },
        milestones: [100, 500, 1000, 2500, 5000],
        milestoneEvery: 10000,
        volume: 0.85,
        stampGain: 1.2,
        avoidImmediateRepeat: true,
        maxPatVoices: 6,
        patDurationMs: 260,
        handHoldMs: 320,
        happyHoldMs: 320,
        comboFaceHoldMs: 700,
        milestoneFaceHoldMs: 1400,
        ringMs: 800,
        celebrationCooldownMs: 2500,
        sleepyAfterMs: 30000,
        idleAfterMs: 20000,
        idleVoiceCooldownMs: 45000
    };

    const character = document.getElementById("character");
    const stage = document.getElementById("characterStage");
    const characterImg = document.getElementById("characterImg");
    const characterFallback = document.getElementById("characterFallback");
    const patHand = document.getElementById("patHand");
    const patHandSprite = document.getElementById("patHandSprite");
    const fxRing = document.getElementById("fxRing");
    const muteBtn = document.getElementById("muteBtn");
    const quietBtn = document.getElementById("quietBtn");
    const fxLayer = document.getElementById("fxLayer");

    if (!character || !stage || !characterImg || !characterFallback ||
        !patHand || !patHandSprite || !fxRing || !muteBtn) {
        window.TaoFX = {
            onTap() {}, onConnect() {}, onDisconnect() {}, onComboEnd() {},
            onGift() {}, onStampShow() {}, celebrate() {}, isReducedMotion: () => false
        };
        return;
    }

    // ------------------------------------------------------
    // MOTION & QUIET MODE (reactive to OS preference + user toggle)
    // ------------------------------------------------------
    const motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    let osReduceMotion = !!(motionQuery && motionQuery.matches);
    let quietMode = false;
    try { quietMode = localStorage.getItem("tao-quiet") === "1"; } catch (_) { /* ignore */ }

    function isReducedMotion() {
        return osReduceMotion || quietMode;
    }

    function applyQuietUI() {
        document.body.classList.toggle("is-quiet", quietMode);
        if (quietBtn) {
            quietBtn.setAttribute("aria-pressed", String(quietMode));
            quietBtn.setAttribute("aria-label", quietMode ? "Disable quiet mode" : "Enable quiet mode");
            const stateEl = quietBtn.querySelector(".menu-item-state");
            if (stateEl) stateEl.textContent = quietMode ? "On" : "Off";
        }
    }

    if (motionQuery) {
        const onMotionChange = (e) => { osReduceMotion = !!e.matches; };
        if (typeof motionQuery.addEventListener === "function") {
            motionQuery.addEventListener("change", onMotionChange);
        } else if (typeof motionQuery.addListener === "function") {
            motionQuery.addListener(onMotionChange);
        }
    }

    // ------------------------------------------------------
    // MUTE (persisted)
    // ------------------------------------------------------
    let muted = false;
    try { muted = localStorage.getItem("tao-muted") === "1"; } catch (_) { /* ignore */ }

    function isAudioSilenced() {
        return muted || quietMode;
    }

    // ------------------------------------------------------
    // AUDIO (Web Audio API: lazy-loaded to avoid wasted bandwidth when muted)
    // ------------------------------------------------------
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const buffers = new Map();
    const loadingFiles = new Set();
    const lastPicked = {};
    const patVoices = [];
    const audioErrors = [];
    let ctx = null;
    let gain = null;
    let currentVoice = null;
    let patAudioLoaded = false;
    let fullAudioLoaded = false;

    const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

    function setAudioSessionPlayback() {
        try {
            if (navigator.audioSession) navigator.audioSession.type = "playback";
        } catch (_) { /* ignore */ }
    }
    setAudioSessionPlayback();

    const SILENT_WAV = "data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==";
    let silentEl = null;

    function startSilentElement() {
        if (!IS_IOS || silentEl) return;
        try {
            silentEl = document.createElement("audio");
            silentEl.src = SILENT_WAV;
            silentEl.loop = true;
            silentEl.preload = "auto";
            silentEl.setAttribute("playsinline", "");
            silentEl.setAttribute("x-webkit-airplay", "deny");
            silentEl.volume = 0.01;
            const p = silentEl.play();
            if (p && p.catch) p.catch((e) => { audioErrors.push("silent: " + e.name); silentEl = null; });
        } catch (e) { audioErrors.push("silent: " + e.message); silentEl = null; }
    }

    const CAN_OGG = (() => {
        try {
            return document.createElement("audio")
                .canPlayType('audio/ogg; codecs="vorbis"') !== "";
        } catch (_) { return false; }
    })();

    function urlFor(file, forceMp3) {
        const useMp3 = file.endsWith(".ogg") && (forceMp3 || !CAN_OGG);
        return asset(AUDIO_DIR + (useMp3 ? file.replace(/\.ogg$/, ".mp3") : file));
    }

    function decode(data) {
        return new Promise((resolve, reject) => {
            const p = ctx.decodeAudioData(data, resolve, reject);
            if (p && p.catch) p.catch(reject);
        });
    }

    async function fetchAndDecode(url) {
        const res = await fetch(url);
        if (!res.ok) throw new Error(res.status + " " + url);
        return decode(await res.arrayBuffer());
    }

    async function loadAudio(file) {
        if (!ctx || buffers.has(file) || loadingFiles.has(file)) return;
        loadingFiles.add(file);
        try {
            buffers.set(file, await fetchAndDecode(urlFor(file, false)));
            return;
        } catch (e) {
            if (!/^404/.test(String(e.message)) && file.endsWith(".ogg") && CAN_OGG) {
                try { buffers.set(file, await fetchAndDecode(urlFor(file, true))); return; }
                catch (e2) { audioErrors.push(file + ": " + (e2.message || e2.name)); return; }
            }
            if (!/^404/.test(String(e.message))) audioErrors.push(file + ": " + (e.message || e.name));
        } finally {
            loadingFiles.delete(file);
        }
    }

    function ensureAudioContext() {
        if (ctx || !AudioCtx) return;
        try {
            ctx = new AudioCtx();
            gain = ctx.createGain();
            gain.gain.value = isAudioSilenced() ? 0 : CONFIG.volume;
            gain.connect(ctx.destination);
        } catch (e) {
            audioErrors.push("ctx: " + e.message);
            ctx = null;
        }
    }

    function preloadPatAudio() {
        if (patAudioLoaded || isAudioSilenced()) return;
        ensureAudioContext();
        if (!ctx) return;
        patAudioLoaded = true;
        CONFIG.audio.pat.forEach(loadAudio);
        CONFIG.audio.stamp.forEach(loadAudio);
    }

    function preloadAllAudio() {
        if (fullAudioLoaded || isAudioSilenced()) return;
        preloadPatAudio();
        if (!ctx) return;
        fullAudioLoaded = true;
        Object.values(CONFIG.audio).flat().forEach(loadAudio);
    }

    // Light preload of core tap SFX only when unmuted; voices load on first gesture.
    if (!isAudioSilenced()) {
        preloadPatAudio();
    }

    let silentBufferPlayed = false;
    const UNLOCK_EVENTS = ["pointerdown", "pointerup", "touchstart", "touchend", "click", "keydown"];

    function unlockAudio() {
        if (isAudioSilenced()) return;
        setAudioSessionPlayback();
        startSilentElement();
        preloadAllAudio();
        if (!ctx) return;

        if (ctx.state !== "running") {
            try { ctx.resume().catch(() => {}); } catch (_) { /* ignore */ }
        }

        if (!silentBufferPlayed) {
            try {
                const b = ctx.createBuffer(1, 1, 22050);
                const s = ctx.createBufferSource();
                s.buffer = b;
                s.connect(ctx.destination);
                s.start(0);
                silentBufferPlayed = true;
            } catch (_) { /* ignore */ }
        }

        // On non-iOS browsers, once running we can remove redundant global listeners.
        if (!IS_IOS && ctx.state === "running") {
            UNLOCK_EVENTS.forEach((type) => window.removeEventListener(type, unlockAudio, true));
        }
    }

    UNLOCK_EVENTS.forEach((type) => {
        window.addEventListener(type, unlockAudio, { passive: true, capture: true });
    });

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && ctx && !isAudioSilenced() && ctx.state !== "running") {
            try { ctx.resume().catch(() => {}); } catch (_) { /* ignore */ }
        }
    });

    function pickBuffer(group) {
        const ready = (CONFIG.audio[group] || []).filter((file) => buffers.has(file));
        if (!ready.length) return null;

        let pool = ready;
        if (CONFIG.avoidImmediateRepeat && ready.length > 1) {
            pool = ready.filter((file) => file !== lastPicked[group]);
        }

        const file = pool[Math.floor(Math.random() * pool.length)];
        lastPicked[group] = file;
        return buffers.get(file);
    }

    function playPat() {
        if (!ctx || isAudioSilenced()) return;
        const buffer = pickBuffer("pat");
        if (!buffer) return;

        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(gain);
        source.onended = () => {
            const i = patVoices.indexOf(source);
            if (i !== -1) patVoices.splice(i, 1);
        };
        source.start();
        patVoices.push(source);

        while (patVoices.length > CONFIG.maxPatVoices) {
            try { patVoices.shift().stop(); } catch (_) { /* ignore */ }
        }
    }

    let lastStampAt = 0;
    function playStamp() {
        if (!ctx || isAudioSilenced()) return;
        const now = performance.now();
        if (now - lastStampAt < 150) return;
        lastStampAt = now;
        const buffer = pickBuffer("stamp");
        if (!buffer) return;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        const boost = ctx.createGain();
        boost.gain.value = CONFIG.stampGain;
        source.connect(boost);
        boost.connect(gain);
        source.start();
    }

    function playVoice(group, { interrupt = false, passive = false } = {}) {
        if (!ctx || isAudioSilenced()) return false;
        if (passive && ctx.state !== "running") return false;
        if (currentVoice && !interrupt) return false;

        const buffer = pickBuffer(group);
        if (!buffer) return false;

        if (currentVoice) {
            try { currentVoice.stop(); } catch (_) { /* ignore */ }
        }

        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(gain);
        source.onended = () => {
            if (currentVoice === source) currentVoice = null;
        };
        source.start();
        currentVoice = source;
        return true;
    }

    function stopAllVoices() {
        if (gain) gain.gain.value = isAudioSilenced() ? 0 : CONFIG.volume;
        if (isAudioSilenced()) {
            if (currentVoice) { try { currentVoice.stop(); } catch (_) { /* ignore */ } }
            patVoices.splice(0).forEach((s) => { try { s.stop(); } catch (_) { /* ignore */ } });
        }
    }

    // ------------------------------------------------------
    // FACES
    // ------------------------------------------------------
    const faces = {};
    let faceMode = "base";
    let faceFlash = null;
    let faceTimer = null;
    let currentFace = "-";
    let offline = false;

    function resolveFace(name) {
        let n = name;
        for (let i = 0; i < 4 && n && !faces[n]; i++) n = CONFIG.faceFallback[n];
        return n && faces[n] ? n : "base";
    }

    function renderFace() {
        const shown = resolveFace(faceFlash || faceMode);
        const src = faces[shown];

        if (!src) {
            characterImg.hidden = true;
            characterFallback.hidden = false;
            return;
        }
        if (characterImg.getAttribute("src") !== src) {
            characterImg.setAttribute("src", src);
        }
        characterImg.hidden = false;
        characterFallback.hidden = true;
        currentFace = shown;
    }

    function setFaceMode(mode) {
        faceMode = mode;
        renderFace();
    }

    function flashFace(name, ms) {
        faceFlash = name;
        renderFace();
        clearTimeout(faceTimer);
        faceTimer = setTimeout(() => { faceFlash = null; renderFace(); }, ms);
    }

    Object.entries(CONFIG.images).forEach(([name, file]) => {
        const probe = new Image();
        probe.onload = () => {
            faces[name] = asset(IMG_DIR + file);
            renderFace();
        };
        probe.src = asset(IMG_DIR + file);
    });

    let spriteReady = false;
    (() => {
        const { file, frames } = CONFIG.sprite;
        const probe = new Image();
        probe.onload = () => {
            const frameW = probe.naturalWidth / frames;
            patHand.style.setProperty("--hand-ar", `${frameW} / ${probe.naturalHeight}`);
            patHandSprite.style.backgroundImage = `url("${asset(IMG_DIR + file)}")`;
            patHandSprite.style.backgroundSize = `${frames * 100}% 100%`;
            patHandSprite.hidden = false;
            spriteReady = true;
        };
        probe.src = asset(IMG_DIR + file);
    })();

    // ------------------------------------------------------
    // PAT ANIMATION
    // ------------------------------------------------------
    let stageAnim = null;
    let handAnim = null;
    let spriteAnim = null;
    let ringAnim = null;
    let handTimer = null;

    function pat(power) {
        if (!isReducedMotion()) {
            const sx = 1 + 0.07 * power;
            const sy = 1 - 0.12 * power;

            if (stageAnim) stageAnim.cancel();
            stageAnim = stage.animate([
                { transform: "scale(1, 1)" },
                { transform: `scale(${sx}, ${sy})`, offset: 0.4 },
                { transform: `scale(${1 - 0.03 * power}, ${1 + 0.04 * power})`, offset: 0.72 },
                { transform: "scale(1, 1)" }
            ], { duration: CONFIG.patDurationMs, easing: "ease-out" });

            if (handAnim) handAnim.cancel();
            handAnim = patHand.animate([
                { transform: "translateY(-30%) rotate(-8deg)" },
                { transform: "translateY(14%) rotate(3deg)", offset: 0.4 },
                { transform: "translateY(-12%) rotate(-3deg)", offset: 0.72 },
                { transform: "translateY(-30%) rotate(-8deg)" }
            ], { duration: CONFIG.patDurationMs, easing: "ease-out" });

            if (spriteReady) {
                if (spriteAnim) spriteAnim.cancel();
                spriteAnim = patHandSprite.animate(
                    [{ backgroundPositionX: "0%" }, { backgroundPositionX: "100%" }],
                    { duration: CONFIG.patDurationMs, easing: `steps(${CONFIG.sprite.frames}, jump-none)` }
                );
            }
        }

        patHand.classList.add("is-visible");
        clearTimeout(handTimer);
        handTimer = setTimeout(() => patHand.classList.remove("is-visible"), CONFIG.handHoldMs);
    }

    // ------------------------------------------------------
    // INK EFFECTS (flecks and paper ghosts, capped, skipped under reduced motion)
    // ------------------------------------------------------
    const MAX_FLECKS = 28;
    const MAX_GHOSTS = 4;
    let flecksAlive = 0;
    let ghostsAlive = 0;

    const GHOST_SVG =
        '<svg viewBox="0 0 24 28" aria-hidden="true">' +
        '<path d="M12 1.5C6.8 1.5 3 5.4 3 10.6V26l3-2.4 3 2.4 3-2.4 3 2.4 3-2.4 3 2.4V10.6C21 5.4 17.2 1.5 12 1.5z"/>' +
        '<circle cx="9" cy="11" r="1.6"/><circle cx="15" cy="11" r="1.6"/></svg>';

    function spawnFlecks(count) {
        if (!fxLayer || isReducedMotion()) return;
        const unit = Math.max(character.clientWidth, 240) / 400;

        for (let i = 0; i < count && flecksAlive < MAX_FLECKS; i++) {
            const el = document.createElement("i");
            const color = Math.random() < 0.5 ? 0 : (Math.random() < 0.6 ? 1 : 2);
            el.className = "fleck c" + color + " s" + Math.floor(Math.random() * 3);
            fxLayer.appendChild(el);
            flecksAlive++;

            const dx = (Math.random() < 0.5 ? -1 : 1) * (30 + Math.random() * 110) * unit;
            const up = -(20 + Math.random() * 55) * unit;
            const fall = (50 + Math.random() * 70) * unit;
            const spin = (Math.random() * 2 - 1) * 260;

            const anim = el.animate([
                { transform: "translate(-50%, -50%) rotate(0deg)", opacity: 1 },
                { transform: `translate(calc(-50% + ${dx * 0.6}px), calc(-50% + ${up}px)) rotate(${spin / 2}deg)`,
                  opacity: 1, offset: 0.4 },
                { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${fall}px)) rotate(${spin}deg)`, opacity: 0 }
            ], { duration: 380 + Math.random() * 260, easing: "cubic-bezier(.2,.7,.4,1)" });

            let gone = false;
            const done = () => {
                if (gone) return;
                gone = true;
                el.remove();
                flecksAlive--;
            };
            anim.onfinish = done;
            anim.oncancel = done;
        }
    }

    function spawnGhosts(count) {
        if (!fxLayer || isReducedMotion()) return;
        const rise = character.clientHeight * 0.75;
        const unit = Math.max(character.clientWidth, 240) / 400;

        for (let i = 0; i < count && ghostsAlive < MAX_GHOSTS; i++) {
            const el = document.createElement("div");
            el.className = "ghost";
            el.innerHTML = GHOST_SVG;
            el.style.left = (22 + Math.random() * 56) + "%";
            fxLayer.appendChild(el);
            ghostsAlive++;

            const sway = (Math.random() < 0.5 ? -1 : 1) * (14 + Math.random() * 18) * unit;
            const anim = el.animate([
                { transform: "translate(-50%, 0) scale(.7)", opacity: 0 },
                { transform: `translate(calc(-50% + ${sway}px), ${-rise * 0.25}px) scale(1)`, opacity: 1, offset: 0.18 },
                { transform: `translate(calc(-50% - ${sway}px), ${-rise * 0.6}px) scale(1)`, opacity: 1, offset: 0.6 },
                { transform: `translate(-50%, ${-rise}px) scale(.95)`, opacity: 0 }
            ], { duration: 1500, delay: i * 110, easing: "ease-out", fill: "backwards" });

            let gone = false;
            const done = () => {
                if (gone) return;
                gone = true;
                el.remove();
                ghostsAlive--;
            };
            anim.onfinish = done;
            anim.oncancel = done;
        }
    }

    function pulseRing() {
        if (isReducedMotion()) return;
        if (ringAnim) ringAnim.cancel();
        ringAnim = fxRing.animate([
            { transform: "scale(0.6)", opacity: 0.9 },
            { transform: "scale(1.7)", opacity: 0 }
        ], { duration: CONFIG.ringMs, easing: "ease-out" });
    }

    let lastCelebrationAt = -Infinity;
    function celebrate(intensity = "rare") {
        const now = performance.now();
        if (now - lastCelebrationAt < CONFIG.celebrationCooldownMs) return;
        lastCelebrationAt = now;

        flashFace("milestone", CONFIG.milestoneFaceHoldMs);
        if (isReducedMotion()) return;

        pulseRing();
        spawnFlecks(intensity === "legendary" ? 12 : 8);
        spawnGhosts(intensity === "legendary" ? 3 : 2);
    }

    // ------------------------------------------------------
    // TAP
    // ------------------------------------------------------
    let hasInteracted = false;
    let greeted = false;
    let lastTapAt = performance.now();
    let lastIdleVoiceAt = 0;

    function isMilestone(total) {
        return CONFIG.milestones.includes(total) ||
            (total >= CONFIG.milestoneEvery && total % CONFIG.milestoneEvery === 0);
    }

    const NO_GAME = { combo: 0, tier: 0, tierUp: false, rate: 0 };

    function onTap(totalTaps) {
        hasInteracted = true;
        lastTapAt = performance.now();
        unlockAudio();

        if (faceMode === "sleepy") setFaceMode(offline ? "offline" : "base");

        playPat();

        let game = NO_GAME;
        try { if (window.TaoGame) game = window.TaoGame.onTap(totalTaps) || NO_GAME; }
        catch (_) { game = NO_GAME; }

        const milestone = isMilestone(totalTaps);
        const tier = game.tier || 0;

        const candidates = [];
        if (milestone) candidates.push("milestone");
        if (!greeted) candidates.push("hello");
        if (game.tierUp) candidates.push(tier >= 3 ? "hype" : "combo");

        for (const group of candidates) {
            if (playVoice(group, { interrupt: true })) {
                if (group === "hello") greeted = true;
                break;
            }
        }

        let power = 1 + Math.min(tier, 3) * 0.12;
        let face = tier >= 2 ? "combo" : "happy";
        let faceMs = tier >= 2 ? CONFIG.comboFaceHoldMs : CONFIG.happyHoldMs;
        let flecks = (game.rate || 0) >= 10 ? 2 : 4;

        if (milestone) {
            power = 2;
            face = "milestone";
            faceMs = CONFIG.milestoneFaceHoldMs;
            flecks += 6;
            pulseRing();
        }

        if (game.tierUp) {
            flecks += 4;
            spawnGhosts(Math.min(tier, 3));
        }

        pat(power);
        flashFace(face, faceMs);
        spawnFlecks(flecks);
    }

    function onGift() {
        playVoice("gift", { interrupt: true });
    }

    function onComboEnd() {
        if (faceFlash === "combo") {
            clearTimeout(faceTimer);
            faceFlash = null;
            renderFace();
        }
    }

    // ------------------------------------------------------
    // CONNECTION
    // ------------------------------------------------------
    let wasDisconnected = false;

    function onDisconnect() {
        wasDisconnected = true;
        offline = true;
        character.classList.add("is-offline");
        setFaceMode("offline");
        playVoice("lowHp", { interrupt: true, passive: true });
    }

    function onConnect() {
        offline = false;
        character.classList.remove("is-offline");
        setFaceMode("base");
        if (!wasDisconnected) return;
        wasDisconnected = false;
        playVoice("healed", { interrupt: true, passive: true });
    }

    // ------------------------------------------------------
    // IDLE
    // ------------------------------------------------------
    const idleInterval = setInterval(() => {
        if (document.visibilityState !== "visible") return;

        const now = performance.now();
        const idleFor = now - lastTapAt;

        if (idleFor >= CONFIG.sleepyAfterMs && faceMode === "base" && !offline) {
            setFaceMode("sleepy");
        }

        if (!hasInteracted || isAudioSilenced()) return;
        if (idleFor < CONFIG.idleAfterMs) return;
        if (now - lastIdleVoiceAt < CONFIG.idleVoiceCooldownMs) return;

        if (playVoice("idle", { passive: true })) lastIdleVoiceAt = now;
    }, 1000);

    window.addEventListener("pagehide", () => {
        clearInterval(idleInterval);
        clearTimeout(faceTimer);
        clearTimeout(handTimer);
    });

    // ------------------------------------------------------
    // MUTE & QUIET BUTTONS
    // ------------------------------------------------------
    function renderMute() {
        muteBtn.setAttribute("aria-pressed", String(muted));
        muteBtn.setAttribute("aria-label", muted ? "Unmute game sounds" : "Mute game sounds");
        const stateEl = muteBtn.querySelector(".menu-item-state");
        if (stateEl) stateEl.textContent = muted ? "Off" : "On";
    }

    muteBtn.addEventListener("click", () => {
        muted = !muted;
        try { localStorage.setItem("tao-muted", muted ? "1" : "0"); } catch (_) { /* ignore */ }
        if (!muted) preloadAllAudio();
        stopAllVoices();
        renderMute();
    });

    if (quietBtn) {
        quietBtn.addEventListener("click", () => {
            quietMode = !quietMode;
            try { localStorage.setItem("tao-quiet", quietMode ? "1" : "0"); } catch (_) { /* ignore */ }
            if (!quietMode && !muted) preloadAllAudio();
            stopAllVoices();
            if (window.TaoMusic && typeof window.TaoMusic.setMuted === "function" && quietMode) {
                window.TaoMusic.setMuted(true);
            }
            applyQuietUI();
        });
    }

    renderMute();
    applyQuietUI();

    if (/[?&]debug\b/.test(location.search)) {
        const box = document.createElement("pre");
        box.style.cssText = "position:fixed;left:8px;top:8px;z-index:99;margin:0;padding:8px;" +
            "background:#000c;color:#9f9;font:11px/1.35 monospace;max-width:92vw;" +
            "white-space:pre-wrap;pointer-events:none";
        document.body.appendChild(box);
        const total = Object.values(CONFIG.audio).flat().length;
        setInterval(() => {
            box.textContent =
                "ctx: " + (ctx ? ctx.state : "none") + "\n" +
                "ios: " + IS_IOS + "  ogg: " + CAN_OGG + "  quiet: " + quietMode + "\n" +
                "audioSession: " + (navigator.audioSession ? navigator.audioSession.type : "n/a") + "\n" +
                "buffers: " + buffers.size + "/" + total + "  (pat: " +
                    CONFIG.audio.pat.filter((f) => buffers.has(f)).length + "/3)\n" +
                "muted: " + muted + "  face: " + currentFace + "\n" +
                "faces: " + (Object.keys(faces).join(",") || "-") + "\n" +
                "game: " + (window.TaoGame ? ("combo " + window.TaoGame.combo + " tier " + window.TaoGame.tier) : "none") + "\n" +
                "last pat: " + (lastPicked.pat || "-") + "\n" +
                "errors: " + (audioErrors.slice(-4).join(" | ") || "-");
        }, 400);
    }

    window.TaoFX = {
        onTap,
        onConnect,
        onDisconnect,
        onComboEnd,
        onGift,
        onStampShow: playStamp,
        celebrate,
        isReducedMotion,
        isQuietMode: () => quietMode,
        get lastPatFile() { return lastPicked.pat || null; }
    };
})();
