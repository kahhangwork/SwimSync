import { describe, it, expect } from "vitest";
import { ilikeContains, orIlike } from "./tableSearch";

describe("ilikeContains — the injection-safe `.ilike(col, pattern)` argument", () => {
  it("wraps a plain term for a case-insensitive substring match", () => {
    expect(ilikeContains("anya")).toBe("%anya%");
  });

  it("trims surrounding whitespace so a stray space is not part of the match", () => {
    expect(ilikeContains("  tan  ")).toBe("%tan%");
  });

  it("escapes the LIKE wildcards so a literal % or _ matches itself, not everything", () => {
    expect(ilikeContains("50%")).toBe("%50\\%%");
    expect(ilikeContains("a_b")).toBe("%a\\_b%");
  });

  it("escapes a backslash so it cannot start an escape sequence of its own", () => {
    expect(ilikeContains("a\\b")).toBe("%a\\\\b%");
  });
});

describe("orIlike — the `.or()` string for a field spanning several columns", () => {
  it("matches the term against every column, case-insensitively", () => {
    expect(orIlike(["full_name", "email"], "tan")).toBe(
      'full_name.ilike."*tan*",email.ilike."*tan*"',
    );
  });

  it("neutralises a comma so it cannot start a second or-condition", () => {
    const out = orIlike(["full_name"], "tan, marcus");
    expect(out).toBe('full_name.ilike."*tan, marcus*"');
    expect(out.split('"').length).toBe(3);
  });

  it("neutralises brackets so they cannot open a grouping", () => {
    expect(orIlike(["full_name"], "a(b)c")).toBe('full_name.ilike."*a(b)c*"');
  });

  it("escapes a double-quote in the term so it cannot close the value early", () => {
    expect(orIlike(["full_name"], 'a"b')).toBe('full_name.ilike."*a\\"b*"');
  });

  it("escapes a backslash for the pattern and again for the quotes, so it matches itself", () => {
    expect(orIlike(["full_name"], "a\\b")).toBe('full_name.ilike."*a\\\\\\\\b*"');
  });

  it("a term with a star is matched as plain text, because ilike turns every star into %", () => {
    expect(orIlike(["full_name", "email"], " a*b ")).toBe('full_name.imatch."a\\\\*b",email.imatch."a\\\\*b"');
    expect(orIlike(["full_name"], '*.+(x)"')).toBe('full_name.imatch."\\\\*\\\\.\\\\+\\\\(x\\\\)\\""');
  });

  it("escapes the wildcard so a literal % matches itself", () => {
    expect(orIlike(["full_name"], "50%")).toBe('full_name.ilike."*50\\\\%*"');
  });
});
