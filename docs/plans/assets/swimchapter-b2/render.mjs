import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";

const file = path => new URL(path, import.meta.url);
const admin = createRequire(file("../../../../SwimChapterAdmin/package.json"));
const sharp = admin("sharp");
const loadFont = admin("next/dist/compiled/@next/font/dist/fontkit").default;
const font = loadFont(readFileSync(file("../../../../SwimChapterApp/node_modules/@expo-google-fonts/geist/600SemiBold/Geist_600SemiBold.ttf")));
const blue = "#2563eb";
const white = "#ffffff";
const ink = "#0a0a0a";
const read = name => readFileSync(file(`svg/${name}.svg`), "utf8");
const save = (name, svg) => writeFileSync(file(`svg/${name}.svg`), svg);
function source(name) {
  const svg = read(name);
  const root = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 384" fill="#2563eb">';
  const normalised = svg.replace(/#2563eb/i, blue);
  assert(normalised.startsWith(root), `${name}: keep the square viewBox and Lane Blue root fill`);
  const body = normalised.slice(root.length).trim();
  assert.match(body, /^<path id="wave" d="[MmLlHhVvCcSsQqTtAaZzEe0-9+ .,-]+"\s*\/>\s*<path id="page" d="[MmLlHhVvCcSsQqTtAaZzEe0-9+ .,-]+"\s*\/>\s*<\/svg>$/, `${name}: keep just the two unstyled paths`);
  return normalised;
}
const paths = svg => svg.slice(svg.indexOf("<path"), svg.indexOf("</svg>")).trim();
const master = source("mark");
const small = source("mark-small");
const recolour = (svg, colour) => svg.replace(blue, colour);
for (const [name, colour] of [["white", white], ["ink", ink]]) {
  save(`mark-${name}`, recolour(master, colour));
  save(`mark-small-${name}`, recolour(small, colour));
}

function tile(mark, width, background) {
  const inset = (384 - width) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 384" fill="${white}">
  ${background ? `<rect width="384" height="384" fill="${blue}"/>\n  ` : ""}<g transform="translate(${inset} ${inset}) scale(${width / 384})">
    ${paths(mark)}
  </g>
</svg>\n`;
}
save("icon-tile", tile(master, 300, true));
save("adaptive-foreground", tile(master, 192, false));
save("favicon", tile(small, 324, true));

const run = font.layout("SwimChapter");
const em = 158;
const scale = em / font.unitsPerEm;
let x = 416;
const letters = run.glyphs.map((glyph, i) => {
  const { xAdvance, xOffset, yOffset } = run.positions[i];
  const left = x + xOffset * scale;
  x += xAdvance * scale - em * 0.03;
  return `    <path transform="translate(${left.toFixed(3)} ${255 - yOffset * scale}) scale(${scale} -${scale})" d="${glyph.path.toSVG()}"/>`;
});
for (const [name, colour, text] of [["lockup", blue, ink], ["lockup-white", white, white], ["lockup-ink", ink, ink]]) {
  save(name, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 50 ${Math.ceil(x + 10)} 286" role="img" aria-label="SwimChapter">
  <g fill="${colour}">
    ${paths(master)}
  </g>
  <g fill="${text}">
${letters.join("\n")}
  </g>
</svg>\n`);
}

async function render(name, src, size, alpha = false) {
  const svg = read(src).replace("<svg ", `<svg width="${size}" height="${size}" `);
  let raster = sharp(Buffer.from(svg));
  if (!alpha) raster = raster.removeAlpha();
  const png = await raster.png().toBuffer();
  const metadata = await sharp(png).metadata();
  assert.deepEqual([metadata.width, metadata.height, metadata.hasAlpha], [size, size, alpha]);
  writeFileSync(file(`icons/${name}.png`), png);
  return png;
}
await render("icon", "icon-tile", 1024);
await render("adaptive-icon", "adaptive-foreground", 1024, true);
await render("splash", "mark-white", 512, true);
for (const size of [180, 192, 512]) await render(size === 180 ? "apple-touch-icon" : `icon-${size}`, "icon-tile", size);
for (const n of [1, 2, 3]) {
  const suffix = n === 1 ? "" : `@${n}x`;
  await render(`logo-mark${suffix}`, "mark-white", n * 64, true);
  await render(`logo-mark-small${suffix}`, "mark-small-white", n * 28, true);
}

const sizes = [16, 24, 32, 48];
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
const parts = [header];
let offset = header.length;
for (const [index, size] of sizes.entries()) {
  const png = await render(`favicon-${size}`, size <= 32 ? "favicon" : "icon-tile", size);
  const entry = 6 + index * 16;
  header[entry] = header[entry + 1] = size;
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(24, entry + 6);
  header.writeUInt32LE(png.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  parts.push(png);
  offset += png.length;
}
writeFileSync(file("icons/favicon.ico"), Buffer.concat(parts));
