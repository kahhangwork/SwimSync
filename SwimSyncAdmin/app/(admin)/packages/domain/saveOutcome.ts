export const unknownOutcome = (status: number) => status === 0 || status === 408 || status >= 500;
