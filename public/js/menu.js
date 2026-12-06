// public/js/menu.js
// Accessible disclosure popover for secondary actions.
// Uses standard button/link semantics (no partial ARIA role="menu"), closes on
// outside clicks and Escape, and keeps toggle switches open for convenience.
(() => {
    "use strict";

    const menu = document.getElementById("menu");
    const btn = document.getElementById("menuBtn");
    const panel = document.getElementById("menuPanel");
    const boardBtn = document.getElementById("boardMenuBtn");

    if (!menu || !btn || !panel) return;

    function isOpen() {
        return menu.dataset.open === "true";
    }

    function setOpen(open) {
        menu.dataset.open = String(open);
        panel.hidden = !open;
        btn.setAttribute("aria-expanded", String(open));
        btn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    }

    setOpen(false);

    btn.addEventListener("click", () => setOpen(!isOpen()));

    // Close when clicking outside the menu.
    document.addEventListener("pointerdown", (event) => {
        if (!isOpen()) return;
        if (menu.contains(event.target)) return;
        setOpen(false);
    });

    // Escape closes and returns focus to the menu button.
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && isOpen()) {
            setOpen(false);
            btn.focus();
        }
    });

    // Toggles stay open so multiple preferences can be adjusted in one visit;
    // navigation / sheet items close the popover.
    const KEEP_OPEN_IDS = new Set(["muteBtn", "musicBtn", "quietBtn"]);
    panel.addEventListener("click", (event) => {
        const item = event.target.closest(".menu-item");
        if (!item) return;
        if (KEEP_OPEN_IDS.has(item.id)) return;
        setOpen(false);
    });

    if (boardBtn) {
        boardBtn.addEventListener("click", () => {
            if (window.TaoBoard && typeof window.TaoBoard.toggle === "function") {
                window.TaoBoard.toggle();
            }
            setOpen(false);
        });
    }

    window.TaoMenu = {
        isOpen,
        open: () => setOpen(true),
        close: () => setOpen(false),
        focusTrigger: () => btn.focus()
    };
})();
