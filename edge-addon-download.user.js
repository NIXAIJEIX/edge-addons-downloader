// ==UserScript==
// @name         Edge Add-ons 官方 CRX 下载按钮
// @namespace    https://microsoftedge.microsoft.com/addons/
// @version      1.0.0
// @description  在 Microsoft Edge 扩展详情页添加“下载 CRX”按钮
// @author       Arena.ai
// @license      MIT
// @match        https://microsoftedge.microsoft.com/addons/detail/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
  "use strict";

  const extensionId = location.pathname.match(/(?:^|\/)([a-p]{32})(?:\/|$)/i)?.[1]?.toLowerCase();
  if (!extensionId || document.querySelector("#arena-edge-crx-download")) {
    return;
  }

  const downloadUrl = new URL("https://edge.microsoft.com/extensionwebstorebase/v1/crx");
  downloadUrl.searchParams.set("response", "redirect");
  downloadUrl.searchParams.set("prod", "chromiumcrx");
  downloadUrl.searchParams.set("prodchannel", "");
  downloadUrl.searchParams.set(
    "x",
    `id=${extensionId}&installsource=ondemand&uc`,
  );

  const host = document.createElement("div");
  host.id = "arena-edge-crx-download";
  host.style.cssText = [
    "position: fixed",
    "right: 24px",
    "bottom: 24px",
    "z-index: 2147483647",
  ].join(";");

  const shadow = host.attachShadow({ mode: "closed" });
  const link = document.createElement("a");
  link.href = downloadUrl.href;
  link.textContent = "下载 CRX";
  link.title = `从 Microsoft 官方服务器下载 ${extensionId}`;
  link.setAttribute("aria-label", `下载扩展 ${extensionId} 的 CRX 文件`);
  link.style.cssText = [
    "display: inline-flex",
    "align-items: center",
    "justify-content: center",
    "min-width: 112px",
    "height: 42px",
    "padding: 0 18px",
    "border: 1px solid rgba(255,255,255,.28)",
    "border-radius: 8px",
    "background: #0f6cbd",
    "box-shadow: 0 4px 14px rgba(0,0,0,.24)",
    "color: #fff",
    "font: 600 14px/1.2 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif",
    "text-decoration: none",
    "cursor: pointer",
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
  document.documentElement.append(host);
})();
