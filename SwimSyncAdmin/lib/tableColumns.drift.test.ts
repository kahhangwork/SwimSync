import ts from "typescript";
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const ROOT = join(__dirname, "..");

type Column = { key: string; label: string };
type Slot = { node: ts.JsxElement | ts.JsxSelfClosingElement; column?: Column; when: string };
type Reader = (component: ts.Node) => string[];
type Pin = { table: string; component: string; search?: string; read?: Reader; columns: string[] };

function tsx(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return tsx(p);
    return p.endsWith(".tsx") && !p.endsWith(".test.tsx") ? [p] : [];
  });
}

const parse = (src: string, path = "fish/page.tsx") =>
  ts.createSourceFile(path, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function all<T extends ts.Node>(root: ts.Node, is: (node: ts.Node) => node is T): T[] {
  const found: T[] = [];
  const visit = (node: ts.Node) => {
    if (is(node)) found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return found;
}

const isTag = (node: ts.Node): node is ts.JsxElement | ts.JsxSelfClosingElement =>
  ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node);
const opening = (node: ts.JsxElement | ts.JsxSelfClosingElement) => (ts.isJsxElement(node) ? node.openingElement : node);
const tagName = (node: ts.JsxElement | ts.JsxSelfClosingElement) => opening(node).tagName.getText();
const tags = (root: ts.Node, ...names: string[]) => all(root, isTag).filter((node) => names.includes(tagName(node)));

function attribute(node: ts.JsxElement | ts.JsxSelfClosingElement, name: string): string | undefined {
  const value = opening(node).attributes.properties.filter(ts.isJsxAttribute).find((a) => a.name.getText() === name)?.initializer;
  if (!value) return undefined;
  return ts.isStringLiteral(value) ? value.text : value.getText().replace(/^\{`?|`?\}$/g, "");
}

function unreadable(node: ts.Node): never {
  throw new Error(`cannot read the columns in: ${node.getText()}`);
}

function columnsOf(node: ts.Node): Column[] {
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) return columnsOf(node.expression);
  if (ts.isIdentifier(node)) {
    const found = all(node.getSourceFile(), ts.isVariableDeclaration).filter((d) => d.name.getText() === node.text);
    return found.length === 1 && found[0].initializer ? columnsOf(found[0].initializer) : unreadable(node);
  }
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.map((element) => {
      if (!ts.isObjectLiteralExpression(element)) return unreadable(element);
      const text = (name: string) => {
        const prop = element.properties.find((p) => p.name?.getText() === name);
        return prop && ts.isPropertyAssignment(prop) && ts.isStringLiteral(prop.initializer) ? prop.initializer.text : unreadable(element);
      };
      return { key: text("key"), label: text("label") };
    });
  }
  if (ts.isCallExpression(node)) {
    const callback = node.arguments[0];
    if (callback && ts.isArrowFunction(callback)) {
      if (node.expression.getText() === "useMemo") {
        const returned = ts.isBlock(callback.body) ? callback.body.statements.find(ts.isReturnStatement)?.expression : callback.body;
        return returned ? columnsOf(returned) : unreadable(node);
      }
      const dropped = /^\w+\.key !== "(\w+)"$/.exec(callback.body.getText())?.[1];
      if (dropped && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "filter")
        return columnsOf(node.expression.expression).filter((c) => c.key !== dropped);
    }
  }
  return unreadable(node);
}

function textOf(node: ts.Node, column?: Column): string {
  if (ts.isJsxText(node)) return node.text.replace(/&nbsp;/g, " ");
  if (ts.isJsxElement(node)) return node.children.map((child) => textOf(child, column)).join("");
  if (ts.isJsxSelfClosingElement(node)) return "";
  if (ts.isJsxExpression(node) && node.expression) {
    if (ts.isStringLiteral(node.expression)) return node.expression.text;
    if (column && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "label") return column.label;
  }
  return unreadable(node);
}

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

function slots(root: ts.Node, ...names: string[]): Slot[] {
  const found: Slot[] = [];
  const visit = (node: ts.Node, when: string, column?: Column) => {
    if (isTag(node) && names.includes(tagName(node))) {
      found.push({ node, column, when });
    } else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "map") {
      for (const c of columnsOf(node.expression.expression)) visit(node.arguments[0], when, c);
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      visit(node.right, `${when} && ${tidy(node.left.getText())}`, column);
    } else if (ts.isConditionalExpression(node)) {
      visit(node.whenTrue, `${when} && ${tidy(node.condition.getText())}`, column);
      visit(node.whenFalse, `${when} && !(${tidy(node.condition.getText())})`, column);
    } else {
      ts.forEachChild(node, (child) => visit(child, when, column));
    }
  };
  ts.forEachChild(root, (child) => visit(child, ""));
  return found;
}

function headSlots(component: ts.Node): Slot[] {
  const heads = tags(component, "Thead", "thead");
  if (heads.length > 1) throw new Error(`${heads.length} tables in one component`);
  return heads.flatMap((head) => slots(head, "Th", "th"));
}

const headers: Reader = (component) => headSlots(component).map(({ node, column }) => tidy(textOf(node, column)));

const labelled = (tag: string): Reader => (component) =>
  tags(component, tag).map((node) => attribute(node, "label") ?? unreadable(node));

const rowFields: Reader = (component) =>
  tags(component, "li").flatMap((row) =>
    tags(row, "span", "label", "select", "input", "button").map((node) =>
      attribute(node, "aria-label") ??
      (tagName(node) === "select" || !ts.isJsxElement(node) ? `<${tagName(node)}>` : tidy(node.children.map((child) => child.getFullText()).join(""))),
    ),
  );

const declarations = (file: ts.SourceFile) =>
  file.statements.flatMap((s): (ts.FunctionDeclaration | ts.VariableDeclaration)[] => (ts.isFunctionDeclaration(s) ? [s] : ts.isVariableStatement(s) ? [...s.declarationList.declarations] : []));

function declared(name: string, file: ts.SourceFile, files: ts.SourceFile[]): ts.Node | undefined {
  const own = declarations(file).find((d) => d.name?.getText() === name);
  if (own) return own;
  for (const { importClause, moduleSpecifier } of file.statements.filter(ts.isImportDeclaration)) {
    const bindings = importClause?.namedBindings;
    const hit = bindings && ts.isNamedImports(bindings) ? bindings.elements.find((e) => e.name.text === name) : undefined;
    if (!hit || !ts.isStringLiteral(moduleSpecifier)) continue;
    const from = moduleSpecifier.text;
    const path = from.startsWith("@/") ? from.slice(2) : join(dirname(file.fileName), from);
    const target = files.find((f) => f.fileName === `${path}.tsx`);
    return target && declared((hit.propertyName ?? hit.name).text, target, files);
  }
}

const declaredTag = (tag: ts.JsxElement | ts.JsxSelfClosingElement, files: ts.SourceFile[]) =>
  /^[A-Z]\w*$/.test(tagName(tag)) ? declared(tagName(tag), tag.getSourceFile(), files) : undefined;

function shownByPages(files: ts.SourceFile[]): Set<ts.Node> {
  const shown = new Set<ts.Node>();
  const visit = (node: ts.Node) => {
    if (shown.has(node)) return;
    shown.add(node);
    for (const tag of all(node, isTag)) {
      const component = declaredTag(tag, files);
      if (component) visit(component);
    }
  };
  files
    .flatMap(declarations)
    .filter((d) => ts.getCombinedModifierFlags(d) & ts.ModifierFlags.Default)
    .forEach(visit);
  return shown;
}

function rowsIn(node: ts.Node, files: ts.SourceFile[]): ts.Node[] {
  if (isTag(node) && ["Tr", "tr"].includes(tagName(node))) return [node];
  const child = isTag(node) ? declaredTag(node, files) : undefined;
  const rows = child ? rowsIn(child, files) : [];
  ts.forEachChild(node, (n) => void rows.push(...rowsIn(n, files)));
  return rows;
}

function rowProblems({ table, columns }: Pin, component: ts.Node, files: ts.SourceFile[]): string[] {
  const heads = headSlots(component);
  const rows = tags(component, "Tbody", "tbody")
    .flatMap((body) => rowsIn(body, files))
    .map((row) => slots(row, "Td", "td"))
    .filter((cells) => !cells.some(({ node }) => attribute(node, "colSpan") !== undefined));
  if (!rows.length) return [`${table}: no data row found`];
  return rows.flatMap((cells) => {
    const at = heads.findIndex(({ when }, i) => cells[i]?.when !== when);
    if (at < 0 && cells.length === heads.length) return [];
    return [`${table}: a row has ${cells.length} cells for ${heads.length} columns, out of step by ${at < 0 ? "an extra cell" : show(columns[at])}`];
  });
}

function find({ component, search }: Pin, files: ts.SourceFile[]) {
  return files
    .flatMap(declarations)
    .filter((d) => d.name?.getText() === component && (!search || (tags(d, "input").some((i) => attribute(i, "aria-label") === search) || tags(d, "SearchBox").some((i) => attribute(i, "label") === search))));
}

const show = (column: string) => (column === "" ? "(blank)" : `"${column}"`);

function problems(pin: Pin, files: ts.SourceFile[], shown = shownByPages(files)): string[] {
  const { table, component, read = headers, columns } = pin;
  const found = find(pin, files);
  if (found.length !== 1) return [`${table}: expected one ${component}, found ${found.length}`];
  if (!shown.has(found[0])) return [`${table}: no page shows ${component}`];
  const actual = read(found[0]);
  if (!actual.length) return [`${table}: no columns found`];
  const out = [
    ...columns.filter((c) => !actual.includes(c)).map((c) => `${table}: column ${show(c)} is missing`),
    ...actual.filter((c) => !columns.includes(c)).map((c) => `${table}: column ${show(c)} is not in the pinned list`),
  ];
  if (!out.length && actual.join("|") !== columns.join("|"))
    out.push(`${table}: column order is ${actual.map(show).join(", ")}; pinned as ${columns.map(show).join(", ")}`);
  return out.length || pin.read ? out : rowProblems(pin, found[0], files);
}

const PINS: Pin[] = [
  { table: "Students", component: "StudentTable", columns: ["Student", "Age", "Gender", "DOB", "Level", "Parent", "Postal code", "Payment tag", "Package", "Left", "Expires", "Status", "Class", "Coach", "Actions"] },
  { table: "Families", component: "ParentsTable", columns: ["Parent", "Email", "Phone", "Status", "Payment", "Children here", "Actions"] },
  { table: "Trials", component: "UpcomingTable", search: "Search trials", columns: ["Child", "Class", "Date", "Status", "Actions"] },
  { table: "No class yet", component: "UnassignedTable", columns: ["Student", "Parent", "Payment", "Action"] },
  { table: "Classes", component: "ClassTable", columns: ["Class Name", "Coach", "Day", "Time", "Location", "Rate", "Students", "Actions"] },
  { table: "Class types", component: "ClassTypesTable", columns: ["Class type", "Most students", "Trial price now", "New trial price", "Package to offer", "Classes", ""] },
  { table: "Assessment", component: "ClassChecklist", columns: ["Class", "Day", "Coach", "Location", "This round"] },
  { table: "Make-ups", component: "UpcomingTable", search: "Search make-ups", columns: ["Child", "Joining", "Date", "Status", "Actions"] },
  { table: "Substitutes", component: "SubstitutesTable", columns: ["Lesson", "Teaching", "Actions"] },
  { table: "Substitutes, covered lessons", component: "CoveredTable", columns: ["Lesson", "Date", "Class coach", "Teaching", "Actions"] },
  { table: "Holidays", component: "HolidaysTable", columns: ["Date", "Holiday", "Attendance", "Actions"] },
  { table: "Lessons to mark", component: "LessonsTable", columns: ["Lesson", "When", "Coach", "Location", "Students", "Marked", "Status", ""] },
  { table: "Overview", component: "OverviewTable", columns: ["Family", "Owes", "Package lessons left", "Credit waiting", "Children"] },
  { table: "Invoices", component: "InvoiceTable", columns: ["Parent", "Student", "Month", "Gross", "Package", "Credit", "Net", "Due", "Status", "Action"] },
  { table: "Packages to confirm", component: "PendingPanel", columns: ["Parent", "Student", "Package", "Reference", "Price", "Requested", ""] },
  { table: "Packages held", component: "HeldTable", columns: ["Parent", "Student", "Package", "Reference", "Remaining", "Starts", "Expires", "Status", ""] },
  { table: "Packages for sale", component: "ProductsTable", columns: ["Package", "Valid for", "Who can use it", "Lessons", "Rate", "Price", "Validity", "Held by", ""] },
  { table: "Credit notes", component: "CreditNotesTable", columns: ["Reference", "Student", "Parent", "Amount", "Reason", "Linked Invoice", "Date", "Status", "Email", ""] },
  { table: "Referrals", component: "ReferralsSection", columns: ["Referrer", "Friend", "Joined", "Status", "Converted", ""] },
  { table: "Rewards", component: "RewardsSection", columns: ["Beneficiary", "Kind", "Status", "Earned", "Expires", ""] },
  { table: "Family codes", component: "CodesSection", columns: ["Family", "Code", "Status", ""] },
  { table: "Coaches", component: "CoachesTable", columns: ["Name", "Email", "Phone", "Classes", "Current rate", "In effect from", "Shadow rate", "Actions"] },
  { table: "Monthly pay", component: "MonthlyPayouts", columns: ["Coach", "Lessons", "Amount", "Status", "Actions"] },
  { table: "Attendance", component: "AttendanceTable", columns: ["Student", "Class", "Coach", "Date", "Status", "Actions"] },
  { table: "Change history", component: "HistoryTable", columns: ["When", "Who", "What", "Change"] },
  { table: "Admins", component: "AdminsTable", columns: ["Name", "Email", "Phone", "Type", "Role", "Status", "Actions"] },
  { table: "Levels", component: "LevelsTable", columns: ["Order", "Level", "Note", "Skills", "Students", "Actions"] },
  { table: "Locations", component: "LocationsTable", columns: ["Order", "Location", "Address", "Notes", "Classes", "Actions"] },
  { table: "Accounting figures", component: "Figures", read: labelled("Figure"), columns: ["Net", "Revenue", "Wages", "Outstanding"] },
  {
    table: "Accounting revenue lines", component: "Figures", read: labelled("Line"),
    columns: [
      "Gross billed", "− Packages applied", "− Referral discounts", "− Credit applied", "− Prior-month debit", "= Invoiced revenue",
      "+ Outside settlements", "+ Packages sold (paid this month)", "− Package refunds (paid out this month)", "= Revenue",
    ],
  },
];

describe("Admin redesign, RISK 11: every table keeps its columns", () => {
  const files = ["app", "components"].flatMap((d) => tsx(join(ROOT, d))).map((f) => parse(readFileSync(f, "utf8"), relative(ROOT, f)));
  const shown = shownByPages(files);

  it.each(PINS)("$table", (pin) => {
    expect(problems(pin, files, shown)).toEqual([]);
  });

  it("no two header rows are pinned from the same component", () => {
    const own = PINS.filter((pin) => !pin.read).map((pin) => find(pin, files)[0]);
    expect(new Set(own).size).toBe(own.length);
  });
});

describe("the column check bites", () => {
  const page = "export default function Page() { return <><FishTable /><Upcoming /><Prices /></>; }";
  const cells = "<Td /><Td /><Td />";
  const fish = (head: string, rows = `<Tr>${cells}</Tr>`, rest = "") =>
    [parse(`${page} function FishTable() { return <Table><Thead>${head}</Thead><Tbody>${rows}</Tbody></Table>; } ${rest}`)];
  const pin: Pin = { table: "Fish", component: "FishTable", columns: ["Name", "Size", ""] };
  const mapped = (columns: string) =>
    [parse(`${page} const columns = ${columns}; function FishTable() {
      const shown = columns.filter(c => c.key !== "first");
      return <><Thead>{shown.map(c => <Th key={c.key}>{c.label}</Th>)}{canEdit && <Th>&nbsp;</Th>}</Thead><Tbody><Tr><Td /><Td />{canEdit && <Td />}</Tr></Tbody></>; }`)];

  it("passes the pinned columns, written out or mapped from an array", () => {
    expect(problems(pin, fish('<Th>\n Name\n</Th>{show("size") && <Th>Size<InfoTip text="cm" /></Th>}<Th>{""}</Th>', '<Tr><Td />{show("size") && <Td />}<Td /></Tr>'))).toEqual([]);
    expect(problems(pin, fish('<Th>Name</Th><Th><span className="sr-only">Size</span></Th><Th />'))).toEqual([]);
    expect(problems(pin, mapped('[{ key: "first", label: "" }, { key: "n", label: "Name" }, { key: "s", label: "Size" }]'))).toEqual([]);
    expect(problems(pin, mapped('useMemo(() => { return [{ key: "n", label: "Name" }, { key: "s", label: "Size" }]; }, [])'))).toEqual([]);
  });

  it("names a removed column", () => {
    expect(problems(pin, fish("<Th>Name</Th><Th>&nbsp;</Th>"))).toEqual(['Fish: column "Size" is missing']);
    expect(problems(pin, fish("<Th>Name</Th><Th>Size</Th>"))).toEqual(["Fish: column (blank) is missing"]);
    expect(problems(pin, mapped('[{ key: "n", label: "Name" }]'))).toEqual(['Fish: column "Size" is missing']);
  });

  it("names a renamed column", () => {
    const renamed = ['Fish: column "Size" is missing', 'Fish: column "Length" is not in the pinned list'];
    expect(problems(pin, fish("<Th>Name</Th><Th>Length</Th><Th />"))).toEqual(renamed);
    expect(problems(pin, mapped('[{ key: "n", label: "Name" }, { key: "s", label: "Length" }]'))).toEqual(renamed);
  });

  it("names a reordered table", () => {
    expect(problems(pin, fish("<Th>Size</Th><Th>Name</Th><Th />"))).toEqual([
      'Fish: column order is "Size", "Name", (blank); pinned as "Name", "Size", (blank)',
    ]);
  });

  it("refuses a table that is missing, duplicated, empty or unreadable", () => {
    expect(problems(pin, [parse(page)])).toEqual(["Fish: expected one FishTable, found 0"]);
    expect(problems(pin, [...fish("<Th>Name</Th>"), ...fish("<Th>Name</Th>")])).toEqual(["Fish: expected one FishTable, found 2"]);
    expect(problems(pin, fish(""))).toEqual(["Fish: no columns found"]);
    expect(() => problems(pin, fish("<Th>{title}</Th>"))).toThrow("cannot read the columns in: {title}");
    expect(() => problems(pin, mapped("loadColumns()"))).toThrow("cannot read the columns in: loadColumns()");
  });

  it("does not let a table with the same name and headers stand in for another", () => {
    const upcoming = (search: string) =>
      parse(`${page} function Upcoming() { return <><input aria-label="${search}" /><Thead><Th>Child</Th></Thead><Tbody><Tr><Td /></Tr></Tbody></>; }`);
    const fry: Pin = { table: "Fry", component: "Upcoming", search: "Search fry", columns: ["Child"] };
    expect(problems(fry, [upcoming("Search fry"), upcoming("Search eggs")])).toEqual([]);
    expect(problems(fry, [upcoming("Search eggs")])).toEqual(["Fry: expected one Upcoming, found 0"]);
  });

  it("wants a page to show the pinned table itself, not another of the same name", () => {
    const table = (search: string) =>
      `export function Upcoming() { return <><input aria-label="${search}" /><Thead><Th>Child</Th></Thead><Tbody><Tr><Td /></Tr></Tbody></>; }`;
    const site = (fryPage: string) => [
      parse(`import { Card } from "@/ui/Card"; export default function Fry() { return <Card />; }`, "fry/page.tsx"),
      parse(`import { Upcoming as Fry } from "../fry/ui/Upcoming"; export const Card = () => <p>${fryPage}</p>;`, "ui/Card.tsx"),
      parse(table("Search fry"), "fry/ui/Upcoming.tsx"),
      parse(`import { Upcoming } from "./ui/Upcoming"; export default function Eggs() { return <Upcoming />; }`, "eggs/page.tsx"),
      parse(table("Search eggs"), "eggs/ui/Upcoming.tsx"),
    ];
    const fry: Pin = { table: "Fry", component: "Upcoming", search: "Search fry", columns: ["Child"] };
    expect(problems(fry, site("<Fry />"))).toEqual([]);
    expect(problems(fry, site(""))).toEqual(["Fry: no page shows Upcoming"]);
  });

  it("refuses a row that does not pair its cells with the headers", () => {
    const head = '<Th>Name</Th>{show("size") && <Th>Size</Th>}<Th />';
    const short = 'Fish: a row has 2 cells for 3 columns, out of step by "Size"';
    expect(problems(pin, fish(head, '<Tr><Td colSpan={3} /></Tr>{rows.map((r) => <Row />)}', 'function Row() { return <Tr><Td />{show("size") && <Td />}<Td /></Tr>; }'))).toEqual([]);
    expect(problems(pin, fish(head, "<Row />", "function Row() { return <Tr><Td /><Td /></Tr>; }"))).toEqual([short]);
    expect(problems(pin, fish(head, "<Tr><Td /><Td /></Tr>"))).toEqual([short]);
    expect(problems(pin, fish(head))).toEqual(['Fish: a row has 3 cells for 3 columns, out of step by "Size"']);
    expect(problems(pin, fish("<Th>Name</Th><Th>Size</Th><Th />", `<Tr>${cells}<Td /></Tr>`))).toEqual(["Fish: a row has 4 cells for 3 columns, out of step by an extra cell"]);
    expect(problems(pin, fish(head, "<Tr><Td colSpan={3} /></Tr>"))).toEqual(["Fish: no data row found"]);
  });

  it("names a removed tile and a removed row field", () => {
    const prices = (body: string) => [parse(`${page} function Prices() { return <ul>${body}</ul>; }`)];
    const tiles: Pin = { table: "Tiles", component: "Prices", read: labelled("Tile"), columns: ["In", "Out"] };
    const row: Pin = { table: "Row", component: "Prices", read: rowFields, columns: ["{c.name}", "<select>", "Max:", "Remove ${c.name}"] };
    const button = "<button aria-label={`Remove ${c.name}`}>&times;</button>";
    expect(problems(tiles, prices('<Tile label="In" /><Tile label="Out" />'))).toEqual([]);
    expect(problems(tiles, prices('<Tile label="In" />'))).toEqual(['Tiles: column "Out" is missing']);
    expect(problems(row, prices(`<li><span>{c.name}</span><select><option /></select><label>Max:</label>${button}</li>`))).toEqual([]);
    expect(problems(row, prices(`<li><span>{c.name}</span><select />${button}</li>`))).toEqual(['Row: column "Max:" is missing']);
    expect(problems(row, prices(`<li><span>{c.name}</span><label>Max:</label>${button}</li>`))).toEqual(['Row: column "<select>" is missing']);
  });
});
