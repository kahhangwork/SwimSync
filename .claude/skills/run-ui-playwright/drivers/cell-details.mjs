export async function cellDetails(row) {
  const seen = [];
  for (const button of await row.locator('td button[aria-label^="Details: "], td button[aria-label^="+"]').all()) {
    await button.click();
    const panel = row.locator("[data-cell-details]");
    await panel.waitFor({ timeout: 8000 });
    seen.push(await panel.innerText());
    await row.page().keyboard.press("Escape");
    await panel.waitFor({ state: "detached", timeout: 8000 });
  }
  return seen.join("\n");
}
