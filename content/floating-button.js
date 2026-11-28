(() => {
  "use strict";

  const HOST_ID = "studocu-premium-helper-floating";
  const UPLOAD_PATH = "/vn/document/upload";
  if (!document.body || document.getElementById(HOST_ID) || !window.UploadHelper) return;

  const host = document.createElement("div");
  host.id = HOST_ID;
  host.hidden = true;
  const hostStyles = {
    all: "initial",
    position: "fixed",
    top: "16px",
    right: "16px",
    "z-index": "2147483647",
    display: "none",
    width: "240px",
    "max-width": "calc(100vw - 32px)",
    "color-scheme": "light",
    font: '500 13px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif',
  };
  for (const [property, value] of Object.entries(hostStyles)) {
    host.style.setProperty(property, value, "important");
  }
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = `
    * { box-sizing: border-box; }
    button {
      display: flex;
      width: 100%;
      min-height: 44px;
      align-items: center;
      justify-content: center;
      gap: 9px;
      padding: 10px 15px;
      border: 1px solid rgba(255, 255, 255, .35);
      border-radius: 12px;
      color: #fff;
      background: linear-gradient(135deg, #6547e8, #b93fd2);
      box-shadow: 0 5px 18px rgba(61, 34, 150, .24);
      font: 700 14px/1.3 system-ui, -apple-system, "Segoe UI", sans-serif;
      cursor: pointer;
    }
    button:hover:not(:disabled) { filter: brightness(1.07); }
    button:focus-visible { outline: 3px solid #c4b5fd; outline-offset: 3px; }
    button:disabled { opacity: .75; cursor: wait; }
    svg { width: 19px; height: 19px; flex: 0 0 19px; }
    p {
      margin: 8px 0 0;
      padding: 9px 11px;
      border: 1px solid #e5ddfb;
      border-radius: 10px;
      color: #475269;
      background: #fff;
      box-shadow: 0 4px 15px rgba(15, 23, 42, .1);
      overflow-wrap: anywhere;
    }
    p[hidden] { display: none; }
    p[data-state="success"] { color: #166534; }
    p[data-state="error"] { color: #b91c1c; }
  `;

  const button = document.createElement("button");
  button.type = "button";
  button.title = "Studocu Premium Helper · Dùng cấu hình đã lưu trong popup";
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("fill", "none");
  icon.setAttribute("stroke", "currentColor");
  icon.setAttribute("stroke-width", "1.8");
  icon.setAttribute("stroke-linecap", "round");
  icon.setAttribute("stroke-linejoin", "round");
  icon.setAttribute("aria-hidden", "true");
  const label = document.createElement("span");
  button.append(icon, label);
  const status = document.createElement("p");
  status.hidden = true;
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.setAttribute("aria-atomic", "true");
  shadow.append(style, button, status);
  document.documentElement.append(host);

  let currentAction = null;
  let localBusy = false;
  let observedUrl = location.href;
  let observedBusy = window.UploadHelper.busy;
  let scheduledUpdate = null;

  const isUploadPage = () => location.origin === "https://www.studocu.vn" && (
    location.pathname === UPLOAD_PATH || location.pathname.startsWith(`${UPLOAD_PATH}/`)
  );

  const detectAction = () => {
    if (!isUploadPage()) return null;
    if (document.querySelector("main fieldset legend") &&
      document.querySelector('main fieldset [role="combobox"], main fieldset select, main fieldset textarea')) {
      return "fill-form";
    }
    if (location.pathname.startsWith(`${UPLOAD_PATH}/details`)) return null;
    const input = document.querySelector('input[type="file"]');
    return input && !input.disabled ? "upload-files" : null;
  };

  const showStatus = (text, state) => {
    status.textContent = text;
    status.dataset.state = state;
    status.hidden = false;
  };

  const update = () => {
    const action = detectAction();
    const busy = localBusy || window.UploadHelper.busy;
    if (action !== currentAction && !localBusy) status.hidden = true;
    currentAction = action;
    host.hidden = !isUploadPage() || (!action && !busy);
    host.style.setProperty("display", host.hidden ? "none" : "block", "important");
    button.disabled = busy || !action;
    const text = busy ? "Đang xử lý..." : action === "fill-form" ? "Tự động điền" : "Tự nạp file";
    if (label.textContent !== text) label.textContent = text;
    if (button.dataset.action !== (action || "")) {
      button.dataset.action = action || "";
      icon.innerHTML = action === "fill-form"
        ? '<path d="m14 4 6 6-10 10H4v-6L14 4Z"/><path d="m12 6 6 6M19 2v4M17 4h4"/>'
        : '<path d="M12 16V3m-5 5 5-5 5 5M4 16v4h16v-4"/>';
    }
  };

  button.addEventListener("click", async () => {
    const action = detectAction();
    if (!action || localBusy || window.UploadHelper.busy) return;
    localBusy = true;
    showStatus(action === "fill-form" ? "Đang điền thông tin tài liệu..." : "Đang tạo và nạp tài liệu...", "pending");
    update();
    try {
      const result = await window.UploadHelper.run(action);
      showStatus(result.message || "Đã hoàn thành thao tác.", "success");
    } catch (error) {
      showStatus(error.message || "Không thể hoàn thành thao tác.", "error");
    } finally {
      localBusy = false;
      update();
    }
  });

  const scheduleUpdate = () => {
    if (scheduledUpdate !== null) return;
    scheduledUpdate = setTimeout(() => {
      scheduledUpdate = null;
      if (!host.isConnected) document.documentElement.append(host);
      update();
    }, 100);
  };

  const observer = new MutationObserver(scheduleUpdate);
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
  window.addEventListener("popstate", scheduleUpdate);
  const interval = setInterval(() => {
    const busy = window.UploadHelper.busy;
    if (observedUrl !== location.href || observedBusy !== busy) {
      observedUrl = location.href;
      observedBusy = busy;
      scheduleUpdate();
    }
  }, 500);
  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    observer.disconnect();
    clearInterval(interval);
    clearTimeout(scheduledUpdate);
    window.removeEventListener("popstate", scheduleUpdate);
  });
  update();
})();
