import names from "./phoneRegions.json";
import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js/max";

export function parseContact(input?: string | null) {
  const digits = input?.replace(/[\s().-]/g, "") ?? "";
  const value = /^(?:65)?[3689]\d{7}$/.test(digits) ? "+65" + digits.slice(-8) : digits.replace(/^00/, "+");
  if (!/^\+[1-9]\d{6,14}$/.test(value)) return null;
  const parsed = parsePhoneNumberFromString(value, { extract: false });
  return parsed?.isValid() && parsed.number === value ? parsed : null;
}

export function contactNumber(input?: string | null) {
  const phone = parseContact(input);
  if (!phone || (phone.countryCallingCode === "65" && !/^[3689]\d{7}$/.test(phone.nationalNumber))) return null;
  return phone.number;
}
export const displayPhone = (input?: string | null) =>
  parseContact(input)?.formatInternational() ?? input ?? "";
export const phoneError = "Enter a valid phone number for the selected country.";

export const countries = getCountries()
  .map((code) => ({
    code,
    name: names[code],
    prefix: "+" + getCountryCallingCode(code),
    flag: String.fromCodePoint(...Array.from(code, (c) => c.charCodeAt(0) + 127397)),
  }))
  .sort((a, b) => (a.code === "SG" ? -1 : b.code === "SG" ? 1 : a.name.localeCompare(b.name)));

export function countryList(query: string) {
  const q = query.trim().toLowerCase();
  return countries.filter(
    (c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q || c.prefix.includes(q),
  );
}

export function phoneDraft(text: string, country: CountryCode) {
  const raw = text.trim();
  if (!raw) return "";
  if (!/^(?:\+)?[\d\s().-]+$/.test(raw)) return raw;
  const value = raw.replace(/^00/, "+");
  const phone = parsePhoneNumberFromString(value, { defaultCountry: country, extract: false });
  if (phone && (value.startsWith("+") || phone.country === country) && contactNumber(phone.number)) {
    return phone.number;
  }
  return "!" + raw;
}
