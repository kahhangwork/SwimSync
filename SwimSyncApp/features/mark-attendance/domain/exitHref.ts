
export function exitHrefOf(from: string | undefined, id: string): string {
  return from === "roster" ? `/(coach)/classes/${id}/roster` : "/(coach)/schedule";
}
