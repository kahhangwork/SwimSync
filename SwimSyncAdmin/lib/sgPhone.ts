
export type ContactCheck = {
  level: "ok" | "note" | "warn";
  message?: string;
};

const OK: ContactCheck = { level: "ok" };

export function normalizeSgPhone(input: string | null | undefined): string {
  let digits = (input ?? "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith("65")) digits = digits.slice(2);
  return digits;
}

export function checkSgPhone(input: string | null | undefined): ContactCheck {
  if (!(input ?? "").trim()) return OK;

  const digits = normalizeSgPhone(input);

  if (digits.length < 8) {
    return {
      level: "warn",
      message:
        "Too short to be a phone number — this cannot be used to match the family to their account.",
    };
  }

  if (digits.length > 8) {
    return {
      level: "warn",
      message: `Singapore numbers are 8 digits — this has ${digits.length}. Check it before saving.`,
    };
  }

  if (/^[89]/.test(digits)) return OK;

  if (/^[36]/.test(digits)) {
    return {
      level: "note",
      message:
        "That looks like a landline or office number. A mobile is usually the better way to reach a family.",
    };
  }

  return {
    level: "warn",
    message:
      "That does not look like a Singapore number — they start with 6, 8 or 9.",
  };
}

export function checkEmail(input: string | null | undefined): ContactCheck {
  const value = (input ?? "").trim();
  if (!value) return OK;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return OK;
  return {
    level: "warn",
    message: "That does not look like an email address.",
  };
}

export function blankToNull(input: string | null | undefined, original?: string | null): string | null {
  if (original !== undefined && original === input) return original;
  const value = (input ?? "").trim();
  return value === "" ? null : value;
}
