"use strict";

const EDGE_UPDATE_ENDPOINT = "https://edge.microsoft.com/extensionwebstorebase/v1/crx";
const EXTENSION_ID_PATTERN = /(?<![a-p])[a-p]{32}(?![a-p])/i;
const STORE_HOST = "microsoftedge.microsoft.com";
const STORE_PATH_PREFIX = "/addons/detail/";

const elements = {
  currentTitle: document.querySelector("#current-title"),
  currentState: document.querySelector("#current-state"),
  currentDescription: document.querySelector("#current-description"),
  downloadCurrent: document.querySelector("#download-current"),
  manualForm: document.querySelector("#manual-form"),
  manualSource: document.querySelector("#manual-source"),
  manualError: document.querySelector("#manual-error"),
  installedCount: document.querySelector("#installed-count"),
  searchInput: document.querySelector("#search-input"),
  extensionList: document.querySelector("#extension-list"),
  toast: document.querySelector("#toast"),
};

let currentPageExtensionId = null;
let installedExtensions = [];
let toastTimer = null;

function extractExtensionId(source) {
  let candidate = String(source ?? "").trim();
  if (!candidate) {
    return null;
  }

  try {
    candidate = decodeURIComponent(candidate);
  } catch {
    // Keep the original value when it contains a malformed escape sequence.
  }

  const directMatch = candidate.match(/^[a-p]{32}$/i);
  if (directMatch) {
    return directMatch[0].toLowerCase();
  }

  return candidate.match(EXTENSION_ID_PATTERN)?.[0]?.toLowerCase() ?? null;
}

function extractStorePageId(urlValue) {
  try {
    const url = new URL(urlValue);
    if (url.hostname !== STORE_HOST || !url.pathname.startsWith(STORE_PATH_PREFIX)) {
      return null;
    }
    return extractExtensionId(url.pathname);
  } catch {
    return null;
  }
}

function buildDownloadUrl(extensionId) {
  const url = new URL(EDGE_UPDATE_ENDPOINT);
  url.searchParams.set("response", "redirect");
  url.searchParams.set("prod", "chromiumcrx");
  url.searchParams.set("prodchannel", "");
  url.searchParams.set(
    "x",
    `id=${extensionId}&installsource=ondemand&uc`,
  );
  return url.href;
}

function classifyExtension(extension) {
  const updateUrl = extension.updateUrl ?? "";
  if (updateUrl.includes("edge.microsoft.com/extensionwebstorebase")) {
    return { key: "edge", label: "Edge 商店", downloadable: true };
  }
  if (
    updateUrl.includes("clients2.google.com")
    || updateUrl.includes("google.com/service/update2")
  ) {
    return { key: "chrome", label: "Chrome 商店", downloadable: false };
  }
  if (extension.installType === "development") {
    return { key: "local", label: "本地加载", downloadable: false };
  }
  return { key: "unknown", label: "来源未知", downloadable: true };
}

function selectBestIcon(icons) {
  if (!Array.isArray(icons) || icons.length === 0) {
    return null;
  }
  return [...icons].sort((left, right) => right.size - left.size)[0]?.url ?? null;
}

function showToast(message, isError = false) {
  window.clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.toggle("error", isError);
  elements.toast.hidden = false;
  toastTimer = window.setTimeout(() => {
    elements.toast.hidden = true;
  }, 4200);
}

async function downloadExtension(extensionId, trigger) {
  const normalizedId = extractExtensionId(extensionId);
  if (!normalizedId) {
    showToast("扩展 ID 无效。", true);
    return;
  }

  const originalText = trigger?.textContent;
  if (trigger) {
    trigger.disabled = true;
    trigger.textContent = "准备中…";
  }

  try {
    const downloadId = await chrome.downloads.download({
      url: buildDownloadUrl(normalizedId),
      filename: `edge-crx/${normalizedId}.crx`,
      conflictAction: "uniquify",
      saveAs: true,
    });
    if (typeof downloadId !== "number") {
      throw new Error("浏览器没有创建下载任务");
    }
    showToast(`已创建下载任务：${normalizedId}`);
  } catch (error) {
    console.error("[Edge CRX] 下载失败", error);
    showToast(`下载失败：${error.message || error}`, true);
  } finally {
    if (trigger) {
      trigger.disabled = false;
      trigger.textContent = originalText;
    }
  }
}

async function detectCurrentPage() {
  try {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    currentPageExtensionId = extractStorePageId(activeTab?.url ?? "");
  } catch (error) {
    console.warn("[Edge CRX] 无法读取当前标签页", error);
    currentPageExtensionId = null;
  }

  if (currentPageExtensionId) {
    elements.currentTitle.textContent = "检测到 Edge 商店扩展";
    elements.currentState.textContent = "可下载";
    elements.currentState.className = "status-pill success";
    elements.currentDescription.textContent = currentPageExtensionId;
    elements.downloadCurrent.disabled = false;
    return;
  }

  elements.currentTitle.textContent = "未检测到商店详情页";
  elements.currentState.textContent = "未识别";
  elements.currentState.className = "status-pill neutral";
  elements.currentDescription.textContent = "仍可在下方粘贴扩展 ID，或从已安装扩展列表中下载。";
  elements.downloadCurrent.disabled = true;
}

function createExtensionCard(extension) {
  const source = classifyExtension(extension);
  const card = document.createElement("article");
  card.className = "extension-card";

  const icon = document.createElement("div");
  icon.className = "extension-icon";
  const iconUrl = selectBestIcon(extension.icons);
  if (iconUrl) {
    const image = document.createElement("img");
    image.src = iconUrl;
    image.alt = "";
    icon.append(image);
  } else {
    icon.textContent = extension.name.slice(0, 1).toUpperCase();
  }

  const details = document.createElement("div");
  details.className = "extension-details";

  const name = document.createElement("div");
  name.className = "extension-name";
  name.textContent = extension.name;
  name.title = extension.name;

  const meta = document.createElement("div");
  meta.className = "extension-meta";

  const sourceBadge = document.createElement("span");
  sourceBadge.className = `source-badge ${source.key}`;
  sourceBadge.textContent = source.label;

  const id = document.createElement("span");
  id.className = "extension-id";
  id.textContent = extension.id;
  id.title = extension.id;

  meta.append(sourceBadge, id);
  details.append(name, meta);

  const downloadButton = document.createElement("button");
  downloadButton.type = "button";
  downloadButton.className = "download-button";
  downloadButton.textContent = source.downloadable ? "下载" : "不可用";
  downloadButton.disabled = !source.downloadable;
  if (source.downloadable) {
    downloadButton.title = source.key === "unknown"
      ? "来源无法识别，将尝试从 Edge 商店获取"
      : "从 Edge 商店下载最新版 CRX";
    downloadButton.addEventListener("click", () => {
      downloadExtension(extension.id, downloadButton);
    });
  } else {
    downloadButton.title = `${source.label}项目不能从 Edge 商店端点下载`;
  }

  card.append(icon, details, downloadButton);
  return card;
}

function renderInstalledExtensions() {
  const query = elements.searchInput.value.trim().toLocaleLowerCase("zh-CN");
  const visible = query
    ? installedExtensions.filter((extension) => (
      extension.name.toLocaleLowerCase("zh-CN").includes(query)
      || extension.id.includes(query)
    ))
    : installedExtensions;

  elements.extensionList.replaceChildren();
  elements.installedCount.textContent = String(installedExtensions.length);

  if (visible.length === 0) {
    const emptyState = document.createElement("div");
    emptyState.className = "empty-state";
    emptyState.textContent = installedExtensions.length === 0
      ? "没有读取到其他已安装扩展。"
      : "没有符合筛选条件的扩展。";
    elements.extensionList.append(emptyState);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const extension of visible) {
    fragment.append(createExtensionCard(extension));
  }
  elements.extensionList.append(fragment);
}

async function loadInstalledExtensions() {
  try {
    const extensions = await chrome.management.getAll();
    installedExtensions = extensions
      .filter((extension) => (
        extension.id !== chrome.runtime.id
        && (extension.type === "extension" || extension.type === "theme")
      ))
      .sort((left, right) => left.name.localeCompare(right.name, "zh-CN"));
    renderInstalledExtensions();
  } catch (error) {
    console.error("[Edge CRX] 无法读取已安装扩展", error);
    elements.installedCount.textContent = "!";
    elements.extensionList.innerHTML = "";
    const emptyState = document.createElement("div");
    emptyState.className = "empty-state";
    emptyState.textContent = "读取已安装扩展失败，请确认已授予“管理扩展”权限。";
    elements.extensionList.append(emptyState);
  }
}

elements.downloadCurrent.addEventListener("click", () => {
  if (currentPageExtensionId) {
    downloadExtension(currentPageExtensionId, elements.downloadCurrent);
  }
});

elements.manualForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const extensionId = extractExtensionId(elements.manualSource.value);
  if (!extensionId) {
    elements.manualError.textContent = "请输入有效的 32 位扩展 ID 或 Edge 商店详情页链接。";
    elements.manualError.hidden = false;
    elements.manualSource.focus();
    return;
  }

  elements.manualError.hidden = true;
  downloadExtension(extensionId, elements.manualForm.querySelector("button"));
});

elements.manualSource.addEventListener("input", () => {
  elements.manualError.hidden = true;
});

elements.searchInput.addEventListener("input", renderInstalledExtensions);

Promise.allSettled([
  detectCurrentPage(),
  loadInstalledExtensions(),
]);
