// Unit tests for the helpers in scripts.js, on small hand-made inputs.
import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { load, read, textOf } from "./harness.mjs";

let w, $;
before(async () => ({ window: w, $ } = await load("<div></div>", { fragment: true })));

describe("deepEquals (the representation-equivalence check)", () => {
  test("equal objects, in any key order", () => {
    const a = { foo: "bar", bar: { blub: "bla" } };
    assert.equal(w.deepEquals(a, JSON.parse(JSON.stringify(a))), true);
    assert.equal(w.deepEquals({ x: 1, y: { z: [1, 2] } }, { y: { z: [1, 2] }, x: 1 }), true);
  });
  test("a differing nested value", () => {
    assert.equal(w.deepEquals({ foo: "bar", bar: { blub: "bla" } }, { foo: "bar", bar: { blub: "blob" } }), false);
  });
  test("a key missing on either side", () => {
    assert.equal(w.deepEquals({ a: 1 }, { a: 1, b: 2 }), false);
    assert.equal(w.deepEquals({ a: 1, b: 2 }, { a: 1 }), false);
  });
  test("arrays: empty, element order, length", () => {
    assert.equal(w.deepEquals({ a: [] }, { a: [] }), true);
    assert.equal(w.deepEquals({ a: [1, 2] }, { a: [2, 1] }), false);
    assert.equal(w.deepEquals({ a: [1, 2] }, { a: [1, 2, 3] }), false);
  });
});

describe("highlightShExC", () => {
  const hl = (s) => w.highlightShExC(null, s);
  test("keywords, IRIs, value sets, patterns and comments get their spans", () => {
    assert.equal(hl("PREFIX ex: <#>"),
      "<span class='keyword'>PREFIX</span> ex: <span class='relativeIRI'>&lt;#&gt;</span>");
    assert.match(hl("ex:S CLOSED { a [ex:T] }"), /<span class='keyword'>CLOSED<\/span>/);
    assert.match(hl("ex:S CLOSED { a [ex:T] }"), /<span class='keyword'>a<\/span> <span class='valueSet'>\[ex:T\]<\/span>/);
    assert.match(hl("ex:S { ex:p /^ab+$/ }"), /<span class='pattern'>\/\^ab\+\$\/<\/span>/);
    assert.match(hl("ex:S IRI OR BNODE OR LITERAL"), /IRI<\/span> <span class='keyword'>OR<\/span> <span class='keyword'>BNODE/);
    assert.match(hl("start= @ex:S"), /<span class='keyword'>start=<\/span>/);
    assert.match(hl("ex:S {} # the end"), /<span class='comment'># the end<\/span>/);
  });
  test("strings are left alone: no keyword, IRI or pattern markup inside them", () => {
    assert.equal(hl('ex:S { ex:p ["a OR CLOSED /c/"] }'),
      "ex:S { ex:p <span class='valueSet'>[<span class='string'>\"a OR CLOSED /c/\"</span>]</span> }");
    assert.match(hl('ex:p ["say \\"CLOSED\\""]'), /<span class='string'>"say \\"CLOSED\\""<\/span>/);
  });
  test("a keyword inside a word is not highlighted", () => {
    assert.doesNotMatch(hl("ex:ORIGINAL ex:IRIs"), /keyword/);
  });
});

describe("highlightTurtle", () => {
  const hl = (s) => w.highlightTurtle(null, s);
  test("keywords at token boundaries, IRIs, comments, strings", () => {
    assert.equal(hl("<#x> a <#T> ."),
      "<span class='relativeIRI'>&lt;#x&gt;</span> <span class='keyword'>a</span> <span class='relativeIRI'>&lt;#T&gt;</span> .");
    assert.match(hl("PREFIX ex: <http://ex.example/>\n"), /^<span class='keyword'>PREFIX<\/span>/);
    assert.match(hl('ex:x ex:p "a PREFIX b" . # note'), /<span class='string'>"a PREFIX b"<\/span> \. <span class='comment'># note<\/span>/);
  });
  test("'a' inside a word or string is not a keyword", () => {
    assert.doesNotMatch(hl("ex:x ex:hasa ex:y ."), /keyword/);
    assert.doesNotMatch(hl('ex:x ex:p " a " .'), /keyword/);
  });
});

describe("unComment (API.html's data-transform for WebIDL blocks)", () => {
  test("strips the first <!-- and the first -->", () => {
    assert.equal(w.unComment(null, "<!--\ninterface X {};\n-->"), "\ninterface X {};\n");
    assert.equal(w.unComment(null, "no comment"), "no comment");
  });
});

describe("toggle and chooseRep (switching an example between ShExJ and ShExC)", () => {
  const box = () => $(`<div class="repchoice"><pre class="json repchosen">{}</pre><pre class="shexc rephidden">x</pre><button>json</button></div>`);
  const shown = (c) => c.find("pre.repchosen").attr("class").split(" ")[0];
  test("chooseRep shows one representation and labels the button", () => {
    const c = box();
    w.chooseRep(c, "shexc");
    assert.equal(shown(c), "shexc");
    assert.equal(c.find("pre.json").hasClass("rephidden"), true);
    assert.equal(c.find("> button").text(), "shexc");
    w.chooseRep(c, "json");
    assert.equal(shown(c), "json");
    assert.equal(c.find("> button").text(), "json");
  });
  test("toggle: J shows ShExJ, C shows ShExC, and both report the key handled", () => {
    const c = box();
    assert.equal(w.toggle(c, "C".charCodeAt(0)), false);
    assert.equal(shown(c), "shexc");
    assert.equal(c.find("> button").text(), "shexc");
    assert.equal(w.toggle(c, "J".charCodeAt(0)), false);
    assert.equal(shown(c), "json");
  });
  test("toggle: any other key is passed through, changing nothing", () => {
    const c = box();
    assert.equal(w.toggle(c, "X".charCodeAt(0)), true);
    assert.equal(shown(c), "json");
  });
});

describe("prepareHighlight (linking same-labelled elements on hover)", () => {
  test("hovering any element of a label lights up all of them, and only them", () => {
    const s = $(`<section><span class="te1">a</span><span class="te1">b</span><span class="tc1">c</span></section>`);
    w.prepareHighlight(["te1", "tc1"], "on", "off", s);
    assert.equal(s.find(".off").length, 3);
    s.find(".te1").first().trigger("mouseenter");
    assert.equal(s.find(".te1.on").length, 2);
    assert.equal(s.find(".tc1.off").length, 1);
    s.find(".te1").first().trigger("mouseleave");
    assert.equal(s.find(".on").length, 0);
    assert.equal(s.find(".off").length, 3);
  });
});

describe("expandPinRefs and initPinHighlights", () => {
  test("@label@ in prose becomes a pin span: t<n> is data, anything else schema", async () => {
    const { window, $ } = await load(
      `<section><p>See @te1@, @tc2@, @S3@ and @t4@; not foo@bar or a@b.</p>
       <pre>@te1@ stays in code</pre><div class="line-labels"><p>@te1@ stays in a gutter</p></div></section>`,
      { fragment: true });
    window.expandPinRefs();
    const p = $("section > p").html();
    assert.match(p, /<span class="lineno schema pin te1">te1<\/span>/);
    assert.match(p, /<span class="lineno schema pin tc2">tc2<\/span>/);
    assert.match(p, /<span class="lineno schema pin S3">S3<\/span>/);
    assert.match(p, /<span class="lineno data pin t4">t4<\/span>/);
    assert.match(p, /not foo@bar or a@b\./);
    assert.equal($("pre").text(), "@te1@ stays in code");
    assert.equal($(".line-labels p").text(), "@te1@ stays in a gutter");
  });
  test("a gutter label links its chip, the code pin and prose mentions in the same section", async () => {
    const { window, $ } = await load(
      `<section id="one"><pre class="line-labels"><span class="lineno te1">te1</span></pre>
         <pre><span class="pin te1">{ ... }</span></pre><p><span class="lineno schema pin te1">te1</span></p></section>
       <section id="two"><p><span class="te1">elsewhere</span></p></section>`,
      { fragment: true });
    window.initPinHighlights();
    $("#one pre.line-labels .te1").trigger("mouseenter");
    assert.equal($("#one .te1.pin-active").length, 3);
    assert.equal($("#two .te1").hasClass("pin-active"), false, "scoped to the enclosing section");
    $("#one pre.line-labels .te1").trigger("mouseleave");
    assert.equal($("#one .te1.pin-inactive").length, 3);
  });
});

describe("highlighting never changes the text a reader sees", () => {
  const hl = (s) => w.highlightShExC(null, s);
  const same = (f, s) => assert.equal(textOf(w, w[f](null, s)), s);
  test("highlightShExC: single-span lines, strings, patterns, comments with < or IRIs", () => {
    for (const s of ["PREFIX ex: <#>", 'ex:S { ex:p ["a OR b"] }', "ex:S { ex:p /a\\/b/ }",
                     "ex:S {} # see <#T>", "ex:S {} # a < b", "ex:S CLOSED { a [ex:T] ; ex:q IRI OR BNODE }"])
      same("highlightShExC", s);
  });
  test("highlightTurtle, including ShExR.ttl-style input", () => {
    for (const s of ["<#x> a <#T> .", "PREFIX ex: <http://ex.example/>\nex:x ex:p \"a b\" . # note // here",
                     "<#S> <#p> <#o> ."])
      same("highlightTurtle", s);
  });

  // KNOWN BUG (todo: reported, not gating): highlightShExC applies its
  // /pattern/ rule after IRIs and comments are already <span>s, so it
  // matches the "/" of "</span>" or of "http://" and corrupts the markup.
  // The included ShExR schema (data-oninclude="highlightShExC") renders
  // with stray "span>" text. Drop `todo` once the rule runs on stashed
  // text (as strings already are).
  const BUG = "highlightShExC's /pattern/ rule runs over IRI and comment spans";
  test("highlightShExC: an IRI containing // gets no pattern markup", { todo: BUG },
       () => assert.doesNotMatch(hl("PREFIX ex: <http://ex.example/#>"), /<span class='pattern'>/));
  test("highlightShExC: two IRIs on one line", { todo: BUG }, () => same("highlightShExC", "<#S> { <#p> . }"));
  test("highlightShExC: a comment containing //", { todo: BUG }, () => same("highlightShExC", "ex:S { ex:p . } # x // y"));
  test("highlightShExC: the data-included ShExR.shex", { todo: BUG }, () => same("highlightShExC", read("ShExR.shex")));

  // KNOWN BUG: stashStrings puts strings back into the HTML unescaped, so a
  // "<" in a string literal starts a tag and its text disappears.
  const STR = "stashStrings restores string literals without HTML-escaping them";
  test("highlightShExC: a string containing <", { todo: STR }, () => same("highlightShExC", 'ex:S { ex:p ["a <b>"] }'));
  test("highlightTurtle: a string containing <", { todo: STR }, () => same("highlightTurtle", 'ex:x ex:p "a <b>" .'));

  // KNOWN BUG: keywords are highlighted inside comments.
  test("highlightShExC: no keyword markup inside a comment",
       { todo: "the keyword rule runs over comment spans" },
       () => assert.doesNotMatch(hl("ex:S {} # a comment"), /comment'>[^<]*<span class='keyword'>/));
});
