// Loads a page of this repo (or an HTML fragment) into jsdom with the
// committed jQuery and scripts.js, the way the browser does before ReSpec
// runs its hooks.  Tests then call scripts.js's functions on the real
// markup and check what they do to it.
import { JSDOM, VirtualConsole } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

// scripts.js loads the rollup bundle with a dynamic import, which jsdom's
// script evaluation can't do; the harness hands it the same module instead.
const PARSER_IMPORT = 'import("./dist/shexParser.es.js")';
let parserModule = null;
export async function shexParser () {
  if (!parserModule)
    parserModule = await import(path.join(ROOT, "dist/shexParser.es.js"));
  return parserModule;
}

/**
 * @param page  a file name in the repo root (e.g. "index.html") or, with
 *              {fragment: true}, literal HTML for <body>
 * @returns {window, $, document, errors}  errors collects uncaught script
 *              errors (jsdom's "jsdomError"s), which tests assert are empty
 */
export async function load (page, { fragment = false } = {}) {
  const html = fragment
    ? `<!DOCTYPE html><html><head></head><body>${page}</body></html>`
    : read(page);
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (e) => errors.push(e));
  const dom = new JSDOM(html, {
    url: "https://shexspec.github.io/spec/" + (fragment ? "" : page),
    runScripts: "outside-only",
    pretendToBeVisual: true,
    virtualConsole,
  });
  const { window } = dom;
  window.console.dir = () => {}; // prepRep's diagnostics; tests read the classes instead
  // jsdom has no layout, so no innerText; doStuff sets it (MUST -> SHALL).
  // Without line-breaking CSS, a browser's innerText setter is textContent's.
  if (!("innerText" in window.HTMLElement.prototype))
    Object.defineProperty(window.HTMLElement.prototype, "innerText", {
      get () { return this.textContent; },
      set (v) { this.textContent = v; },
      configurable: true,
    });
  window.eval(read("jquery-2.1.4.min.js"));

  const scripts = read("scripts.js");
  if (!scripts.includes(PARSER_IMPORT))
    throw new Error(`scripts.js no longer loads the parser with ${PARSER_IMPORT}; update test/harness.mjs`);
  window.__shexParser = await shexParser();
  window.eval(scripts.replace(PARSER_IMPORT, "Promise.resolve(window.__shexParser)"));

  return { window, $: window.$, document: window.document, errors };
}

/** The inline <script class='remove'> that defines respecConfig, if any. */
export function respecConfigScript (document) {
  return [...document.querySelectorAll("script.remove")]
    .map((s) => s.textContent)
    .find((t) => /\brespecConfig\s*=/.test(t));
}

/** HTML -> the text a browser would show (what highlighting must not change). */
export function textOf (window, html) {
  const div = window.document.createElement("div");
  div.innerHTML = html;
  return div.textContent;
}

export const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
