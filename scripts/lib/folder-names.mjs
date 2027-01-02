const THEN = /^SwimSync(?=(App|Admin|Docs)(\/|$))/;
const NOW = /^SwimChapter(?=(App|Admin|Docs)(\/|$))/;

export const nowNamed = (path) => path.replace(THEN, "SwimChapter");
export const thenNamed = (path) => path.replace(NOW, "SwimSync");

export function foldMoves(rows) {
  const gone = new Set(rows.filter(([status]) => status === "D").map(([, path]) => path));
  const came = new Set(rows.filter(([status]) => status === "A").map(([, path]) => path));
  return rows.flatMap(([status, path]) => {
    if (status === "A" && thenNamed(path) !== path && gone.has(thenNamed(path))) return [["M", path, thenNamed(path)]];
    if (status === "D" && nowNamed(path) !== path && came.has(nowNamed(path))) return [];
    return [[status, path]];
  });
}
