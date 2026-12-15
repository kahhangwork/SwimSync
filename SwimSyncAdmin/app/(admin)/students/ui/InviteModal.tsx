
import { Modal } from "@/components/Modal";
import { Button } from "@/components/Button";
import type { InviteState } from "../domain/useInvite";

export function InviteModal({ invite }: { invite: InviteState }) {
  const { inviting, inviteEmail, inviteResult, inviteSent, inviteBusy } = invite;
  return (
    <Modal
      title={`Invite ${inviting?.full_name ?? ""}'s parent`}
      open={inviting !== null}
      onClose={invite.close}
    >
      <div className="space-y-4">
        <p className="text-body text-ink-secondary">
          We&apos;ll email them a link to set a password.{" "}
          {inviting?.full_name} will already be on their account, along with
          the attendance already marked — so the lessons can be invoiced
          normally.
        </p>
        <label className="block">
          <span className="text-label font-semibold text-ink-secondary">
            Parent&apos;s email <span className="font-normal">(optional)</span>
          </span>
          <input
            type="email"
            value={inviteEmail}
            onChange={(e) => invite.setInviteEmail(e.target.value)}
            placeholder="parent@example.com"
            className="mt-1 w-full rounded-control border border-border-strong px-3 py-2 text-body"
          />
        </label>
        {inviteResult && (
          <p
            className={`rounded-card px-3 py-2 text-label break-all ${
              inviteSent
                ? "bg-status-success-bg text-status-success-text"
                : "bg-ground text-ink-secondary"
            }`}
          >
            {inviteSent ? "✓ " : ""}
            {inviteResult}
          </p>
        )}

        {inviteSent ? (
          <div className="flex gap-2">
            <Button className="flex-1" onClick={invite.close}>
              Done
            </Button>
            <Button
              variant="outline"
              disabled={inviteBusy}
              onClick={invite.handleInviteParent}
            >
              {inviteBusy ? "Sending…" : "Resend email"}
            </Button>
          </div>
        ) : (
          <Button
            className="w-full"
            disabled={inviteBusy || !inviteEmail.trim()}
            onClick={invite.handleInviteParent}
          >
            {inviteBusy ? "Sending…" : "Send invite"}
          </Button>
        )}
      </div>
    </Modal>
  );
}
