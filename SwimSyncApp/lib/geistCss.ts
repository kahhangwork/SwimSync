export const GEIST_STACK = "Geist, system-ui, sans-serif";

export function geistCss(uris: ReadonlyArray<readonly [number, string]>): string {
  const faces = uris
    .map(
      ([weight, uri]) =>
        `@font-face{font-family:Geist;font-style:normal;font-weight:${weight};font-display:swap;src:url("${uri}") format("truetype")}`
    )
    .join("");
  return `${faces}html [dir]{font-family:${GEIST_STACK}}`;
}
