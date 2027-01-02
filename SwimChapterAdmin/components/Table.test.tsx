import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { Table, Thead, Th, Tbody, Tr, Td, useTableSort } from "./Table";


function adminPages(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...adminPages(full));
    else if (entry.endsWith(".tsx") && !entry.endsWith(".test.tsx")) out.push(full);
  }
  return out;
}

describe("Thead owns its <tr> — call-site scan", () => {
  it("no admin page or its ui/ wraps its <Th>s in a <Tr>", () => {
    const pages = adminPages(join(process.cwd(), "app", "(admin)"));

    expect(pages.length).toBeGreaterThan(10);

    const offenders: string[] = [];
    for (const file of pages) {
      const src = readFileSync(file, "utf8");
      const blocks = src.match(/<Thead>[\s\S]*?<\/Thead>/g) ?? [];
      blocks.forEach((block, i) => {
        if (block.includes("<Tr")) {
          const rel = file.slice(file.indexOf("app/"));
          offenders.push(
            `${rel}: <Thead> block ${i + 1} contains a <Tr>. Thead emits its ` +
              `own <tr>, so this renders <tr> inside <tr> and the header ` +
              `collapses into one column. Delete the <Tr> wrapper and pass ` +
              `<Th> directly. A table that genuinely needs a SECOND header ` +
              `row needs its own component — do not loosen this test. ` +
              `(§7.54)`
          );
        }
      });
    }

    expect(offenders).toEqual([]);
  });
});

describe("a sortable column", () => {
  type Row = { name: string; count: number };

  const rows: Row[] = [
    { name: "Ruhaan", count: 1 },
    { name: "aadi", count: 3 },
    { name: "Neel", count: 2 },
  ];

  function Harness({ initialKey }: { initialKey?: string | null }) {
    const sort = useTableSort<Row>({ key: initialKey ?? null });
    const visible = sort.apply(rows);
    return (
      <Table>
        <Thead>
          <Th sort={sort} sortKey="name">
            Student
          </Th>
          <Th sort={sort} sortKey="count" firstDir="desc">
            Lessons
          </Th>
          <Th>Actions</Th>
        </Thead>
        <Tbody>
          {visible.map((r) => (
            <Tr key={r.name}>
              <Td>{r.name}</Td>
              <Td>{r.count}</Td>
              <Td>—</Td>
            </Tr>
          ))}
        </Tbody>
      </Table>
    );
  }

  const names = () =>
    Array.from(document.querySelectorAll("tbody tr td:first-child")).map(
      (td) => td.textContent
    );

  it("leaves the page's own order alone until a column is clicked", () => {
    render(<Harness />);
    expect(names()).toEqual(["Ruhaan", "aadi", "Neel"]);
  });

  it("sorts on click, and reverses on a second click", () => {
    render(<Harness />);
    const header = screen.getByRole("button", { name: /Student/ });

    fireEvent.click(header);
    expect(names()).toEqual(["aadi", "Neel", "Ruhaan"]);

    fireEvent.click(header);
    expect(names()).toEqual(["Ruhaan", "Neel", "aadi"]);
  });

  it("honours firstDir, so a count column opens on its largest value", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: /Lessons/ }));
    expect(names()).toEqual(["aadi", "Neel", "Ruhaan"]);
  });

  it("reports direction to screen readers via aria-sort", () => {
    render(<Harness />);
    const th = () => screen.getByRole("columnheader", { name: /Student/ });

    expect(th().getAttribute("aria-sort")).toBe("none");

    fireEvent.click(screen.getByRole("button", { name: /Student/ }));
    expect(th().getAttribute("aria-sort")).toBe("ascending");

    fireEvent.click(screen.getByRole("button", { name: /Student/ }));
    expect(th().getAttribute("aria-sort")).toBe("descending");
  });

  it("draws a faint arrow on a sortable column before it is ever clicked", () => {
    render(<Harness />);
    const student = screen.getByRole("columnheader", { name: /Student/ });
    const lessons = screen.getByRole("columnheader", { name: /Lessons/ });
    expect(student.getAttribute("aria-sort")).toBe("none");
    expect(student.querySelector("button svg")).not.toBeNull();
    expect(lessons.querySelector("button svg")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Student/ }));
    expect(lessons.getAttribute("aria-sort")).toBe("none");
    expect(lessons.querySelector("button svg")).not.toBeNull();
  });

  it("gives a non-sortable column no button and no aria-sort", () => {
    render(<Harness />);
    const actions = screen.getByRole("columnheader", { name: "Actions" });
    expect(actions.getAttribute("aria-sort")).toBeNull();
    expect(actions.querySelector("button")).toBeNull();
  });

  it("never squeezes a column below its own text", () => {
    render(<Harness />);
    for (const cell of Array.from(document.querySelectorAll("thead th, tbody td"))) {
      expect(cell.className).toContain("whitespace-nowrap");
    }
  });

  it("shares the leftover width between the columns, not all to the last one", () => {
    render(<Harness />);
    const table = document.querySelector("table") as HTMLElement;
    expect(table.className.split(" ")).toContain("w-full");
    expect(table.className).not.toContain("last-child");
    for (const cell of Array.from(document.querySelectorAll("th, td"))) expect(cell.className).not.toMatch(/(^| )w-/);
  });

  it("caps a `wrap` column instead of letting it push the table sideways", () => {
    const { container } = render(
      <table>
        <Thead>
          <Th wrap>Reason</Th>
        </Thead>
      </table>
    );
    const prose = container.querySelector("th") as HTMLElement;
    expect(prose.className).toContain("whitespace-normal");
    expect(prose.className).toContain("max-w-xs");
    expect(prose.className).not.toContain("whitespace-nowrap");
  });

  it("gives a `wrap` column a floor, so its neighbours cannot squeeze it to one word a line", () => {
    const { container } = render(
      <table>
        <Thead>
          <Th wrap>Reason</Th>
        </Thead>
        <tbody>
          <tr>
            <Td wrap>Cancelled because of heavy rain</Td>
            <Td>CN-2026-0001</Td>
          </tr>
        </tbody>
      </table>
    );
    const [prose, plain] = Array.from(container.querySelectorAll("td"));
    expect(container.querySelector("th")!.className).toContain("min-w-48");
    expect(prose.className).toContain("min-w-48");
    expect(plain.className).not.toContain("min-w-");
  });
});

describe("Thead renders one row", () => {
  it("emits exactly one <tr>, so callers must not add their own", () => {
    const { container } = render(
      <table>
        <Thead>
          <Th>Order</Th>
          <Th>Level</Th>
        </Thead>
      </table>
    );
    expect(container.querySelectorAll("thead tr")).toHaveLength(1);
    expect(container.querySelectorAll("thead tr tr")).toHaveLength(0);
    expect(container.querySelectorAll("thead th")).toHaveLength(2);
  });

  it("a body row's cells are direct children of its <tr>", () => {
    const { container } = render(
      <Table>
        <Tbody>
          <Tr>
            <Td>a</Td>
            <Td>b</Td>
          </Tr>
        </Tbody>
      </Table>
    );
    expect(container.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(container.querySelectorAll("tbody tr > td")).toHaveLength(2);
  });
});
