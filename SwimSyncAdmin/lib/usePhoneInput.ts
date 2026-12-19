import { useState } from "react";
import { countries, countryList, parseContact, phoneDraft } from "./contactPhone";

function initial(value: string) {
  const phone = parseContact(value);
  const country =
    phone && !phone.country
      ? { name: "International", flag: "🌐", prefix: "+" + phone.countryCallingCode, code: undefined }
      : (countries.find((c) => c.code === phone?.country) ?? countries[0]);
  return {
    country,
    text: phone ? phone.formatInternational().slice(country.prefix.length).trim() : value,
    value,
  };
}

export function usePhoneInput(value: string, onChange: (value: string) => void) {
  const [draft, set] = useState(() => initial(value));
  const [open, show] = useState(false);
  const [query, search] = useState("");
  const current = draft.value === value ? draft : initial(value);
  if (current !== draft) set(current);
  function update(text: string, country = current.country) {
    const next = country.code
      ? phoneDraft(text, country.code)
      : phoneDraft(text.trim() && !/^(\+|00)/.test(text.trim()) ? country.prefix + text : text, "SG");
    const parsed = parseContact(next);
    set(parsed && /^(\+|00)/.test(text.trim()) ? initial(next) : { country, text, value: next });
    onChange(next);
  }
  function format() {
    if (parseContact(value)) set(initial(value));
  }
  function toggle(visible: boolean) {
    show(visible);
    search("");
  }
  function choose(country: typeof current.country) {
    update(current.text, country);
    toggle(false);
  }
  return { ...current, open, toggle, query, search, options: countryList(query), choose, update, format };
}
