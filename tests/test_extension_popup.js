const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "edge-extension", "popup.js"), "utf8");

function makeElement() {
  return {
    className: "",
    disabled: false,
    hidden: false,
    textContent: "",
    title: "",
    value: "",
    classList: { toggle() {} },
    addEventListener() {},
    append() {},
    focus() {},
    querySelector() { return makeElement(); },
    replaceChildren() {},
  };
}

const elements = new Map();
const document = {
  querySelector(selector) {
    if (!elements.has(selector)) {
      elements.set(selector, makeElement());
    }
    return elements.get(selector);
  },
  createElement() {
    return makeElement();
  },
  createDocumentFragment() {
    return makeElement();
  },
};

const context = {
  URL,
  console,
  document,
  chrome: {
    downloads: {
      async download() { return 1; },
    },
    management: {
      async getAll() { return []; },
    },
    runtime: {
      id: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    },
    tabs: {
      async query() { return []; },
    },
  },
  window: {
    clearTimeout,
    setTimeout,
  },
};
context.globalThis = context;
vm.createContext(context);
vm.runInContext(
  `${source}\n;globalThis.__testApi = { extractExtensionId, extractStorePageId, buildDownloadUrl, classifyExtension };`,
  context,
  { filename: "popup.js" },
);

const {
  extractExtensionId,
  extractStorePageId,
  buildDownloadUrl,
  classifyExtension,
} = context.__testApi;

const extensionId = "bcbcdkakfkoiklnkencjaiidehkaoejp";
assert.equal(extractExtensionId(extensionId.toUpperCase()), extensionId);
assert.equal(
  extractExtensionId(`https://microsoftedge.microsoft.com/addons/detail/example/${extensionId}`),
  extensionId,
);
assert.equal(extractExtensionId("not-an-extension"), null);
assert.equal(
  extractStorePageId(`https://microsoftedge.microsoft.com/addons/detail/%E6%B5%B7%E6%8A%95%E5%8A%A9%E6%89%8B/${extensionId}`),
  extensionId,
);
assert.equal(
  extractStorePageId(`https://example.com/addons/detail/example/${extensionId}`),
  null,
);

const downloadUrl = new URL(buildDownloadUrl(extensionId));
assert.equal(downloadUrl.hostname, "edge.microsoft.com");
assert.equal(downloadUrl.searchParams.get("response"), "redirect");
assert.equal(
  downloadUrl.searchParams.get("x"),
  `id=${extensionId}&installsource=ondemand&uc`,
);

assert.deepEqual(
  { ...classifyExtension({ updateUrl: "https://edge.microsoft.com/extensionwebstorebase/v1/crx" }) },
  { key: "edge", label: "Edge 商店", downloadable: true },
);
assert.deepEqual(
  { ...classifyExtension({ updateUrl: "https://clients2.google.com/service/update2/crx" }) },
  { key: "chrome", label: "Chrome 商店", downloadable: false },
);
assert.deepEqual(
  { ...classifyExtension({ installType: "development" }) },
  { key: "local", label: "本地加载", downloadable: false },
);

console.log("Extension popup tests passed.");
