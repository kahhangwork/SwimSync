import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { OwnerModal } from "./OwnerModal";
import type { TenantAdminOption } from "../types";

const admin = (id: string, over: Partial<TenantAdminOption> = {}): TenantAdminOption => ({
  profile_id: id,
  email: `${id}@x.test`,
  full_name: id,
  is_owner: false,
  is_disabled: false,
  ...over,
});

function setup(ownerAdmins: TenantAdminOption[]) {
  render(
    <OwnerModal
      ownerModal={{ tenantId: "t1", tenantName: "Alpha Swim", currentEmail: "owner@x.test" }}
      ownerAdmins={ownerAdmins}
      ownerLoading={false}
      ownerChoice=""
      ownerSaving={false}
      ownerError={null}
      onChoose={vi.fn()}
      onConfirm={vi.fn()}
      onClose={vi.fn()}
    />
  );
}

const option = (name: RegExp) => screen.getByRole("option", { name }) as HTMLOptionElement;

describe("OwnerModal", () => {
  it("the current owner and a deactivated admin are listed but not selectable; a live co-admin is", () => {
    setup([admin("Olive", { is_owner: true }), admin("Dan", { is_disabled: true }), admin("Cora")]);
    expect(option(/Olive — current owner/).disabled).toBe(true);
    expect(option(/Dan — deactivated/).disabled).toBe(true);
    expect(option(/^Cora$/).disabled).toBe(false);
  });

  it("tells two admins with one name apart by email", () => {
    setup([admin("a", { full_name: "Cora" }), admin("b", { full_name: "Cora", is_disabled: true })]);
    expect(option(/^Cora · a@x\.test$/).disabled).toBe(false);
    expect(option(/^Cora · b@x\.test — deactivated$/).disabled).toBe(true);
  });

  it("no co-admins says so instead of an empty picker", () => {
    setup([]);
    expect(screen.getByText(/No admin accounts to choose from/)).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});
