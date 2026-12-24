"use client";

import { contactNumber } from "@/lib/contactPhone";
import { ChevronDown, Check } from "lucide-react";
import { usePhoneInput } from "@/lib/usePhoneInput";
import { useAnchoredPanel } from "./ui/useAnchoredPanel";

export function PhoneInput({
  value,
  onChange,
  label = "Phone",
  placeholder = "9123 4567",
  note = "This cannot match a family account.",
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
  placeholder?: string;
  note?: string;
  id?: string;
}) {
  const p = usePhoneInput(value, onChange);
  const menu = useAnchoredPanel("left");
  return (
    <>
      <div className="mt-1 flex min-w-0 gap-1.5 text-body font-normal">
        <button
          type="button"
          ref={menu.trigger}
          aria-expanded={menu.open}
          aria-label={"Calling code, " + p.country.name + " " + p.country.prefix}
          onClick={() => {
            p.search("");
            menu.toggle();
          }}
          className="flex shrink-0 items-center gap-1 rounded-control border border-border-strong px-2 hover:bg-ground"
        >
          {p.country.flag} {p.country.prefix}
          <ChevronDown size={13} />
        </button>
        <input
          id={id}
          type="tel"
          autoComplete="tel-national"
          aria-label={label}
          placeholder={p.country.code === "SG" ? placeholder : "Phone number"}
          className="min-w-0 w-full rounded-control border border-border-strong px-2 py-2"
          value={p.text.replace(/^!/, "")} onBlur={p.format}
          onChange={(e) => p.update(e.target.value)}
        />
        {menu.open && (
          <div
            ref={menu.panel}
            style={menu.pos!}
            className="fixed z-[80] max-h-[80vh] w-72 max-w-[94vw] overflow-auto rounded-card border border-border bg-surface p-3 shadow-float"
          >
            <input
              autoFocus
              aria-label="Search country or code"
              placeholder="Search country or code"
              value={p.query}
              onChange={(e) => p.search(e.target.value)}
              className="w-full rounded-control border border-border-strong px-3 py-2"
            />
            <div className="mt-2 max-h-60 overflow-auto">
              {p.options.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  className="flex w-full items-center gap-2 rounded-control px-2 py-2 text-left hover:bg-selected aria-pressed:bg-status-info-bg"
                  aria-pressed={p.country === c}
                  onClick={() => {
                    p.choose(c);
                    menu.close();
                    menu.trigger.current?.focus();
                  }}
                >
                  {c.flag} {c.name}
                  <span className="ml-auto">{c.prefix}</span>
                  {p.country === c && <Check size={14} />}
                </button>
              ))}
              {!p.options.length && <p>No matching countries</p>}
            </div>
          </div>
        )}
      </div>
      {value.trim() && !contactNumber(value) && (
        <p className="mt-1 text-label text-status-warning-text">
          {p.text.replace(/\D/g, "").length < 7
            ? "Too short to be a phone number."
            : "Check the country and phone number."}{" "}
          {note}
        </p>
      )}
    </>
  );
}
