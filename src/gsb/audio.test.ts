// The word-audio generator with espeak-ng and ffmpeg stood in for by a stub
// that records the command lines and writes small files, on a fixture tree;
// `check` on the committed data/audio/ against a database holding the
// manifest's rows; and, where espeak-ng and ffmpeg are installed, real files,
// which at the pinned versions must come out byte for byte as committed.

import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  PINNED,
  type Row,
  type Tools,
  commands,
  readManifest,
  SETTINGS,
  systemTools,
  toolsProblem,
} from "./audio.js";
import { audioCli, USAGE } from "./audio-cli.js";

const roots: string[] = [];
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));

/** A database at DB holding ROWS as its pronunciations table. */
async function makeDb(db: string, rows: readonly Row[]): Promise<void> {
  mkdirSync(join(db, ".."), { recursive: true });
  rmSync(db, { force: true });
  const c = await sqlite.open({ filename: db, driver: sqlite3.Database });
  await c.exec("CREATE TABLE pronunciations (spelling TEXT, ipa TEXT, espeak TEXT, audio TEXT)");
  await c.exec("BEGIN");
  for (const r of rows) {
    await c.run(
      "INSERT INTO pronunciations VALUES (?, ?, ?, ?)",
      r.spelling,
      r.ipa,
      r.espeak,
      r.audio
    );
  }
  await c.exec("COMMIT");
  await c.close();
}

/** What the tools at VERSIONS print for the version and encoder queries. */
function toolOutput(versions: { "espeak-ng": string; ffmpeg: string } = PINNED): Tools["output"] {
  return (cmd, args) => ({
    code: 0,
    stdout:
      cmd === "espeak-ng"
        ? `eSpeak NG text-to-speech: ${versions["espeak-ng"]}  Data at: /x\n`
        : args.includes("-encoders")
          ? " A..... libmp3lame\n"
          : `ffmpeg version ${versions.ffmpeg} Copyright (c) 2000-2026 the FFmpeg developers\n`,
  });
}

/** Stub tools: espeak-ng writes the phonemes as the WAV, ffmpeg copies it to its output. */
function stubTools(fail: (phonemes: string) => boolean = () => false) {
  const calls: [string, string[]][] = [];
  const tools: Tools = {
    output: toolOutput(),
    run: (cmd, args) => {
      calls.push([cmd, args]);
      if (cmd === "espeak-ng") {
        const phonemes = args[args.length - 1];
        if (fail(phonemes)) return Promise.resolve(1);
        writeFileSync(args[args.indexOf("-w") + 1], phonemes);
      } else {
        writeFileSync(args[args.length - 1], readFileSync(args[args.indexOf("-i") + 1]));
      }
      return Promise.resolve(0);
    },
  };
  return { calls, tools };
}

const ROWS: Row[] = [
  { audio: "a1rxh3.mp3", spelling: "ἀρχή", espeak: "ar'xe", ipa: "arˈxe" },
  { audio: "kh3th.mp3", spelling: "κήτη", espeak: "'kete", ipa: "ˈkete" },
  { audio: "gh5.mp3", spelling: "γῆ", espeak: "'je", ipa: "ˈʝe" },
];

describe("gsb-audio on a fixture tree", () => {
  let root: string;
  let lines: string[];
  let out: string;
  const run = async (args: string[], tools: Tools = stubTools().tools) => {
    const cwd = process.cwd();
    process.chdir(root);
    try {
      return await audioCli(args, { tools, jobs: 2, say: (l) => lines.push(l) }, (s) => (out += s));
    } finally {
      process.chdir(cwd);
    }
  };
  const words = () => readdirSync(join(root, "data/audio/word")).sort();
  const manifest = () => readFileSync(join(root, "data/audio/words.tsv"), "utf8");

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), "gsb-audio-"));
    roots.push(root);
    lines = [];
    out = "";
    await makeDb(join(root, "build/gsb/gsb.sqlite"), ROWS);
  });

  it("makes every file, then nothing, and check passes", async () => {
    const { calls, tools } = stubTools();
    expect(await run([], tools)).toBe(0);
    expect(lines).toEqual(["gsb-audio: 3 files, 3 to make, 0 removed"]);
    expect(words()).toEqual(["a1rxh3.mp3", "gh5.mp3", "kh3th.mp3"]);
    expect(readFileSync(join(root, "data/audio/word/kh3th.mp3"), "utf8")).toBe("[['kete]]");
    expect(manifest()).toBe(
      "audio\tspelling\tespeak\tipa\tsettings\n" +
        `a1rxh3.mp3\tἀρχή\tar'xe\tarˈxe\t${SETTINGS}\n` +
        `gh5.mp3\tγῆ\t'je\tˈʝe\t${SETTINGS}\n` +
        `kh3th.mp3\tκήτη\t'kete\tˈkete\t${SETTINGS}\n`
    );
    expect(calls).toHaveLength(6);
    lines = [];
    calls.length = 0;
    expect(await run([], tools)).toBe(0);
    expect(calls).toEqual([]);
    expect(lines).toEqual(["gsb-audio: 3 files, 0 to make, 0 removed"]);
    lines = [];
    expect(await run(["check"])).toBe(0);
    expect(lines).toEqual(["gsb-audio: 3 files, all current"]);
  });

  it("remakes a missing or changed file and removes an unused one", async () => {
    const { calls, tools } = stubTools();
    await run([], tools);
    rmSync(join(root, "data/audio/word/a1rxh3.mp3"));
    writeFileSync(join(root, "data/audio/word/old.mp3"), "x");
    // what a killed run leaves
    writeFileSync(join(root, "data/audio/word/gh5.mp3.wav"), "x");
    writeFileSync(join(root, "data/audio/word/gh5.mp3.tmp.mp3"), "x");
    await makeDb(join(root, "build/gsb/gsb.sqlite"), [
      ROWS[0],
      { ...ROWS[1], espeak: "'kEtE", ipa: "ˈkɛtɛ" },
      ROWS[2],
    ]);
    lines = [];
    expect(await run(["check"])).toBe(1);
    expect(lines).toEqual([
      "missing or stale: a1rxh3.mp3 (ἀρχή)",
      "missing or stale: kh3th.mp3 (κήτη)",
      "no spelling uses: gh5.mp3.tmp.mp3",
      "no spelling uses: gh5.mp3.wav",
      "no spelling uses: old.mp3",
      "gsb-audio: 2 missing or stale, 3 extra; run `make gsb/audio`",
    ]);
    lines = [];
    calls.length = 0;
    expect(await run([], tools)).toBe(0);
    expect(lines).toEqual(["gsb-audio: 3 files, 2 to make, 3 removed"]);
    expect(calls.map(([c, a]) => [c, a[a.length - 1]]).sort()).toEqual([
      ["espeak-ng", "[['kEtE]]"],
      ["espeak-ng", "[[ar'xe]]"],
      ["ffmpeg", "data/audio/word/a1rxh3.mp3.tmp.mp3"],
      ["ffmpeg", "data/audio/word/kh3th.mp3.tmp.mp3"],
    ]);
    expect(words()).toEqual(["a1rxh3.mp3", "gh5.mp3", "kh3th.mp3"]);
    expect(manifest()).toContain(`kh3th.mp3\tκήτη\t'kEtE\tˈkɛtɛ\t${SETTINGS}\n`);
    expect(readManifest(join(root, "data/audio/words.tsv")).get("kh3th.mp3")).toEqual([
      "'kEtE",
      SETTINGS,
    ]);
  });

  it("leaves a failed file out of the manifest and fails", async () => {
    const { tools } = stubTools((p) => p === "[['je]]");
    expect(await run([], tools)).toBe(1);
    expect(lines).toEqual([
      "gsb-audio: 3 files, 3 to make, 0 removed",
      "gsb-audio: failed: gh5.mp3 (γῆ, [['je]])",
      "gsb-audio: 1 file(s) failed",
    ]);
    expect(words()).toEqual(["a1rxh3.mp3", "kh3th.mp3"]);
    expect(manifest()).not.toContain("gh5.mp3");
  });

  it("remakes every file when the settings recorded differ", async () => {
    const { tools } = stubTools();
    await run([], tools);
    const p = join(root, "data/audio/words.tsv");
    writeFileSync(p, readFileSync(p, "utf8").replaceAll("-s 115", "-s 120"));
    lines = [];
    expect(await run(["check"])).toBe(1);
    expect(lines.at(-1)).toBe("gsb-audio: 3 missing or stale, 0 extra; run `make gsb/audio`");
  });

  it("says what is missing", async () => {
    rmSync(join(root, "build/gsb/gsb.sqlite"));
    expect(await run(["check"])).toBe(1);
    expect(lines).toEqual(["gsb-audio: build/gsb/gsb.sqlite is missing; run `make gsb/db` first"]);
    lines = [];
    const { tools } = stubTools();
    const noEspeak: Tools = { ...tools, output: () => ({ code: 127, stdout: "" }) };
    expect(await run([], noEspeak)).toBe(1);
    expect(lines).toEqual([
      "gsb-audio: espeak-ng not found; install it (apt-get install espeak-ng / brew install espeak-ng)",
    ]);
    const noLame: Tools = { ...tools, output: () => ({ code: 0, stdout: "" }) };
    expect(toolsProblem(noLame)).toBe("ffmpeg with libmp3lame not found; install ffmpeg");
  });

  it("refuses to make files with tools other than the pinned versions, and check says so", async () => {
    const { calls, tools } = stubTools();
    const other: Tools = {
      ...tools,
      output: toolOutput({ "espeak-ng": "1.51.1", ffmpeg: PINNED.ffmpeg }),
    };
    const message =
      `espeak-ng is 1.51.1, not ${PINNED["espeak-ng"]}; install espeak-ng ${PINNED["espeak-ng"]}, ` +
      "the versions the committed audio is made with (PINNED in src/gsb/audio.ts)";
    expect(await run([], other)).toBe(1);
    expect(calls).toEqual([]);
    expect(lines).toEqual([`gsb-audio: ${message}`]);
    expect(
      toolsProblem({ ...tools, output: toolOutput({ "espeak-ng": "1.52.1", ffmpeg: "8.0" }) })
    ).toBe(
      `espeak-ng is 1.52.1, not ${PINNED["espeak-ng"]}, ffmpeg is 8.0, not ${PINNED.ffmpeg}; ` +
        `install espeak-ng ${PINNED["espeak-ng"]} and ffmpeg ${PINNED.ffmpeg}, ` +
        "the versions the committed audio is made with (PINNED in src/gsb/audio.ts)"
    );
    await run([], tools);
    lines = [];
    expect(await run(["check"], other)).toBe(0);
    expect(lines).toEqual([
      `gsb-audio: \`make gsb/audio\` would refuse: ${message}`,
      "gsb-audio: 3 files, all current",
    ]);
  });

  it("answers say and a wrong command", async () => {
    expect(await run(["say", "ἀρχή", "σνʹ"])).toBe(0);
    expect(out).toBe("ἀρχή\tarˈxe\t[[ar'xe]]\ta1rxh3.mp3\nσνʹ\t-\t[[-]]\t-\n");
    for (const args of [["say"], ["check", "x"], ["make"]]) {
      lines = [];
      expect(await run(args)).toBe(2);
      expect(lines).toEqual([USAGE]);
    }
  });
});

describe("the committed data/audio/", () => {
  const rows: Row[] = readFileSync("data/audio/words.tsv", "utf8")
    .split("\n")
    .slice(1)
    .filter((l) => l !== "")
    .map((l) => {
      const [audio, spelling, espeak, ipa] = l.split("\t");
      return { audio, spelling, espeak, ipa };
    });

  it("passes check against its own rows", async () => {
    const root = mkdtempSync(join(tmpdir(), "gsb-audio-data-"));
    roots.push(root);
    const db = join(root, "gsb.sqlite");
    await makeDb(db, rows);
    const lines: string[] = [];
    expect(
      await audioCli(["check"], {
        db,
        dir: "data/audio/word/",
        tools: stubTools().tools,
        say: (l) => lines.push(l),
      })
    ).toBe(0);
    expect(lines).toEqual([`gsb-audio: ${rows.length} files, all current`]);
  }, 60_000);

  const haveTools =
    spawnSync("espeak-ng", ["--version"]).status === 0 &&
    (
      spawnSync("ffmpeg", ["-hide_banner", "-encoders"], { encoding: "utf8" }).stdout ?? ""
    ).includes("libmp3lame");

  // Only the pinned versions make the committed bytes, and `generate` refuses others (#106).
  const offPin = haveTools ? toolsProblem(systemTools) : null;
  const skipped = offPin ? ` [skipped: ${offPin}]` : "";

  it.skipIf(!haveTools || offPin !== null)(
    `makes files byte for byte as committed (real espeak-ng ${PINNED["espeak-ng"]} and ffmpeg ${PINNED.ffmpeg})${skipped}`,
    async () => {
      const root = mkdtempSync(join(tmpdir(), "gsb-audio-real-"));
      roots.push(root);
      const db = join(root, "gsb.sqlite");
      // made in #105 with the pinned versions (the older files, like
      // a1rxh3.mp3, came from an earlier toolchain that was not recorded)
      const picked = rows.filter((r) => ["broxh3.mp3", "e1plh3sqhn.mp3"].includes(r.audio));
      expect(picked).toHaveLength(2);
      await makeDb(db, picked);
      const dir = join(root, "word") + "/";
      const manifest = join(root, "words.tsv");
      const lines: string[] = [];
      expect(await audioCli([], { db, dir, manifest, say: (l) => lines.push(l) })).toBe(0);
      for (const r of picked) {
        expect(readFileSync(dir + r.audio)).toEqual(readFileSync(`data/audio/word/${r.audio}`));
      }
      expect(existsSync(dir + "broxh3.mp3.wav")).toBe(false);
    },
    60_000
  );

  it.skipIf(!haveTools || offPin !== null)(
    `makes a word whose delayed frames libmp3lame once refused (real espeak-ng and ffmpeg)${skipped}`,
    async () => {
      const root = mkdtempSync(join(tmpdir(), "gsb-audio-pad-"));
      roots.push(root);
      const db = join(root, "gsb.sqlite");
      await makeDb(db, [
        { audio: "blabero3s.mp3", spelling: "βλαβερόσ", espeak: "vlavE'ros", ipa: "vlavɛˈros" },
      ]);
      const dir = join(root, "word") + "/";
      const manifest = join(root, "words.tsv");
      const lines: string[] = [];
      expect(await audioCli([], { db, dir, manifest, say: (l) => lines.push(l) })).toBe(0);
      expect(readdirSync(dir)).toEqual(["blabero3s.mp3"]);
    },
    60_000
  );
});

describe("the tool command lines", () => {
  it("are the Guile's", () => {
    const c = commands(ROWS[0], "d/a1rxh3.mp3");
    expect(["espeak-ng", ...c.espeak].join(" ")).toBe(
      "espeak-ng -v grc -s 115 -p 45 -w d/a1rxh3.mp3.wav [[ar'xe]]"
    );
    expect(["ffmpeg", ...c.ffmpeg].join(" ")).toBe(
      "ffmpeg -nostdin -v error -y -i d/a1rxh3.mp3.wav -af " +
        "silenceremove=start_periods=1:start_threshold=-50dB,areverse," +
        "silenceremove=start_periods=1:start_threshold=-50dB,areverse," +
        "adelay=50:all=1,aresample=22050 " +
        "-ac 1 -ar 22050 -c:a libmp3lame -b:a 32k -fflags +bitexact -flags:a +bitexact " +
        "-map_metadata -1 -id3v2_version 0 -write_xing 0 -f mp3 d/a1rxh3.mp3.tmp.mp3"
    );
  });
});
