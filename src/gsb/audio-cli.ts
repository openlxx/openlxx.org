// The Greek Source Bible's word-audio command (`npm run gsb:audio`, `make
// gsb/audio`, `make gsb/audio/check`), over ./audio.ts:
//
//   npm run gsb:audio                      make missing or changed files
//   npm run gsb:audio -- check             fail if a file is missing, stale or extra
//   npm run gsb:audio -- say WORD...       print the IPA, phonemes and file of a word or lemma
//
// Needs espeak-ng (with its grc voice) and ffmpeg built with libmp3lame, at
// the versions in PINNED (./audio.ts), and
// the database (`make gsb/db`). Ported from scripts/gsb-audio.scm and
// scripts/gsb-audio.sh in jamesaorson/ursinia: the messages are the Guile's,
// with the command named as it is run here. Like gsb-audio.sh it first moves
// to the repo root; `audioCli` itself works under the current directory, so a
// test can run it on a fixture tree.

import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { AudioExit, type AudioOptions, check, generate } from "./audio.js";
import { koineAudioName, koineEspeak, koineIpa } from "./koine.js";

export const USAGE = "usage: npm run gsb:audio -- [check | say LEMMA...]";

/**
 * Run the command with ARGS; its exit code. Messages go to OPTIONS.say
 * (standard error), the lines of `say` to OUT (standard output).
 */
export async function audioCli(
  args: string[],
  options: AudioOptions = {},
  out: (s: string) => void = (s) => process.stdout.write(s)
): Promise<number> {
  const say = options.say ?? ((l: string) => process.stderr.write(l + "\n"));
  try {
    if (args.length === 0) {
      await generate({ ...options, say });
    } else if (args.length === 1 && args[0] === "check") {
      await check({ ...options, say });
    } else if (args.length > 1 && args[0] === "say") {
      for (const l of args.slice(1)) {
        out(
          `${l}\t${koineIpa(l) ?? "-"}\t[[${koineEspeak(l) ?? "-"}]]\t${koineAudioName(l) ?? "-"}\n`
        );
      }
    } else {
      say(USAGE);
      return 2;
    }
    return 0;
  } catch (e) {
    if (e instanceof AudioExit) {
      say(e.message);
      return e.code;
    }
    throw e;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
  process.exitCode = await audioCli(process.argv.slice(2));
}
