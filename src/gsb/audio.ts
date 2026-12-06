// The Greek Source Bible's word audio (data/audio/README.md): one MP3 per
// spelling of a Septuagint word or lemma, in Imperial Koine pronunciation,
// under data/audio/word/. What to say comes from the database's
// pronunciations table (./koine.ts, loaded by `npm run gsb:db`); espeak-ng
// says it from phonemes and ffmpeg encodes it.
//
// data/audio/words.tsv records what each file was made from (phonemes and
// settings). A file is made again only when that changes, and a file no
// spelling uses any more is deleted, so the run is incremental and the files
// stay the same from one run to the next.
//
// Ported from scripts/gsb-audio.scm in jamesaorson/ursinia: the same tool
// command lines, manifest and messages, with the files under data/audio/
// where the Guile's are under assets/bible/gsb/audio/word/ and gsb/audio/.
// The external programs are run through `Tools`, so a test can stand in for
// them. Paths are relative to the working directory (the repo root, or a
// test fixture tree).

import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism } from "node:os";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";

export const DB = "build/gsb/gsb.sqlite";
export const DIR = "data/audio/word/";
export const MANIFEST = "data/audio/words.tsv";

// Changing any of these remakes every file (they are recorded per file).
const VOICE = "grc"; // espeak-ng's Ancient Greek voice: its phoneme table has ü, ɛ, ɣ, ð, θ
const SPEED = "115"; // words per minute: slow enough to hear each sound
const PITCH = "45";
export const SETTINGS =
  `espeak-ng -v ${VOICE} -s ${SPEED} -p ${PITCH}` +
  "; mp3 mono 22050 Hz 32 kbit/s, silence trimmed, 50 ms lead-in";

// The tool versions the committed audio is made with (#106). Other versions
// give files that sound the same but differ in their bytes, so `generate`
// refuses them. (Files from before #105 came from an earlier toolchain that
// was not recorded; they stay as they are until their phonemes change.)
export const PINNED = { "espeak-ng": "1.52.0", ffmpeg: "9.1" } as const;

/** A pronunciations row: one audio file. */
export interface Row {
  audio: string;
  spelling: string;
  espeak: string;
  ipa: string;
}

/** The external programs: RUN's result is the exit code, OUTPUT's also the standard output. */
export interface Tools {
  run(cmd: string, args: string[]): Promise<number>;
  output(cmd: string, args: string[]): { code: number; stdout: string };
}

/** The real programs, on PATH; their messages go to this process's standard error. */
export const systemTools: Tools = {
  run: (cmd, args) =>
    new Promise((resolve) => {
      const p = spawn(cmd, args, { stdio: ["ignore", "inherit", "inherit"] });
      p.on("error", () => resolve(127));
      p.on("close", (code) => resolve(code ?? 1));
    }),
  output: (cmd, args) => {
    const r = spawnSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return { code: r.error ? 127 : (r.status ?? 1), stdout: r.stdout ?? "" };
  },
};

export interface AudioOptions {
  db?: string;
  dir?: string;
  manifest?: string;
  tools?: Tools;
  /** How many files are made at once (default: the processor count). */
  jobs?: number;
  /** Where a message line goes (default: standard error). */
  say?: (line: string) => void;
}

/** A run that could not go on: its message is said, and the command exits with CODE. */
export class AudioExit extends Error {
  constructor(
    message: string,
    readonly code: number
  ) {
    super(message);
  }
}

function settled(o: AudioOptions) {
  return {
    db: o.db ?? DB,
    dir: o.dir ?? DIR,
    manifest: o.manifest ?? MANIFEST,
    tools: o.tools ?? systemTools,
    jobs: Math.max(1, o.jobs ?? availableParallelism()),
    say: o.say ?? ((l: string) => process.stderr.write(l + "\n")),
  };
}

/** Rows, one per audio file, sorted by file (SQL NULL reads as ""). */
export async function pronunciations(db: string): Promise<Row[]> {
  if (!existsSync(db)) {
    throw new AudioExit(`gsb-audio: ${db} is missing; run \`make gsb/db\` first`, 1);
  }
  const conn = await sqlite.open({
    filename: db,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY,
  });
  try {
    const rows = await conn.all<Record<keyof Row, string | null>[]>(
      "SELECT audio, spelling, espeak, ipa FROM pronunciations ORDER BY audio"
    );
    return rows.map((r) => ({
      audio: String(r.audio ?? ""),
      spelling: String(r.spelling ?? ""),
      espeak: String(r.espeak ?? ""),
      ipa: String(r.ipa ?? ""),
    }));
  } finally {
    await conn.close();
  }
}

/** File name -> [espeak, settings], from the manifest (empty when it is absent). */
export function readManifest(path: string): Map<string, [string, string]> {
  const h = new Map<string, [string, string]>();
  if (!existsSync(path)) return h;
  const lines = readFileSync(path, "utf8").split("\n");
  for (const l of lines.slice(1)) {
    const f = l.split("\t");
    if (f.length === 5) h.set(f[0], [f[2], f[4]]);
  }
  return h;
}

function writeManifest(path: string, rows: readonly Row[]): void {
  const tmp = `${path}.tmp`;
  const text =
    "audio\tspelling\tespeak\tipa\tsettings\n" +
    rows.map((r) => `${r.audio}\t${r.spelling}\t${r.espeak}\t${r.ipa}\t${SETTINGS}\n`).join("");
  writeFileSync(tmp, text);
  renameSync(tmp, path);
}

/** The .mp3 files in DIR, and .wav files an interrupted run left, sorted. */
function audioFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".mp3") || f.endsWith(".wav"))
    .sort();
}

function isCurrent(dir: string, manifest: Map<string, [string, string]>, r: Row): boolean {
  const m = manifest.get(r.audio);
  return existsSync(dir + r.audio) && m !== undefined && m[0] === r.espeak && m[1] === SETTINGS;
}

/** The espeak-ng and ffmpeg command lines that make OUT (through WAV and TMP) from R. */
export function commands(
  r: Row,
  out: string
): { wav: string; tmp: string; espeak: string[]; ffmpeg: string[] } {
  const wav = `${out}.wav`;
  const tmp = `${out}.tmp.mp3`;
  return {
    wav,
    tmp,
    espeak: ["-v", VOICE, "-s", SPEED, "-p", PITCH, "-w", wav, `[[${r.espeak}]]`],
    ffmpeg: [
      "-nostdin",
      "-v",
      "error",
      "-y",
      "-i",
      wav,
      "-af",
      "silenceremove=start_periods=1:start_threshold=-50dB," +
        "areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse," +
        // aresample at the same rate changes no byte, but hands libmp3lame
        // frames with the plane padding it needs; ffmpeg 9.1 rejects some of
        // adelay's ("inadequate AVFrame plane padding")
        "adelay=50:all=1,aresample=22050",
      "-ac",
      "1",
      "-ar",
      "22050",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "32k",
      "-fflags",
      "+bitexact",
      "-flags:a",
      "+bitexact",
      "-map_metadata",
      "-1",
      "-id3v2_version",
      "0",
      "-write_xing",
      "0",
      "-f",
      "mp3",
      tmp,
    ],
  };
}

/** Make the file for row R; true on success. */
async function synthesize(
  r: Row,
  dir: string,
  tools: Tools,
  say: (l: string) => void
): Promise<boolean> {
  const out = dir + r.audio;
  const c = commands(r, out);
  const ok =
    (await tools.run("espeak-ng", c.espeak)) === 0 && (await tools.run("ffmpeg", c.ffmpeg)) === 0;
  rmSync(c.wav, { force: true });
  if (ok) {
    renameSync(c.tmp, out);
  } else {
    rmSync(c.tmp, { force: true });
    say(`gsb-audio: failed: ${r.audio} (${r.spelling}, [[${r.espeak}]])`);
  }
  return ok;
}

/** What keeps the audio from being made (null when nothing). */
export function toolsProblem(tools: Tools = systemTools): string | null {
  if (tools.output("espeak-ng", ["--version"]).code !== 0) {
    return "espeak-ng not found; install it (apt-get install espeak-ng / brew install espeak-ng)";
  }
  const f = tools.output("ffmpeg", ["-hide_banner", "-encoders"]);
  if (!f.stdout.includes("libmp3lame")) return "ffmpeg with libmp3lame not found; install ffmpeg";
  const installed = {
    "espeak-ng": /text-to-speech: (\S+)/.exec(tools.output("espeak-ng", ["--version"]).stdout)?.[1],
    ffmpeg: /^ffmpeg version (\S+)/.exec(tools.output("ffmpeg", ["-version"]).stdout)?.[1],
  };
  const off = (Object.keys(PINNED) as (keyof typeof PINNED)[]).filter(
    (t) => installed[t] !== PINNED[t]
  );
  if (off.length === 0) return null;
  return (
    off.map((t) => `${t} is ${installed[t] ?? "of unknown version"}, not ${PINNED[t]}`).join(", ") +
    "; install " +
    off.map((t) => `${t} ${PINNED[t]}`).join(" and ") +
    ", the versions the committed audio is made with (PINNED in src/gsb/audio.ts)"
  );
}

/** Each row's file whether the manifest and the files say it is current, and the unused files. */
function survey(
  rows: readonly Row[],
  dir: string,
  manifestPath: string
): { stale: Row[]; extra: string[] } {
  const manifest = readManifest(manifestPath);
  const wanted = new Set(rows.map((r) => r.audio));
  return {
    stale: rows.filter((r) => !isCurrent(dir, manifest, r)),
    extra: audioFiles(dir).filter((f) => !wanted.has(f)),
  };
}

/** Make the missing or changed files, delete the unused ones and rewrite the manifest. */
export async function generate(options: AudioOptions = {}): Promise<void> {
  const o = settled(options);
  const problem = toolsProblem(o.tools);
  if (problem) throw new AudioExit(`gsb-audio: ${problem}`, 1);
  const rows = await pronunciations(o.db);
  const { stale: todo, extra } = survey(rows, o.dir, o.manifest);
  mkdirSync(o.dir.replace(/\/+$/, ""), { recursive: true });
  for (const f of extra) rmSync(o.dir + f);
  o.say(`gsb-audio: ${rows.length} files, ${todo.length} to make, ${extra.length} removed`);
  const results: boolean[] = new Array<boolean>(todo.length);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < todo.length) {
      const i = next++;
      results[i] = await synthesize(todo[i], o.dir, o.tools, o.say);
      done++;
      if (done % 500 === 0) o.say(`gsb-audio: ${done}/${todo.length}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(o.jobs, Math.max(1, todo.length)) }, worker));
  const failed = new Set(todo.filter((_, i) => !results[i]));
  // the manifest lists only files that were made
  writeManifest(
    o.manifest,
    rows.filter((r) => !failed.has(r))
  );
  if (failed.size > 0) throw new AudioExit(`gsb-audio: ${failed.size} file(s) failed`, 1);
}

/** Fail when a file is missing, stale or unused; say (without failing) what would keep `generate` from running. */
export async function check(options: AudioOptions = {}): Promise<void> {
  const o = settled(options);
  const rows = await pronunciations(o.db);
  const problem = toolsProblem(o.tools);
  if (problem) o.say(`gsb-audio: \`make gsb/audio\` would refuse: ${problem}`);
  const { stale, extra } = survey(rows, o.dir, o.manifest);
  for (const r of stale.slice(0, 20)) o.say(`missing or stale: ${r.audio} (${r.spelling})`);
  for (const f of extra.slice(0, 20)) o.say(`no spelling uses: ${f}`);
  if (stale.length === 0 && extra.length === 0) {
    o.say(`gsb-audio: ${rows.length} files, all current`);
  } else {
    throw new AudioExit(
      `gsb-audio: ${stale.length} missing or stale, ${extra.length} extra; run \`make gsb/audio\``,
      1
    );
  }
}
