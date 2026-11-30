// Word audio in the browser: one player for the whole page, so starting a
// verse or a word stops whatever was playing.
import { AUDIO } from "./page";

export type Stop = () => void;

let playing: Stop | null = null;

/**
 * Plays FILES (names under AUDIO) one after another, calling ONWORD(i) as
 * each starts and ONEND(failed) once, at the end, on a load error, or when
 * the returned function (or the next play) stops it. FILES must not be empty.
 */
export function play(
  files: string[],
  onWord: (i: number) => void,
  onEnd: (failed: boolean) => void
): Stop {
  playing?.();
  const audio = new Audio();
  let i = 0;
  let done = false;
  const finish = (failed: boolean) => {
    if (done) return;
    done = true;
    audio.onended = audio.onerror = null;
    audio.pause();
    if (playing === stop) playing = null;
    onEnd(failed);
  };
  const stop = () => finish(false);
  const next = () => {
    if (i >= files.length) return finish(false);
    onWord(i);
    audio.src = AUDIO + files[i++];
    audio.play().catch((e: unknown) => {
      if (!(e instanceof DOMException && e.name === "AbortError")) finish(true);
    });
  };
  audio.onended = next;
  audio.onerror = () => finish(true);
  playing = stop;
  next();
  return stop;
}
