import { describe, expect, it } from "vitest";
import {
  cardContent,
  cardsOf,
  countText,
  editCard,
  hasManagedMarkers,
  instruccionesChangeToAction,
  instruccionesKey,
  joinBody,
  opensInFreeText,
  otherSections,
  pyLstrip,
  pyRstrip,
  pySplitWords,
  pyStrip,
  sizeStatus,
  splitBody,
} from "./instruccionesModel";

const START = "<!-- agent-dex:lessons:start (no editar a mano; lo gestiona el Gimnasio) -->";
const END = "<!-- agent-dex:lessons:end -->";
const BLOCK = `\n${START}\n- one\n- two\n${END}\n`;

// Literals copied from api/tests/test_agent_editor_body.py (the server splitter this file mirrors).
const SERVER_SAMPLES = [
  "",
  "   \n\n  ",
  "Just a preamble.\nMore text.\n",
  "Intro\n## Rol\na\n## Reglas\nb\n## Formato de salida\nc\n## Límites\nd\n## Funciones\ne\n",
  "## Role\na\n## Rules\nb\n## Output format\nc\n## Limits\nd\n## Capabilities\ne\n",
  "## Rol\na\n## Notas\nx\n## Reglas\nb\n",
  "## Rol\n```\n## Reglas\n```\ntext\n## Reglas\nb\n",
  "~~~\n## Rol\n~~~\n",
  "## Rol\r\na\r\n## Reglas\r\nb\r\n",
  "## Rol\na\r\n## Reglas\nb",
  "no newline at end",
  "## Rol",
  "##Rol\n ## Rol\n### Rol\n",
];

const BLOCK_SAMPLES = [
  `## Rol\na\n${BLOCK}`,
  `## Rol\na\n\n${START}\n- x\n${END}`,
  `${START}\n${END}\n`,
  `## Rol\na\n${BLOCK}## Notas\nafter\n`, // block in the middle
  `a\n${START}\n- x\n`, // start only
  `a\n${END}\n`, // end only
  `a\n${START}\n1\n${END}\n${START}\n2\n${END}\n`, // duplicated
  `a\n${END}\n${START}\n`, // reversed
  `${START}\n${START}\n${END}\n`,
  `${START}\n${END}\n${END}\n`,
  `\`\`\`\n${START}\n\`\`\`\n`, // inside a fence
  `\`\`\`\n${END}\n\`\`\`\n\n${START}\n- a\n${END}\n`,
  `## Rol\na\n${BLOCK}trailing text\n`,
  `## Rol\r\na\r\n\r\n${START}\r\n- one\r\n${END}\r\n`,
  `## Rol\na\n${BLOCK}   \n\n`,
];

const OWN_SAMPLES = [
  "Hola",
  "\n\n",
  "\r\n",
  "\r",
  "a\rb\n## Rol\rx",
  "## Rol\n## Reglas\n## Formato de salida\n## Límites\n## Funciones\n",
  "## ROLE\nx\n## LIMITES\ny\n## límites\nz\n## capabilities\nw\n",
  "## Rol\nuno\n## Rol\ndos\n",
  "```\n## Rol\n",
  "````\n```\n## Rol\n````\n## Reglas\nx",
  "``` js\n## Rol\n```\n## Reglas\n",
  "```a`b\n## Rol\n",
  "  ```\n## Rol\n  ```\n",
  "    ```\n## Rol\n",
  "## Rol \t\nx\n",
  "😀 emoji\n## Reglas\n😀\n",
  "## Rol\na\n\n\n",
];

const ALL = [...SERVER_SAMPLES, ...BLOCK_SAMPLES, ...OWN_SAMPLES];

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("splitBody / joinBody roundtrip", () => {
  it.each(ALL.map((b, i) => [i, b] as const))("sample %i is lossless", (_i, body) => {
    expect(joinBody(splitBody(body))).toBe(body);
  });

  it("is lossless for 2000 seeded random strings over a rich alphabet", () => {
    const tokens = [
      "## Rol", "## Reglas\n", "## Formato de salida\r\n", "## Límites\n", "## Funciones\n", "## Other\n", "##", "## ",
      "```\n", "~~~\n", "````\n", "```js\n", "  ```\n", START + "\n", END + "\n", START, END, "\r\n", "\n", "\r", "text", " ", "\t",
      "😀", "é", "- item\n", "\n\n",
    ];
    const rnd = mulberry32(20261030);
    for (let n = 0; n < 2000; n++) {
      const len = Math.floor(rnd() * 24);
      let body = "";
      for (let i = 0; i < len; i++) body += tokens[Math.floor(rnd() * tokens.length)];
      expect(joinBody(splitBody(body))).toBe(body);
    }
  });

  it("keeps the block verbatim and last in guided mode", () => {
    const body = `## Rol\na\n${BLOCK}`;
    const m = splitBody(body);
    expect(m.mode).toBe("guided");
    expect(m.block?.text).toBe(BLOCK);
    expect(m.sections.map((s) => s.text).join("")).toBe("## Rol\na\n");
  });
});

describe("section splitting (server cases)", () => {
  it("has an empty preamble rol for an empty body", () => {
    const m = splitBody("");
    expect(m.mode).toBe("guided");
    expect(m.sections).toEqual([{ title: null, canonical: "rol", text: "" }]);
  });

  it("treats the preamble as rol with no title", () => {
    const m = splitBody("Intro text\n## Reglas\nx\n");
    expect(m.sections[0]).toEqual({ title: null, canonical: "rol", text: "Intro text\n" });
    expect(m.sections[1]).toEqual({ title: "Reglas", canonical: "reglas", text: "## Reglas\nx\n" });
  });

  it("has no preamble when the body starts with a heading", () => {
    const m = splitBody("## Rol\na\n");
    expect(m.sections).toHaveLength(1);
    expect(m.sections[0]!.title).toBe("Rol");
  });

  it.each([
    ["Rol", "rol"], ["ROLE", "rol"], ["reglas", "reglas"], ["Rules", "reglas"],
    ["Formato de salida", "formato"], ["output FORMAT", "formato"], ["Límites", "limites"], ["LIMITES", "limites"],
    ["limits", "limites"], ["Funciones", "funciones"], ["Capabilities", "funciones"], ["Otra cosa", null],
  ])("maps heading %s to %s", (title, canonical) => {
    const m = splitBody(`## ${title}\nx\n`);
    expect(m.sections).toHaveLength(1);
    expect(m.sections[0]!.canonical).toBe(canonical);
    expect(m.sections[0]!.title).toBe(title);
  });

  it("keeps unknown sections in place", () => {
    const m = splitBody("## Rol\na\n## Notas\nx\n## Reglas\nb\n");
    expect(m.sections.map((s) => s.canonical)).toEqual(["rol", null, "reglas"]);
    expect(m.sections[1]!.text).toBe("## Notas\nx\n");
  });

  it("ignores headings inside fences", () => {
    expect(splitBody("## Rol\n```\n## Reglas\n```\n~~~~\n## Límites\n~~~\n## Fake\n~~~~\n").sections).toHaveLength(1);
    expect(splitBody("##Rol\n ## Rol\n### Rol\n").sections).toHaveLength(1);
  });
});

describe("mode decisions", () => {
  it("is guided without structure or block", () => {
    expect(splitBody("just text").mode).toBe("guided");
    expect(splitBody("").mode).toBe("guided");
  });
  it.each([
    ["in the middle", `## Rol\na\n${BLOCK}## Notas\nb\n`],
    ["text after the end marker", `## Rol\na\n${BLOCK}trailing\n`],
    ["start only", `a\n${START}\n- x\n`],
    ["end only", `a\n${END}\n`],
    ["duplicated", `a\n${START}\n${END}\n${START}\n${END}\n`],
    ["reversed", `a\n${END}\n${START}\n`],
    ["inside a fence", `\`\`\`\n${START}\n${END}\n\`\`\`\n`],
    ["fence open at the end", "## Rol\n```\ncode\n"],
  ])("is free when the block is %s", (_n, body) => {
    const m = splitBody(body);
    expect(m.mode).toBe("free");
    expect(m.reason).toMatch(/\S/);
    expect(m.block).toBeNull();
    expect(joinBody(m)).toBe(body);
  });
  it("accepts whitespace after the end marker", () => {
    const body = `## Rol\na\n${BLOCK}  \n\n`;
    const m = splitBody(body);
    expect(m.mode).toBe("guided");
    expect(m.block?.text).toBe(BLOCK + "  \n\n");
  });
  it("opens in free text for a body with content but no headings, or a free model", () => {
    expect(opensInFreeText("just text")).toBe(true);
    expect(opensInFreeText("")).toBe(false);
    expect(opensInFreeText("   \n")).toBe(false);
    expect(opensInFreeText("Intro\n## Rol\nx\n")).toBe(false);
    expect(opensInFreeText(`a\n${START}\n`)).toBe(true);
  });
  it("detects managed markers", () => {
    expect(hasManagedMarkers(`a\n${START}\n`)).toBe(true);
    expect(hasManagedMarkers("a\n")).toBe(false);
  });
});

describe("cards", () => {
  const body = "Soy un revisor.\n\n## Reglas\n- una\n\n## Notas\nx\n\n## Reglas\nsegunda\n";
  it("lists five cards in order with content", () => {
    const cards = cardsOf(splitBody(body));
    expect(cards.map((c) => c.canonical)).toEqual(["rol", "reglas", "formato", "limites", "funciones"]);
    expect(cards.map((c) => c.name)).toEqual(["Rol", "Reglas", "Formato de salida", "Límites", "Funciones"]);
    expect(cards.map((c) => c.present)).toEqual([true, true, false, false, false]);
    expect(cardContent(splitBody(body), "rol")).toBe("Soy un revisor.\n\n");
    expect(cardContent(splitBody(body), "reglas")).toBe("- una\n\n");
    expect(cardContent(splitBody(body), "formato")).toBe("");
  });
  it("sends unknown and duplicate sections to the others list", () => {
    const others = otherSections(splitBody(body));
    expect(others.map((o) => o.title)).toEqual(["Notas", "Reglas"]);
    expect(others[1]!.preview).toBe("segunda");
  });
  it("prefers a heading rol over a blank preamble", () => {
    const m = splitBody("\n## Rol\nx\n");
    expect(cardContent(m, "rol")).toBe("x\n");
    expect(otherSections(m)).toEqual([]);
  });
});

describe("editCard", () => {
  const body = `Intro\n\n## Reglas\n- a\n\n## Notas\nkeep\n\n## Reglas\ndup\n${BLOCK}`;
  it("changes only the edited card", () => {
    const m = splitBody(body);
    const out = joinBody(editCard(m, "reglas", "- b\n\n"));
    expect(out).toBe(`Intro\n\n## Reglas\n- b\n\n## Notas\nkeep\n\n## Reglas\ndup\n${BLOCK}`);
  });
  it("edits the preamble without heading", () => {
    const out = joinBody(editCard(splitBody(body), "rol", "Nuevo\n\n"));
    expect(out).toBe(body.replace("Intro\n\n", "Nuevo\n\n"));
  });
  it("preserves the heading line verbatim (alias and eol)", () => {
    const b = "## RULES  \r\nold\r\n## Notas\r\nx\r\n";
    expect(joinBody(editCard(splitBody(b), "reglas", "new\n"))).toBe("## RULES  \r\nnew\r\n## Notas\r\nx\r\n");
  });
  it("adds the heading eol when the heading ended the file", () => {
    expect(joinBody(editCard(splitBody("## Reglas"), "reglas", "x"))).toBe("## Reglas\nx");
  });
  it("ends a middle section with a line ending", () => {
    expect(joinBody(editCard(splitBody("## Reglas\nold\n## Notas\nx\n"), "reglas", "new"))).toBe(
      "## Reglas\nnew\n## Notas\nx\n",
    );
  });
  it("creates a missing section at the end, before the block, with a blank separator", () => {
    const m = splitBody(`## Rol\na\n${BLOCK}`);
    const out = joinBody(editCard(m, "limites", "Para y pregunta"));
    expect(out).toBe(`## Rol\na\n\n## Límites\nPara y pregunta\n${BLOCK}`);
    expect(splitBody(out).block?.text).toBe(BLOCK);
  });
  it("creates sections in an empty body and without trailing newline", () => {
    expect(joinBody(editCard(splitBody(""), "reglas", "x"))).toBe("## Reglas\nx\n");
    expect(joinBody(editCard(splitBody("## Rol\na"), "funciones", "f"))).toBe("## Rol\na\n\n## Funciones\nf\n");
  });
  it("uses the dominant eol for new text and keeps untouched bytes", () => {
    const crlf = "## Rol\r\na\r\n## Reglas\r\nb\r\n";
    const out = joinBody(editCard(splitBody(crlf), "reglas", "x\ny\n"));
    expect(out).toBe("## Rol\r\na\r\n## Reglas\r\nx\r\ny\r\n");
    expect(out.replace(/\r\n/g, "")).not.toContain("\n");
    const made = joinBody(editCard(splitBody(crlf), "limites", "z"));
    expect(made).toBe(crlf + "\r\n## Límites\r\nz\r\n");
    expect(made.replace(/\r\n/g, "")).not.toContain("\n");
  });
  it("keeps an LF body LF", () => {
    const out = joinBody(editCard(splitBody("## Rol\na\n"), "rol", "b\nc\n"));
    expect(out).toBe("## Rol\nb\nc\n");
  });
  it("removes an emptied section with a heading and empties the preamble", () => {
    const m = splitBody("Intro\n## Reglas\nx\n## Notas\ny\n");
    expect(joinBody(editCard(m, "reglas", ""))).toBe("Intro\n## Notas\ny\n");
    expect(joinBody(editCard(m, "rol", ""))).toBe("## Reglas\nx\n## Notas\ny\n");
  });
  it("does nothing when an absent card is cleared", () => {
    const m = splitBody("## Rol\na\n");
    expect(joinBody(editCard(m, "reglas", ""))).toBe("## Rol\na\n");
  });
  it("keeps the block byte-identical after any edit", () => {
    const m = splitBody(`## Rol\na\n${BLOCK}   \n`);
    for (const c of ["rol", "reglas", "formato", "limites", "funciones"] as const) {
      for (const text of ["", "x", "x\n\n", "multi\nline"]) {
        const next = editCard(m, c, text);
        expect(next.block?.text).toBe(BLOCK + "   \n");
        expect(joinBody(next).endsWith(BLOCK + "   \n")).toBe(true);
      }
    }
  });
  it("leaves a free model untouched", () => {
    const m = splitBody(`a\n${START}\n`);
    expect(editCard(m, "rol", "zzz")).toBe(m);
  });
  it("seeded edits only ever change the target section", () => {
    const rnd = mulberry32(7);
    const heads = ["## Rol\n", "## Reglas\n", "## Notas\n", "## Límites\r\n"];
    for (let n = 0; n < 300; n++) {
      let b = rnd() < 0.5 ? "pre\n" : "";
      for (let i = 0; i < 4; i++) if (rnd() < 0.7) b += heads[Math.floor(rnd() * heads.length)] + "txt" + i + "\n";
      const m = splitBody(b);
      const others = otherSections(m).map((o) => o.title);
      const next = editCard(m, "funciones", "nuevo");
      expect(otherSections(next).map((o) => o.title)).toEqual(others);
      expect(joinBody(next).startsWith(b)).toBe(true);
    }
  });
});

describe("counters", () => {
  it("counts an emoji as one character and by UTF-8 bytes", () => {
    expect(countText("😀")).toEqual({ chars: 1, bytes: 4 });
    expect(countText("aé")).toEqual({ chars: 2, bytes: 3 });
    expect(countText("")).toEqual({ chars: 0, bytes: 0 });
  });
  it("reports the soft warning above 8,000 characters and the error above 256 KB", () => {
    expect(sizeStatus("a".repeat(8000))).toBe("ok");
    expect(sizeStatus("a".repeat(8001))).toBe("long");
    expect(sizeStatus("a".repeat(256 * 1024))).toBe("long");
    expect(sizeStatus("a".repeat(256 * 1024 + 1))).toBe("too-large");
    expect(sizeStatus("😀".repeat(70000))).toBe("too-large"); // 280,000 bytes, 70,000 chars
  });
});

describe("wiring helpers", () => {
  it("builds a keyed panel id and the body action", () => {
    expect(instruccionesKey("a1")).toBe("instrucciones-a1");
    expect(instruccionesChangeToAction("x")).toEqual({ type: "edit/body", body: "x" });
  });
});

// Code points for which Python 3 str.isspace() is true, computed with Python over 0..0x10FFFF.
const PY_SPACE = [
  0x9, 0xa, 0xb, 0xc, 0xd, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x85, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003,
  0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
];

describe("Python-compatible whitespace helpers", () => {
  it("treat exactly Python's whitespace set as blank, for every code point", () => {
    const set = new Set(PY_SPACE);
    for (let cp = 0; cp < 0x110000; cp++) {
      if (cp >= 0xd800 && cp <= 0xdfff) continue;
      const ch = String.fromCodePoint(cp);
      if ((pyStrip(ch + "x" + ch) === "x") !== set.has(cp)) throw new Error(`code point ${cp.toString(16)}`);
    }
  });
  it("differs from JS trim exactly where Python differs", () => {
    expect(pyStrip("\x1cRol\x85")).toBe("Rol");
    expect(pyStrip("﻿Rol")).toBe("﻿Rol");
    expect(pyLstrip("\x85 a \x85")).toBe("a \x85");
    expect(pyRstrip("\x85 a \x85")).toBe("\x85 a");
    expect(pySplitWords(" a\x1cb　 c﻿ ")).toEqual(["a", "b", "c﻿"]);
    expect(pySplitWords("")).toEqual([]);
  });
  it("parses headings and fences like the server for odd whitespace", () => {
    expect(splitBody("## \x1cRol\n").sections[0]!.canonical).toBe("rol");
    expect(splitBody("## Rol\x85\n").sections[0]!.canonical).toBe("rol");
    expect(splitBody("## ﻿Rol\n").sections[0]!.canonical).toBeNull();
    const closed = splitBody("```\n## Rol\n```\x85\n## Reglas\n");
    expect(closed.sections.map((s) => s.title)).toEqual([null, "Reglas"]);
  });
});

describe("lone CR at the end", () => {
  it("does not append a second line ending after a trailing lone CR", () => {
    const m = splitBody("## Rolx\r");
    expect(joinBody(m)).toBe("## Rolx\r");
    expect(joinBody(editCard(m, "limites", "z"))).toBe("## Rolx\r\n## Límites\nz\n");
    expect(joinBody(editCard(splitBody("a\rb\r"), "reglas", "z"))).toBe("a\rb\r\n## Reglas\nz\n");
    expect(joinBody(editCard(splitBody("## Rol\ra\r"), "reglas", "z"))).toBe("## Rol\ra\r\n## Reglas\nz\n");
  });
});
