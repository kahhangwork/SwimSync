import { Download } from "lucide-react";
import { Button } from "@/components/Button";
import { SearchBy } from "@/components/ui/SearchBy";
import { Segmented } from "@/components/ui/Segmented";
import { Toolbar } from "@/components/ui/Toolbar";
import { STATUS_FILTERS } from "../constants";
import type { SearchField } from "../types";

export function CreditNotesToolbar({
  searchField,
  setSearchField,
  search,
  setSearch,
  statusFilter,
  setStatusFilter,
  filters,
  exporting,
  visibleCount,
  onExport,
}: {
  searchField: SearchField;
  setSearchField: (f: SearchField) => void;
  search: string;
  setSearch: (s: string) => void;
  statusFilter: string;
  setStatusFilter: (f: string) => void;
  filters: React.ReactNode;
  exporting: boolean;
  visibleCount: number;
  onExport: () => void;
}) {
  return (
    <Toolbar
      end={
        <Button variant="outline" disabled={exporting || visibleCount === 0} onClick={onExport}>
          <Download className="h-4 w-4" />
          {exporting ? "Exporting…" : "Export CSV"}
        </Button>
      }
    >
      <SearchBy
        value={searchField}
        options={[["student", "Student"], ["parent", "Parent"], ["reference", "Reference"]]}
        onField={setSearchField}
        placeholder={`Search ${searchField}${searchField === "reference" ? "" : " name"}…`}
        search={search}
        onSearch={setSearch}
      />
      <Segmented label="Status" value={statusFilter} options={STATUS_FILTERS.map((f) => ({ value: f, label: f }))} onChange={setStatusFilter} />
      {filters}
    </Toolbar>
  );
}
