
export function postResendEmail(init: RequestInit): Promise<Response> {
  return fetch("https://api.resend.com/emails", init);
}
