import { existsSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { readListen } from "./listen.js";
import { App } from "./src/App.js";
import type { Listen } from "./src/page.js";

const root = join(import.meta.dirname, "..");
const DB = join(root, "build", "gsb", "gsb.sqlite");

describe("the listen page from the database", () => {
  let listen: Listen;
  beforeAll(async () => {
    if (!existsSync(DB)) throw new Error(`${DB} is missing: run \`make gsb/db\` first.`);
    listen = await readListen(DB, join(root, "data", "audio", "word"));
  }, 30_000);

  it("gives β its sound from koine.ts and printed examples, most used first", () => {
    const beta = listen.consonants.find((r) => r.letters?.includes("β"))!;
    expect(beta).toMatchObject({ sound: "v", lemmas: false });
    expect(beta.examples.length).toBe(6);
    expect(beta.examples.every((w) => w.spelling.includes("β") && w.ipa.includes("v"))).toBe(true);
    const uses = beta.examples.map((w) => w.uses);
    expect(uses).toEqual([...uses].sort((a, b) => b - a));
    // ε and αι share one rule, as they share one sound.
    expect(listen.vowels.find((r) => r.sound === "ɛ")?.letters).toEqual(["ε", "αι"]);
  });

  it("renders play buttons for main.tsx to wire", () => {
    const html = renderToString(<App page={{ kind: "listen", listen }} />);
    const w = listen.common[0];
    expect(html).toContain(`data-audio="${w.audio}" aria-label="Play ${w.word}" hidden=""`);
    expect(existsSync(join(root, "data", "audio", "word", w.audio))).toBe(true);
  });
});
