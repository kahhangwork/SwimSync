import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { Table, Thead, Th, Tbody, Tr, Td, type TableSort } from "@/components/Table";
import { Button } from "@/components/Button";
import { ClippedText } from "@/components/ui/CellDetails";
import type { Location } from "../types";

type Props = {
  visible: Location[];
  sort: TableSort<Location>;
  openEdit: (l: Location) => void;
  setRemoving: (l: Location) => void;
};

export function LocationsTable({ visible, sort, openEdit, setRemoving }: Props) {
  return (
    <Table>
      <Thead>
        <Th sort={sort} sortKey="sort_order">Order</Th>
        <Th sort={sort} sortKey="name">Location</Th>
        <Th sort={sort} sortKey="address">Address</Th>
        <Th>Notes</Th>
        <Th sort={sort} sortKey="active_class_count">Classes</Th>
        <Th>Actions</Th>
      </Thead>
      <Tbody>
        {visible.map((l) => (
          <Tr key={l.id}>
            <Td>{l.sort_order}</Td>
            <Td className="font-medium text-ink">
              {l.name}
            </Td>
            <Td>
              <ClippedText text={l.address} max={44} about={`address of ${l.name}`} />
            </Td>
            <Td>
              <ClippedText text={l.notes} max={40} about={`notes for ${l.name}`} />
            </Td>
            <Td>
              <span
                title={
                  l.retired_class_count > 0
                    ? `${l.active_class_count} active. ${l.retired_class_count} retired class${
                        l.retired_class_count === 1 ? "" : "es"
                      } still here.`
                    : undefined
                }
              >
                {l.active_class_count}
              </span>
            </Td>
            <Td>
              <div className="flex items-center gap-1.5">
                <Button size="sm" variant="outline" onClick={() => openEdit(l)}>
                  Edit
                </Button>
                <RowMenu>
                  <RowMenuItem destructive onClick={() => setRemoving(l)}>
                    Remove
                  </RowMenuItem>
                </RowMenu>
              </div>
            </Td>
          </Tr>
        ))}
      </Tbody>
    </Table>
  );
}
