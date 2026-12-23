export async function meterIn(row) {
  const bar = row.locator("[data-meter]").first();
  await bar.waitFor({ timeout: 10000 }).catch(() => {});
  if ((await bar.count()) === 0) return { shown: false, filled: 0 };
  return bar.evaluate((el) => {
    const track = el.getBoundingClientRect().width;
    const fill = el.firstElementChild?.getBoundingClientRect().width ?? 0;
    return { shown: track > 30 && window.innerWidth === 1280, filled: track ? Math.round((fill / track) * 100) : 0 };
  });
}
