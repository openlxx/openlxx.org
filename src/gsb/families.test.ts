import { describe, expect, it } from "vitest";
import { familiesAt, readFamilies } from "./families.js";

describe("witness families (#217, rule 21)", () => {
  const rows = readFamilies();
  it("gives B kaige only inside the revised stretches, from the kaige counts", () => {
    expect(familiesAt(rows, "2kgdms", "10:1").get("swete B")).toBe("kaige");
    expect(familiesAt(rows, "2kgdms", "9:13").get("swete B")).toBeUndefined();
    expect(familiesAt(rows, "judg", "5:1").get("swete B")).toBe("kaige");
    expect(rows.find((r) => r.manuscript === "B")?.basis).toContain(
      "data/reports/kaige/revised.tsv"
    );
  });
  it("gives the Lucianic group in Kingdoms, each edition by its own sigla", () => {
    const f = familiesAt(rows, "1kgdms", "1:1");
    expect(f.get("brooke-mclean c₂")).toBe("Lucianic");
    expect(f.get("holmes-parsons 82")).toBe("Lucianic");
    expect(f.get("swete B")).toBeUndefined();
    expect(familiesAt(rows, "ruth", "1:1").size).toBe(0);
  });
  it("gives Judges' Lucianic group, glnow with K and Z, and Holmes–Parsons 54 59 75 82", () => {
    const f = familiesAt(rows, "judg", "5:1");
    expect(["g", "l", "n", "o", "w", "K", "Z"].map((s) => f.get(`brooke-mclean ${s}`))).toEqual(
      Array(7).fill("Lucianic")
    );
    expect(["54", "59", "75", "82"].map((s) => f.get(`holmes-parsons ${s}`))).toEqual(
      Array(4).fill("Lucianic")
    );
    expect(f.get("brooke-mclean b")).toBeUndefined();
    expect(f.get("holmes-parsons 19")).toBeUndefined();
  });
  it("gives 87 in Daniel as Hexaplaric", () => {
    expect(familiesAt(rows, "dan", "3:24").get("swete 87")).toBe("Hexaplaric");
  });
});
