import { useSetup } from "@/app/(admin)/settings/setup/domain/useSetup";

export const useSetupCard = (tick: number) => useSetup(false, tick);
