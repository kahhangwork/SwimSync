
const FUNCTIONS_URL = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/public-package`;

export const fetchPublicPackage = (token: string | undefined) =>
  fetch(
    `${FUNCTIONS_URL}?token=${encodeURIComponent(token ?? "")}`,
  );

export const postPublicPackageClaim = (token: string | undefined) =>
  fetch(FUNCTIONS_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token, action: "claim" }),
  });
