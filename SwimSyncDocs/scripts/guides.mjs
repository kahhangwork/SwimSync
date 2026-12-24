import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

export const filesIn = (dir, keep) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && !f.parentPath.includes("node_modules") && !f.parentPath.includes(".next"))
    .map((f) => join(f.parentPath, f.name))
    .filter(keep);

const ENTITIES = { apos: "'", rsquo: "'", lsquo: "'", quot: '"', ldquo: '"', rdquo: '"', amp: "&", nbsp: " ", rarr: "→" };

const decoded = (text) => text.replace(/&([a-z]+);/g, (all, name) => ENTITIES[name] ?? all).replace(/\{" "\}/g, " ");

export const plain = (text) =>
  decoded(text)
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ");

const SHOWN = [/"([^"\n]*)"/g, /`([^`]*)`/g, /[>}]([^<>{}=;]*)(?=[<{])/g];

export const shownWords = (source) => {
  const code = decoded(source.replace(/^import [\s\S]*?;$/gm, ""));
  return SHOWN.flatMap((shape) => [...code.matchAll(shape)].map((m) => plain(m[1]))).join("\n");
};

export const screenText = (dirs) =>
  dirs
    .flatMap((dir) => filesIn(dir, (f) => /\.tsx?$/.test(f) && !/\.test\.|database\.types|\/testing\//.test(f)))
    .map((f) => shownWords(readFileSync(f, "utf8")))
    .join("\n");

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const onScreen = (label, source) =>
  new RegExp(`(?<![A-Za-z0-9])${escaped(plain(label))}(?![A-Za-z0-9])`).test(source);

const body = (markdown) => markdown.replace(/^---\n[\s\S]*?\n---\n/, "");

export const boldLabels = (markdown) =>
  [...body(markdown).matchAll(/\*\*(.+?)\*\*/gs)].flatMap((m) => m[1].split("→").map((part) => plain(part).trim()));

export const internalLinks = (markdown) =>
  [...body(markdown).matchAll(/\]\((\/[^)\s]*)\)|(?:href|link)[=:]\s*"?(\/[^"\s}]*)/g)].map((m) => m[1] ?? m[2]);

const otherLinks = (markdown) => [...body(markdown).matchAll(/\]\((?!\/|https:)([^)]*)\)/g)].map((m) => m[1]);

const slug = (heading) => heading.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s/g, "-");

export const anchors = (markdown) => new Set([...markdown.matchAll(/^#{2,4} (.+)$/gm)].map((m) => slug(m[1])));

export const pathOf = (file, root) => {
  const path = relative(root, file).replace(/\.mdx?$/, "").replace(/(^|\/)index$/, "");
  return path ? `/${path}/` : "/";
};

export function problems(guides, sourceFor) {
  const pages = new Map(guides.map((g) => [g.path, anchors(g.text)]));
  return guides.flatMap(({ path, text }) => [
    ...(/^description: \S/m.test(text) || path === "/" ? [] : [`${path} has no description`]),
    ...boldLabels(text).filter((label) => !onScreen(label, sourceFor(path))).map((label) => `${path} names "${label}", which no screen shows`),
    ...otherLinks(text).map((link) => `${path} links to ${link}, which must start with / or https:`),
    ...internalLinks(text).flatMap((link) => {
      const [page, anchor] = link.split("#");
      if (!pages.has(page)) return [`${path} links to ${link}, which is not a guide`];
      return anchor && !pages.get(page).has(anchor) ? [`${path} links to ${link}, but that heading is gone`] : [];
    }),
  ]);
}
