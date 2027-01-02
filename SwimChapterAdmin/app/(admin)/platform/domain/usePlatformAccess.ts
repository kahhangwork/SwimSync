
import { useState } from "react";
import { currentUser, profileRole } from "../dao/platform.repo";

export function usePlatformAccess() {
  const [allowed, setAllowed] = useState<boolean | null>(null);

  async function check(): Promise<boolean> {
    const { data: auth } = await currentUser();
    if (!auth.user) {
      setAllowed(false);
      return false;
    }
    const { data: profile } = await profileRole(auth.user.id);

    const ok = profile?.role === "platform_admin";
    setAllowed(ok);
    return ok;
  }

  return { allowed, check };
}
