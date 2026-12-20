// The pages that load scripts.js, with the hooks ReSpec would run on them.
// Each describe loads its page fresh.
import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { load, respecConfigScript, shexParser, tick } from "./harness.mjs";

// The prefixes prepRep (scripts.js) prepends to every ShExC example.
const PREFIXES =
  "PREFIX ex: <http://schema.example/#>\n" +
  "PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>\n" +
  "PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\n" +
  "PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>\n" +
  "PREFIX foaf: <http://xmlns.com/foaf/0.1/>\n" +
  "PREFIX Test: <http://shex.io/extensions/Test/>\n";

/** Runs the page's respecConfig script; returns respecConfig. */
function respecConfig (window) {
  const src = respecConfigScript(window.document);
  assert.ok(src, "the page defines respecConfig");
  window.eval(src);
  return window.respecConfig;
}

/** Names of functions an attribute (e.g. data-oninclude) asks ReSpec to call. */
const attrHooks = (document, attr) =>
  [...new Set([...document.querySelectorAll(`[${attr}]`)].map((e) => e.getAttribute(attr)))];

describe("index.html: the ShExJ/ShExC examples", async () => {
  // One subtest per complete example: the two representations must parse to
  // the same schema with the rollup-bundled @shexjs/parser, compared with
  // scripts.js's own deepEquals -- what prepRep flags on the page.
  const { window, document } = await load("index.html");
  const { default: parser } = await shexParser();
  const examples = [...document.querySelectorAll(".repchoice")];
  test("the page has its examples", () => assert.ok(examples.length >= 40, `${examples.length} .repchoice`));
  examples.forEach((ex, i) => {
    const where = (ex.closest("section[id]") || {}).id || "?";
    const name = `example ${i} in #${where}`;
    if (ex.classList.contains("incomplete"))
      return test(name + " (incomplete: not compared)", { skip: true }, () => {});
    test(name + ": ShExJ and ShExC say the same thing", () => {
      const json = JSON.parse(ex.querySelector("pre.json").textContent);
      const shexc = parser.construct("http://schema.example/base").parse(PREFIXES + ex.querySelector("pre.shexc").textContent);
      delete shexc.prefixes; delete shexc.base;
      assert.ok(window.deepEquals(json, shexc), JSON.stringify({ json, shexc }, null, 1).slice(0, 2000));
    });
  });
});

describe("index.html: ReSpec's hooks on the page", () => {
  let w, $, document, errors, config;
  before(async () => {
    ({ window: w, $, document, errors } = await load("index.html"));
    config = respecConfig(w);
    // ReSpec generates #toc-toggle; doStuff clicks it a second after load.
    $("body").append('<button id="toc-toggle"></button>');
  });

  test("every hook respecConfig and data-oninclude name is a function", () => {
    for (const f of config.postProcess || []) assert.equal(typeof f, "function");
    for (const name of attrHooks(document, "data-oninclude"))
      assert.equal(typeof w[name], "function", `data-oninclude="${name}"`);
  });

  test("postProcess (doStuff) runs cleanly", async () => {
    for (const f of config.postProcess) await f.call(w);
    assert.deepEqual(errors, []);
  });

  test("no example is flagged unparseable or non-equivalent", () => {
    // Size mismatches can't be measured without layout; the parse and
    // semantics checks are what prepRep computes.
    assert.deepEqual(Array.from($(".rep-choice-parse-error").map((i, e) => e.closest("section[id]")?.id).get()), []);
    assert.deepEqual(Array.from($(".rep-choice-semantics-mismatch").map((i, e) => e.closest("section[id]")?.id).get()), []);
  });

  test("every example gets a json/shexc button and is focusable, showing ShExJ", () => {
    const reps = $(".repchoice");
    assert.equal(reps.find("> button").length, reps.length);
    reps.each((i, r) => {
      assert.equal(r.getAttribute("tabindex"), "0");
      assert.equal($(r).find("> button").text(), "json");
      assert.equal($(r).find("pre.json").hasClass("repchosen"), true);
    });
  });

  test("an example's button flips between ShExJ and ShExC", () => {
    const r = $(".repchoice").first();
    r.find("> button").trigger("click");
    assert.equal(r.find("pre.shexc").hasClass("repchosen"), true);
    assert.equal(r.find("> button").text(), "shexc");
    r.find("> button").trigger("click");
    assert.equal(r.find("pre.json").hasClass("repchosen"), true);
  });

  test("C and J on a focused example switch just that example; ctrl/shift are left to the page", () => {
    const [a, b] = [$(".repchoice").eq(0), $(".repchoice").eq(1)];
    a.trigger($.Event("keydown", { keyCode: 67 }));
    assert.equal(a.find("pre.shexc").hasClass("repchosen"), true);
    assert.equal(b.find("pre.json").hasClass("repchosen"), true, "other examples unchanged");
    a.trigger($.Event("keydown", { keyCode: 74, ctrlKey: true }));
    assert.equal(a.find("pre.shexc").hasClass("repchosen"), true, "ctrl-J not handled by the example");
    a.trigger($.Event("keydown", { keyCode: 74 }));
    assert.equal(a.find("pre.json").hasClass("repchosen"), true);
  });

  test("shift-C / shift-J anywhere switch every example", () => {
    $("body").trigger($.Event("keydown", { keyCode: 67, shiftKey: true }));
    assert.equal($(".repchoice pre.shexc.repchosen").length, $(".repchoice").length);
    $("body").trigger($.Event("keydown", { keyCode: 74, shiftKey: true }));
    assert.equal($(".repchoice pre.json.repchosen").length, $(".repchoice").length);
    $("body").trigger($.Event("keydown", { keyCode: 67 }));
    assert.equal($(".repchoice pre.json.repchosen").length, $(".repchoice").length, "unshifted C on the body does nothing");
  });

  test("every MUST is rendered SHALL", () => {
    assert.ok(document.querySelectorAll(".MUST").length > 0);
    for (const e of document.querySelectorAll(".MUST")) assert.equal(e.textContent, "SHALL");
  });

  test("the grammar button hides and restores the semantic-action rows", () => {
    const btn = $("#toggleGrammar");
    const actionRows = () => $(".grammarTable tr").not($("tr[style='vertical-align: baseline']"));
    const grammarRows = $(".grammarTable tr[style='vertical-align: baseline']");
    assert.ok(actionRows().length > 0 && grammarRows.length > 0);
    assert.equal(btn.text(), "Display grammar only");
    btn.trigger("click");
    assert.equal(btn.text(), "Display semantic actions");
    assert.equal(actionRows().filter((i, e) => e.style.display !== "none").length, 0);
    assert.equal(grammarRows.filter((i, e) => e.style.display === "none").length, 0, "grammar rows stay");
    btn.trigger("click");
    assert.equal(btn.text(), "Display grammar only");
    assert.equal(actionRows().filter((i, e) => e.style.display === "none").length, 0);
  });

  test("the table of contents is toggled a second after load", async () => {
    let clicked = 0;
    document.getElementById("toc-toggle").addEventListener("click", () => clicked++);
    await tick(1100);
    assert.equal(clicked, 1);
  });

  test("beforeSave (saving the built spec) leaves only the grammar, labelled to restore the actions", () => {
    for (const f of config.beforeSave || []) f();
    assert.equal($("#toggleGrammar").text(), "Display semantic actions");
    assert.equal($(".grammarTable tr").not($("tr[style='vertical-align: baseline']")).filter((i, e) => e.style.display !== "none").length, 0);
  });
});

describe("algorithms.html: pin references and gutter highlighting", () => {
  let w, $, config;
  before(async () => {
    ({ window: w, $ } = await load("algorithms.html"));
    config = respecConfig(w);
  });
  test("postProcess runs expandPinRefs then initPinHighlights", () => {
    assert.deepEqual(Array.from(config.postProcess, (f) => f.name), ["expandPinRefs", "initPinHighlights"]);
    const before = $("p:contains('@te1@')").length;
    assert.ok(before > 0, "the page has @label@ references");
    for (const f of config.postProcess) f.call(w);
    assert.equal($("p, li, td, th, dd, dt").filter((i, e) => /@[A-Za-z]+[0-9]+@/.test(e.innerHTML) && !$(e).closest("pre, .line-labels").length).length, 0,
                 "no @label@ left in prose");
  });
  test("hovering a gutter label lights up every same-labelled element in its section", () => {
    const chip = $(".line-labels .lineno").filter((i, e) => $(e).text().trim() === "te1").first();
    assert.equal(chip.length, 1);
    const scope = chip.closest("section");
    const same = scope.find(".te1");
    assert.ok(same.length > 2, "chip, code pin and prose mention");
    chip.trigger("mouseenter");
    assert.equal(scope.find(".te1.pin-active").length, same.length);
    chip.trigger("mouseleave");
    assert.equal(scope.find(".te1.pin-active").length, 0);
  });
});

describe("API.html: WebIDL blocks", () => {
  test("data-transform names unComment, which unwraps each commented IDL block", async () => {
    const { window: w, document } = await load("API.html");
    assert.deepEqual(Array.from(attrHooks(document, "data-transform")), ["unComment"]);
    for (const pre of document.querySelectorAll("[data-transform]")) {
      const out = w.unComment(document, pre.innerHTML);
      assert.doesNotMatch(out, /<!--|-->/);
      assert.match(out, /\binterface\b|\bdictionary\b|\benum\b|\bcallback\b/);
    }
  });
});
