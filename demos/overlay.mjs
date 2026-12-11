/** Shared by the demo recorders. */
// Captions, and a badge for each key chord (letters are visible as they're typed).
export const overlay = () => {
  addEventListener("DOMContentLoaded", () => {
    const cap = document.createElement("div");
    cap.style.cssText = "position:fixed;z-index:99999;left:50%;bottom:28px;transform:translateX(-50%);background:#16181d;color:#fff;font:600 18px Inter,system-ui,sans-serif;padding:8px 16px;border-radius:8px;opacity:0;transition:opacity .2s;pointer-events:none;white-space:nowrap";
    document.body.appendChild(cap);
    window.__caption = (t, ms = 1600) => { cap.textContent = t; cap.style.opacity = "1"; clearTimeout(window.__capT); window.__capT = setTimeout(() => (cap.style.opacity = "0"), ms); };
    const keys = document.createElement("div");
    keys.style.cssText = "position:fixed;z-index:99999;left:22px;bottom:24px;display:flex;gap:6px;pointer-events:none";
    document.body.appendChild(keys);
    const names = { Enter: "Enter ↵", Tab: "Tab ⇥", Escape: "Esc", ArrowDown: "↓", ArrowUp: "↑", Backspace: "⌫", " ": "Space" };
    addEventListener("keydown", (e) => {
      if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
      const special = names[e.key] || e.ctrlKey || e.metaKey || e.key === "/";
      if (!special) return;
      const label = (e.ctrlKey || e.metaKey ? "Ctrl " : "") + (e.shiftKey && e.key.length > 1 ? "Shift " : "") + (names[e.key] ?? e.key);
      const k = document.createElement("span");
      k.textContent = label;
      k.style.cssText = "background:#fff;color:#16181d;border:1px solid #c9ced4;border-bottom-width:3px;border-radius:7px;padding:5px 11px;font:700 16px Inter,system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.15);transition:opacity .4s";
      keys.appendChild(k);
      while (keys.children.length > 4) keys.firstChild.remove();
      setTimeout(() => { k.style.opacity = "0"; setTimeout(() => k.remove(), 400); }, 1300);
    }, true);
  });
};

