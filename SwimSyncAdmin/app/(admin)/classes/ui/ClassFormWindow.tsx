import { COACH, LENGTH, PRICE } from "../domain/termSources";
import { useTermChange } from "../domain/useTermChange";
import type { AdminLevel } from "@/lib/permissions";
import type { useClassForm } from "../domain/useClassForm";
import type { Coach } from "../types";
import { ClassFormModal } from "./ClassFormModal";

type Props = {
  form: ReturnType<typeof useClassForm>;
  coaches: Coach[];
  access: { pricing: AdminLevel; operations: AdminLevel };
  onSaved: () => void;
};

export function ClassFormWindow(props: Props) {
  return props.form.showModal ? <OpenForm key={props.form.editing?.id ?? "new"} {...props} /> : null;
}

function OpenForm({ form, coaches, access, onSaved }: Props) {
  const price = useTermChange(PRICE, onSaved);
  const coach = useTermChange(COACH, onSaved);
  const length = useTermChange(LENGTH, ({ value, until }) => {
    if (!until) form.setMinutes(value);
    onSaved();
  }, form.editing?.id);
  return (
    <ClassFormModal
      form={form}
      coaches={coaches}
      price={access.pricing === "edit" ? price : null}
      coach={access.operations === "edit" ? coach : null}
      length={length}
      changesLength={access.operations === "edit"}
      seesPrice={access.pricing !== "none"}
    />
  );
}
