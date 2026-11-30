// ==UserScript==
// @name         TLU - Lấy Cookie & Token / Session ID (Local Helper)
// @namespace    http://tampermonkey.net/
// @version      1.0.0
// @description  Đọc Cookie (non-HttpOnly), Storage và Authorization Bearer Token trên sinhvien1.tlu.edu.vn để dán vào tool localhost
// @match        https://sinhvien1.tlu.edu.vn/*
// @grant        GM_setClipboard
// @run-at       document-start
// ==/UserScript==

(function () {
  "use strict";

  let capturedBearer = "";

  // 1. Bắt header Authorization từ fetch / XHR của trang (nếu app lưu token trong memory)
  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    try {
      const headers = init?.headers || (input instanceof Request ? input.headers : null);
      if (headers) {
        const auth =
          headers instanceof Headers
            ? headers.get("Authorization") || headers.get("authorization")
            : headers.Authorization || headers.authorization;
        if (auth && auth.toLowerCase().startsWith("bearer ")) {
          capturedBearer = auth;
        }
      }
    } catch (_) {}
    return origFetch.apply(this, arguments);
  };

  const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    try {
      if (String(name).toLowerCase() === "authorization" && String(value).toLowerCase().startsWith("bearer ")) {
        capturedBearer = value;
      }
    } catch (_) {}
    return origSetHeader.apply(this, arguments);
  };

  function collectSessionInfo() {
    const cookies = document.cookie || "(Không có cookie non-HttpOnly)";

    // Tìm token / session trong localStorage & sessionStorage
    const storageHits = [];
    const scanStorage = (store, label) => {
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        const val = store.getItem(key) || "";
        const lower = key.toLowerCase();
        if (
          lower.includes("token") ||
          lower.includes("auth") ||
          lower.includes("session") ||
          lower.includes("user") ||
          val.startsWith("eyJ")
        ) {
          storageHits.push({ store: label, key, value: val });
        }
      }
    };

    try { scanStorage(window.localStorage, "localStorage"); } catch (_) {}
    try { scanStorage(window.sessionStorage, "sessionStorage"); } catch (_) {}

    // Ưu tiên lấy Bearer Token rõ nhất
    let bestToken = capturedBearer;
    if (!bestToken) {
      const hit = storageHits.find(
        (h) => h.key.toLowerCase().includes("access_token") || h.value.startsWith("eyJ")
      );
      if (hit) {
        try {
          const parsed = JSON.parse(hit.value);
          bestToken = parsed.access_token || parsed.token || hit.value;
        } catch {
          bestToken = hit.value;
        }
      }
    }

    return { cookies, bestToken, storageHits };
  }

  function copyText(text, btn) {
    if (typeof GM_setClipboard === "function") {
      GM_setClipboard(text);
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
    }
    const old = btn.textContent;
    btn.textContent = "Đã copy!";
    setTimeout(() => (btn.textContent = old), 1500);
  }

  function createUI() {
    if (document.getElementById("tlu-session-btn")) return;

    const btn = document.createElement("button");
    btn.id = "tlu-session-btn";
    btn.textContent = "🔑 Lấy Token / Cookie";
    Object.assign(btn.style, {
      position: "fixed",
      bottom: "18px",
      right: "18px",
      zIndex: "999999",
      padding: "10px 14px",
      background: "#1f7a38",
      color: "#fff",
      border: "none",
      borderRadius: "6px",
      fontWeight: "bold",
      fontSize: "13px",
      cursor: "pointer",
      boxShadow: "0 3px 10px rgba(0,0,0,0.25)",
    });

    const modal = document.createElement("div");
    modal.id = "tlu-session-modal";
    Object.assign(modal.style, {
      position: "fixed",
      bottom: "68px",
      right: "18px",
      width: "440px",
      maxWidth: "92vw",
      background: "#fff",
      color: "#222",
      border: "1px solid #ccc",
      borderRadius: "8px",
      padding: "14px",
      zIndex: "999999",
      boxShadow: "0 6px 24px rgba(0,0,0,0.28)",
      display: "none",
      fontFamily: "Segoe UI, sans-serif",
      fontSize: "12.5px",
    });

    btn.onclick = () => {
      if (modal.style.display === "block") {
        modal.style.display = "none";
        return;
      }
      const { cookies, bestToken, storageHits } = collectSessionInfo();
      modal.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong style="color:#1f7a38;font-size:14px;">Thông tin phiên đăng nhập TLU</strong>
          <button id="tlu-close-modal" style="border:none;background:none;font-size:18px;cursor:pointer;">×</button>
        </div>

        <div style="margin-bottom:8px;">
          <div style="font-weight:600;margin-bottom:3px;">Bearer / Access Token:</div>
          <textarea id="tlu-out-token" rows="3" readonly style="width:100%;font-family:monospace;font-size:11.5px;padding:4px;"></textarea>
          <button id="tlu-copy-token" style="margin-top:4px;padding:4px 10px;background:#198754;color:#fff;border:none;border-radius:4px;cursor:pointer;">Copy Token</button>
        </div>

        <div style="margin-bottom:8px;">
          <div style="font-weight:600;margin-bottom:3px;">document.cookie (non-HttpOnly):</div>
          <textarea id="tlu-out-cookie" rows="2" readonly style="width:100%;font-family:monospace;font-size:11.5px;padding:4px;"></textarea>
          <button id="tlu-copy-cookie" style="margin-top:4px;padding:4px 10px;background:#17a2b8;color:#fff;border:none;border-radius:4px;cursor:pointer;">Copy Cookie</button>
        </div>

        <div style="margin-bottom:6px;">
          <div style="font-weight:600;margin-bottom:3px;">Storage keys tìm thấy (${storageHits.length}):</div>
          <pre id="tlu-out-storage" style="max-height:110px;overflow:auto;background:#f4f4f4;padding:6px;margin:0;font-size:11px;border-radius:4px;"></pre>
        </div>

        <div style="font-size:11px;color:#b71c1c;">
          * Lưu ý: Cookie có cờ <b>HttpOnly</b> (nếu có) không thể đọc bằng JS vì bảo mật trình duyệt — cần lấy trong DevTools (F12 → Network/Application).
        </div>
      `;

      modal.querySelector("#tlu-out-token").value = bestToken || "(Chưa bắt được — hãy thử bấm chuyển trang/reload trên web rồi mở lại)";
      modal.querySelector("#tlu-out-cookie").value = cookies;
      modal.querySelector("#tlu-out-storage").textContent =
        storageHits.map((h) => `[${h.store}] ${h.key} = ${h.value.slice(0, 120)}`).join("\n") || "(Trống)";

      modal.querySelector("#tlu-close-modal").onclick = () => (modal.style.display = "none");
      modal.querySelector("#tlu-copy-token").onclick = (e) => copyText(bestToken || "", e.target);
      modal.querySelector("#tlu-copy-cookie").onclick = (e) => copyText(cookies, e.target);
      modal.style.display = "block";
    };

    document.body.appendChild(btn);
    document.body.appendChild(modal);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", createUI);
  } else {
    createUI();
  }
})();
