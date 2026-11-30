import { describe, expect, it } from "vitest";
import { bibleBooks, bookByDisplayName, bookSlug, textToId } from "./bible.js";

describe("bible books", () => {
  it("numbers the 66 books in canonical order", () => {
    expect(bibleBooks.length).toBe(66);
    expect([bibleBooks[0], bibleBooks[18], bibleBooks[65]]).toEqual([
      { order: 1, displayName: "Genesis" },
      { order: 19, displayName: "Psalm" },
      { order: 66, displayName: "Revelation" },
    ]);
  });

  it("slugs display names as the heading ids were made", () => {
    expect(textToId("Song of Solomon")).toBe("song-of-solomon");
    expect(textToId("Ἐν ΑΡΧΗΣ\tx")).toBe("ἐν-αρχησ-x");
    expect(
      ["1 Samuel", "Psalm", "Song of Solomon"].map((n) => bookSlug(bookByDisplayName(n)!))
    ).toEqual(["1-samuel", "psalm", "song-of-solomon"]);
    expect(bookByDisplayName("Psalms")).toBe(null);
  });
});
