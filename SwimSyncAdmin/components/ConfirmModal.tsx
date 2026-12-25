import type { ReactNode } from "react";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";

type Props = {
  title: string;
  open: boolean;
  no: string;
  yes: string;
  wait?: boolean;
  onNo: () => void;
  onYes: () => void;
  children: ReactNode;
};

export function ConfirmModal({ title, open, no, yes, wait = false, onNo, onYes, children }: Props) {
  return (
    <Modal title={title} open={open} onClose={onNo}>
      <div className="space-y-2 text-body text-ink-secondary">{children}</div>
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onNo}>{no}</Button>
        <Button type="button" disabled={wait} onClick={onYes}>{yes}</Button>
      </div>
    </Modal>
  );
}
