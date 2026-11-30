// Builds the OpenLXX seal and the favicon set in web/public/: the seal (LXX in
// Cinzel 700, outlined, in a ring cut by a book line), the lockup with the name
// in Cinzel 600, the favicons and the web manifest. web/src/Seal.tsx carries
// the same path data for the header.
//
// Not part of the build; run it by hand after changing the design. It needs
// its own tools and the Cinzel TTFs (SIL Open Font License), kept out of the
// repository:
//   d=$(mktemp -d) && cp web/brand/build-logo.mjs "$d" && cd "$d"
//   npm i opentype.js@1.3.4 sharp png-to-ico
//   for w in 600 700; do curl -sS -A Wget -o cinzel-$w.ttf "$(curl -sS -A Wget \
//     "https://fonts.googleapis.com/css2?family=Cinzel:wght@$w" | grep -o 'https://[^)]*')"; done
//   node build-logo.mjs /path/to/openlxx.org/web/public
/* global process, Buffer, console */
import opentype from "opentype.js";
import sharp from "sharp";
import pngToIco from "png-to-ico";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const out = process.argv[2] || "out";
mkdirSync(out, { recursive: true });
const bold = opentype.loadSync("cinzel-700.ttf");
const semi = opentype.loadSync("cinzel-600.ttf");

const LIGHT = { bg: "#faf7f0", ink: "#1c1914", acc: "#7d2a1a" };
const DARK = { bg: "#14120f", ink: "#ece5d6", acc: "#f0a98c" };
const r = (n) => Math.round(n * 100) / 100;

// Lay out text glyph by glyph (kerning plus extra tracking in units of px).
function textPath(font, text, size, track = 0) {
  const glyphs = font.stringToGlyphs(text);
  const scale = size / font.unitsPerEm;
  let x = 0;
  const p = new opentype.Path();
  glyphs.forEach((g, i) => {
    p.extend(g.getPath(x, 0, size));
    x += g.advanceWidth * scale + track;
    if (i < glyphs.length - 1) x += font.getKerningValue(g, glyphs[i + 1]) * scale;
  });
  return p;
}
// Path data moved so its ink box is centred on cx and its cap top/baseline on the given lines.
function placed(path, cx, baseline) {
  const b = path.getBoundingBox();
  const dx = cx - (b.x1 + b.x2) / 2;
  const cmds = path.commands.map((c) => {
    const m = { ...c };
    for (const [kx, ky] of [
      ["x", "y"],
      ["x1", "y1"],
      ["x2", "y2"],
    ])
      if (kx in m) {
        m[kx] = r(m[kx] + dx);
        m[ky] = r(m[ky] + baseline);
      }
    return m;
  });
  const p = new opentype.Path();
  p.commands = cmds;
  return { d: p.toPathData(2), box: b };
}

// The seal in a 100x100 box centred on (50,50). heavy: the cut for 32 px and below.
function seal(heavy) {
  const size = 32 * (heavy ? 0.96 : 1);
  const letters = textPath(bold, "LXX", size);
  const b = letters.getBoundingBox();
  const capH = -b.y1; // baseline at 0, caps reach up to y1 (negative)
  const base = 51 + capH / 2;
  const barY = 51 - capH / 2 - 8 * (heavy ? 0.8 : 1) - 2;
  const ring = 3 * (heavy ? 1.8 : 1);
  const bw = 4 * (heavy ? 1.6 : 1);
  const cut = heavy ? 4.5 : 3.5;
  const e = 54,
    lift = 7,
    dip = 2;
  const book = `M${50 - e} ${r(barY)}Q${50 - e / 2} ${r(barY - lift)} 50 ${r(barY + dip)}Q${50 + e / 2} ${r(barY - lift)} ${50 + e} ${r(barY)}`;
  return { lxx: placed(letters, 50, base).d, book, ring, bw, cut };
}

// colours: an object, or null for a stylesheet that follows the colour scheme.
function sealSvg(s, colours, { id = "c", bg = null, vb = "-7 -7 114 114" } = {}) {
  const ink = colours ? colours.ink : "var(--ink)";
  const acc = colours ? colours.acc : "var(--acc)";
  const style = colours
    ? ""
    : `<style>:root{--ink:${LIGHT.ink};--acc:${LIGHT.acc}}@media (prefers-color-scheme:dark){:root{--ink:${DARK.ink};--acc:${DARK.acc}}}</style>`;
  const back = bg ? `<rect x="-7" y="-7" width="114" height="114" fill="${bg}"/>` : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" role="img" aria-label="OpenLXX">${style}${back}` +
    `<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="-10" y="-10" width="120" height="120"><rect x="-10" y="-10" width="120" height="120" fill="#fff"/>` +
    `<path d="${s.book}" fill="none" stroke="#000" stroke-width="${r(s.bw + s.cut * 2)}" stroke-linecap="round"/></mask></defs>` +
    `<circle cx="50" cy="50" r="44" fill="none" stroke="${ink}" stroke-width="${r(s.ring)}" mask="url(#${id})"/>` +
    `<path d="${s.book}" fill="none" stroke="${acc}" stroke-width="${r(s.bw)}" stroke-linecap="round"/>` +
    `<path d="${s.lxx}" fill="${ink}"/></svg>\n`
  );
}

function lockupSvg(s, colours) {
  const name = placed(textPath(semi, "OpenLXX", 36, 1), 0, 0);
  const capH = -name.box.y1;
  const w = name.box.x2 - name.box.x1;
  const nx = 124 + w / 2;
  const n = placed(textPath(semi, "OpenLXX", 36, 1), nx, 50 + capH / 2);
  const width = 124 + w + 4;
  const inner = sealSvg(s, colours, { id: "lc", vb: `-7 -7 ${r(width + 7)} 114` }).replace(
    "</svg>\n",
    `<path d="${n.d}" fill="${colours ? colours.ink : "var(--ink)"}"/></svg>\n`
  );
  return inner;
}

const normal = seal(false),
  heavy = seal(true);
const files = {
  "openlxx-seal.svg": sealSvg(normal, null),
  "openlxx-seal-light.svg": sealSvg(normal, LIGHT),
  "openlxx-seal-dark.svg": sealSvg(normal, DARK),
  "openlxx-lockup.svg": lockupSvg(normal, null),
  "openlxx-lockup-light.svg": lockupSvg(normal, LIGHT),
  "openlxx-lockup-dark.svg": lockupSvg(normal, DARK),
  "favicon.svg": sealSvg(heavy, null),
};
for (const [f, svg] of Object.entries(files)) writeFileSync(join(out, f), svg);

// Raster icons on the paper ground, so they read on any tab or home screen.
const png = (svg, px) =>
  sharp(Buffer.from(svg), { density: ((72 * px) / 114) * 4 })
    .resize(px, px)
    .png()
    .toBuffer();
const onPaper = (s) => sealSvg(s, LIGHT, { bg: LIGHT.bg });
const sizes = {
  "favicon-16.png": [16, heavy],
  "favicon-32.png": [32, heavy],
  "favicon-48.png": [48, heavy],
  "apple-touch-icon.png": [180, normal],
  "icon-192.png": [192, normal],
  "icon-512.png": [512, normal],
};
const bufs = {};
for (const [f, [px, s]] of Object.entries(sizes)) {
  bufs[f] = await png(onPaper(s), px);
  writeFileSync(join(out, f), bufs[f]);
}
writeFileSync(
  join(out, "favicon.ico"),
  await pngToIco([bufs["favicon-16.png"], bufs["favicon-32.png"], bufs["favicon-48.png"]])
);
writeFileSync(
  join(out, "site.webmanifest"),
  JSON.stringify(
    {
      name: "OpenLXX",
      short_name: "OpenLXX",
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
      theme_color: LIGHT.bg,
      background_color: LIGHT.bg,
      display: "browser",
    },
    null,
    2
  ) + "\n"
);
console.log("wrote", Object.keys(files).length + Object.keys(sizes).length + 2, "files to", out);
