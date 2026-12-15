export function joinTenantHref(segments: readonly string[]) {
  return segments.includes("profile")
    ? ("/(parent)/profile/join-tenant" as const)
    : ("/(parent)/home/join-tenant" as const);
}
