import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.overrides";

export const FOREVER = "2999-01-01T00:00:00Z";
export const SCHOOL = "school-a";

type Person = {
  id: string;
  tenant_id: string;
  email: string;
  full_name: string;
  role: string;
  admin_disabled_at: string | null;
};
type Coach = { id: string; profile_id: string; tenant_id: string; disabled_at: string | null };

export class StaffWorld {
  calls = 0;
  limit = Infinity;
  suspended: Record<string, string | null> = { [SCHOOL]: null, "school-b": null };
  profiles: Person[] = [];
  coaches: Coach[] = [];
  bans = new Map<string, string | null>();
  writes: string[] = [];
  failTable: string | null = null;
  failOnce: string | null = null;
  onWrite: (id: string) => { error: { message: string } | null; keep?: boolean } = () => ({ error: null });
  onDelete: (id: string) => string | null = () => null;
  onRead: (id: string) => "ok" | "error" | "throw" = () => "ok";

  spend() {
    this.calls++;
    if (this.calls > this.limit) throw new Error("Too many subrequests.");
  }

  coach(id: string, disabled = false, tenant = SCHOOL) {
    this.profiles.push({ id, tenant_id: tenant, email: `${id}@test.local`, full_name: id, role: "coach", admin_disabled_at: null });
    this.coaches.push({ id: `coach-${id}`, profile_id: id, tenant_id: tenant, disabled_at: disabled ? "2026-01-01" : null });
    this.bans.set(id, disabled ? FOREVER : null);
  }

  admin(id: string, disabled = false, coach: "none" | "active" | "disabled" = "none", tenant = SCHOOL) {
    this.profiles.push({ id, tenant_id: tenant, email: `${id}@test.local`, full_name: id, role: "tenant_admin", admin_disabled_at: disabled ? "2026-01-01" : null });
    if (coach !== "none") {
      this.coaches.push({ id: `coach-${id}`, profile_id: id, tenant_id: SCHOOL, disabled_at: coach === "disabled" ? "2026-01-01" : null });
    }
    this.bans.set(id, null);
  }

  blocked = (id: string) => this.bans.get(id) === FOREVER;

  client() {
    const from = (table: string) => {
      const equals: [string, unknown][] = [];
      const within: [string, unknown[]][] = [];
      let order = "";
      const run = () => {
        this.spend();
        const once = this.failOnce === table;
        if (once) this.failOnce = null;
        if (once || this.failTable === table) return { data: null, error: { message: "timeout" }, count: null };
        const source: Record<string, unknown>[] =
          table === "tenants"
            ? Object.entries(this.suspended).map(([id, suspended_at]) => ({ id, suspended_at }))
            : table === "profiles" ? this.profiles : this.coaches;
        const data = source
          .filter(r => equals.every(([k, v]) => r[k] === v) && within.every(([k, v]) => v.includes(r[k])))
          .sort((a, b) => String(a[order]).localeCompare(String(b[order])))
          .map(r => ({ ...r }));
        return { data, error: null, count: data.length };
      };
      const query = {
        select: () => query,
        eq: (k: string, v: unknown) => { equals.push([k, v]); return query; },
        in: (k: string, v: unknown[]) => { within.push([k, v]); return query; },
        order: (k: string) => { order = k; return query; },
        range: async () => run(),
        maybeSingle: async () => query.single(),
        single: async () => {
          const { data, error } = run();
          return { data: data?.[0] ?? null, error };
        },
      };
      return query;
    };
    return {
      from,
      auth: {
        admin: {
          getUserById: async (id: string) => {
            this.spend();
            const outcome = this.onRead(id);
            if (outcome === "throw") throw new Error("socket hang up");
            if (outcome === "error" || !this.bans.has(id)) return { data: { user: null }, error: { message: "User not found" } };
            return { data: { user: { id, banned_until: this.bans.get(id) ?? undefined } }, error: null };
          },
          deleteUser: async (id: string) => {
            this.spend();
            const message = this.onDelete(id);
            if (message) return { error: { message } };
            this.profiles = this.profiles.filter(p => p.id !== id);
            this.bans.delete(id);
            return { error: null };
          },
          updateUserById: async (id: string, { ban_duration }: { ban_duration: string }) => {
            this.spend();
            this.writes.push(`${id}:${ban_duration}`);
            if (!this.bans.has(id)) return { error: { message: "User not found" } };
            const { error, keep } = this.onWrite(id);
            if (!error || keep) this.bans.set(id, ban_duration === "none" ? null : FOREVER);
            return { error };
          },
        },
      },
    } as unknown as SupabaseClient<Database>;
  }
}
