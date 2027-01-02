import { Button } from "@/components/Button";
import { FIELD, NumberField } from "@/components/settings/fields";
import { Table, Tbody, Td, Th, Thead, Tr } from "@/components/Table";
import { money, packageChoices } from "../domain/classTypeSettings";
import type { Cell, ClassType, ClassTypeValues, PackageOption } from "../types";

export function ClassTypesTable({
  types,
  packages,
  charging,
  values,
  set,
  canEditKey,
  onRemove,
}: {
  types: ClassType[];
  packages: PackageOption[] | null;
  charging: boolean | null;
  values: ClassTypeValues;
  set: (key: string, value: Cell) => void;
  canEditKey: (key: string) => boolean;
  onRemove?: (type: ClassType) => void;
}) {
  return (
    <Table className="[&_td]:px-2.5 [&_th]:px-2.5">
      <Thead>
        <Th>Class type</Th>
        <Th>Most students</Th>
        <Th>Trial price now</Th>
        <Th>New trial price</Th>
        <Th>Package to offer</Th>
        <Th>Classes</Th>
        <Th>{""}</Th>
      </Thead>
      <Tbody>
        {types.map((t) => {
          const [capacity, now, price, product] = ["capacity", "now", "price", "product"].map((f) => `${t.id}.${f}`);
          const chosen = values[product] ?? null;
          return (
            <Tr key={t.id}>
              <Td className="font-medium text-ink">{t.name}</Td>
              <Td>
                <NumberField
                  id={capacity}
                  aria-label={`Most students in ${t.name}`}
                  min={1}
                  placeholder="No limit"
                  disabled={!canEditKey(capacity)}
                  value={(values[capacity] ?? null) as number | null}
                  onChange={(n) => set(capacity, n)}
                />
              </Td>
              <Td className={values[now] == null ? "text-status-warning-text" : "tabular-nums"}>
                {values[now] == null ? "Not set, uses the class price" : money(values[now])}
              </Td>
              <Td>
                S${" "}
                <NumberField
                  id={price}
                  aria-label={`New trial price for ${t.name}`}
                  min={0}
                  step="any"
                  placeholder="Not set"
                  disabled={!canEditKey(price)}
                  value={(values[price] ?? null) as number | null}
                  onChange={(n) => set(price, n)}
                />
              </Td>
              <Td>
                <select
                  id={product}
                  aria-label={`Package to offer for ${t.name}`}
                  className={FIELD}
                  disabled={!packages || !canEditKey(product)}
                  value={chosen ?? ""}
                  onChange={(e) => set(product, e.target.value || null)}
                >
                  <option value="">None</option>
                  {packageChoices(packages, t.id, chosen, charging).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </Td>
              <Td className="tabular-nums">{t.class_count}</Td>
              <Td>
                {onRemove && (
                  <Button type="button" size="sm" variant="danger" aria-label={`Remove ${t.name}`} onClick={() => onRemove(t)}>Remove</Button>
                )}
              </Td>
            </Tr>
          );
        })}
      </Tbody>
    </Table>
  );
}
