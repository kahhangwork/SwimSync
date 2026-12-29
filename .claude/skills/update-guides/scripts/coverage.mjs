export function coverage(checkpoint, history) {
  if (!history.length) throw new Error("No verified release history");
  const releases = history.map(({ version, sha }) => ({ version, sha }));
  const index = checkpoint === null
    ? releases.length
    : releases.findIndex(({ version, sha }) => version === checkpoint.version && sha === checkpoint.sha);
  if (index < 0) throw new Error("Guide checkpoint does not match verified history");
  return {
    auditRequired: checkpoint === null,
    reviewed: releases[index] ?? null,
    target: releases[0],
    pending: releases.slice(0, index).reverse(),
  };
}
