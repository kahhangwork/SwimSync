import { SettingsForm } from "@/components/settings/SettingsForm";
import { useSettingsForm } from "@/components/settings/useSettingsForm";
import { classTypeSettings } from "../domain/classTypeSettings";
import type { ClassTypesState } from "../domain/useClassTypes";
import type { ClassType } from "../types";
import { ClassTypesTable } from "./ClassTypesTable";

export function ClassTypesForm({ types, c }: { types: ClassType[]; c: ClassTypesState }) {
  const form = useSettingsForm(classTypeSettings(types, c.packages, c.userId, c.charging));
  return (
    <>
      {!c.packages && (
        <p role="alert" className="mb-4 text-body text-status-danger-text">
          Could not load packages, so the package to offer can&apos;t be changed. The rest still works.{" "}
          <button type="button" className="font-semibold text-primary" onClick={c.retry}>Retry</button>
        </p>
      )}
      {c.charging === null && c.packages?.some((p) => p.is_active && p.no_expiry) && (
        <p role="alert" className="mb-4 text-body text-status-danger-text">
          Couldn&apos;t check whether you charge for missed lessons. If you don&apos;t, packages with no end date aren&apos;t on sale.{" "}
          <button type="button" className="font-semibold text-primary" onClick={c.retry}>Retry</button>
        </p>
      )}
      <SettingsForm wide form={form} usedIn={{ href: "/classes", label: "Classes" }} notes={<PriceNotes />}>
        <ClassTypesTable
          types={types}
          packages={c.packages}
          charging={c.charging}
          values={form.values ?? {}}
          set={form.set}
          canEditKey={form.canEditKey}
          onRemove={c.canEdit ? c.askRemove : undefined}
        />
      </SettingsForm>
    </>
  );
}

function PriceNotes() {
  return (
    <div className="space-y-2 text-body text-ink-secondary">
      <p>
        A new trial price counts for trials from today. Earlier trials keep the old price. You can change a price once a day,
        and you can&apos;t remove it once it is set.
      </p>
      <p>With no package to offer, a renewal offers the default package for all classes, if your school has one.</p>
    </div>
  );
}
