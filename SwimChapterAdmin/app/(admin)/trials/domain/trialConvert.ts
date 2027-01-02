
export type ConvertGuardInput = {
  hasFutureTrial: boolean;
  alreadyConfirmed: boolean;
};

export function needsConvertConfirmation({
  hasFutureTrial,
  alreadyConfirmed,
}: ConvertGuardInput): boolean {
  return hasFutureTrial && !alreadyConfirmed;
}
