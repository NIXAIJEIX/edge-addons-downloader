// ==UserScript==
// @name         Edge Add-ons CRX 下载按钮（兼容脚本）
// @namespace    https://microsoftedge.microsoft.com/addons/
// @version      1.2.0
// @description  在允许注入的 Chromium 浏览器中为 Edge Add-ons 详情页添加 CRX 下载按钮；不支持 Edge 自身
// @author       Arena.ai
// @license      MIT
// @match        https://microsoftedge.microsoft.com/*
// @run-at       document-start
// @grant        GM_registerMenuCommand
// @downloadURL  https://raw.githubusercontent.com/NIXAIJEIX/edge-addons-downloader/main/edge-addon-download.user.js
// @updateURL    https://raw.githubusercontent.com/NIXAIJEIX/edge-addons-downloader/main/edge-addon-download.user.js
// ==/UserScript==

(() => {
  "use strict";

  const BUTTON_ID = "arena-edge-crx-download";
  const EXTENSION_ID_PATTERN = /^[a-p]{32}$/i;
  let currentExtensionId = null;
  let mountTimer = null;

  function getExtensionId() {
    const pathSegments = location.pathname
      .split("/")
      .map((segment) => decodeURIComponent(segment))
      .filter(Boolean);

    return pathSegments
      .findLast((segment) => EXTENSION_ID_PATTERN.test(segment))
      ?.toLowerCase() ?? null;
  }

  function buildDownloadUrl(extensionId) {
    const url = new URL("https://edge.microsoft.com/extensionwebstorebase/v1/crx");
    url.searchParams.set("response", "redirect");
    url.searchParams.set("prod", "chromiumcrx");
    url.searchParams.set("prodchannel", "");
    url.searchParams.set(
      "x",
      `id=${extensionId}&installsource=ondemand&uc`,
    );
    return url.href;
  }

  function removeButton() {
    document.getElementById(BUTTON_ID)?.remove();
    currentExtensionId = null;
  }

  function createButton(extensionId) {
    const host = document.createElement("div");
    host.id = BUTTON_ID;
    host.dataset.extensionId = extensionId;
    host.style.cssText = [
      "all: initial",
      "position: fixed",
      "right: 24px",
      "bottom: 24px",
      "z-index: 2147483647",
    ].join(";");

    const shadow = host.attachShadow({ mode: "closed" });
    const link = document.createElement("a");
    link.href = buildDownloadUrl(extensionId);
    link.textContent = "↓ 下载 CRX";
    link.title = `从 Microsoft 官方服务器下载 ${extensionId}`;
    link.setAttribute("aria-label", `下载扩展 ${extensionId} 的 CRX 文件`);
    link.style.cssText = [
      "display: inline-flex",
      "align-items: center",
      "justify-content: center",
      "box-sizing: border-box",
      "min-width: 126px",
      "height: 44px",
      "padding: 0 18px",
      "border: 1px solid rgba(255,255,255,.28)",
      "border-radius: 8px",
      "background: #0f6cbd",
      "box-shadow: 0 4px 16px rgba(0,0,0,.28)",
      "color: #fff",
      "font: 600 14px/1.2 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif",
      "text-decoration: none",
      "cursor: pointer",
      "user-select: none",
    ].join(";");
    link.addEventListener("mouseenter", () => {
      link.style.background = "#115ea3";
    });
    link.addEventListener("mouseleave", () => {
      link.style.background = "#0f6cbd";
    });
    link.addEventListener("focus", () => {
      link.style.outline = "3px solid rgba(15,108,189,.35)";
      link.style.outlineOffset = "3px";
    });
    link.addEventListener("blur", () => {
      link.style.outline = "none";
    });

    shadow.append(link);
    host.addEventListener("contextmenu", (event) => {
      event.stopPropagation();
    });
    return host;
  }

  function syncButton() {
    const extensionId = getExtensionId();
    const existingButton = document.getElementById(BUTTON_ID);

    if (!extensionId) {
      if (existingButton) {
        removeButton();
      }
      return;
    }

    if (
      existingButton
      && existingButton.dataset.extensionId === extensionId
    ) {
      currentExtensionId = extensionId;
      return;
    }

    existingButton?.remove();
    const root = document.body || document.documentElement;
    if (!root) {
      scheduleSync();
      return;
    }

    root.append(createButton(extensionId));
    currentExtensionId = extensionId;
    console.info(`[Edge CRX] 已为扩展 ${extensionId} 添加下载按钮。`);
  }

  function scheduleSync() {
    if (mountTimer !== null) {
      return;
    }
    mountTimer = window.setTimeout(() => {
      mountTimer = null;
      syncButton();
    }, 50);
  }

  function downloadCurrentExtension() {
    const extensionId = getExtensionId();
    if (!extensionId) {
      window.alert("当前页面不是 Edge 扩展详情页，未找到扩展 ID。");
      return;
    }
    window.location.assign(buildDownloadUrl(extensionId));
  }

  if (typeof GM_registerMenuCommand === "function") {
    GM_registerMenuCommand("下载当前扩展的 CRX", downloadCurrentExtension);
  }

  document.addEventListener("DOMContentLoaded", scheduleSync, { once: true });
  window.addEventListener("pageshow", scheduleSync);
  window.addEventListener("popstate", scheduleSync);
  window.addEventListener("hashchange", scheduleSync);

  // Edge Add-ons 是单页应用；从商店列表进入详情页时通常不会重新加载页面。
  // 定时检查 URL，确保 SPA 导航后也能挂载或更新按钮。
  window.setInterval(() => {
    const extensionId = getExtensionId();
    if (
      extensionId !== currentExtensionId
      || (extensionId && !document.getElementById(BUTTON_ID))
    ) {
      scheduleSync();
    }
  }, 750);

  scheduleSync();
})();
