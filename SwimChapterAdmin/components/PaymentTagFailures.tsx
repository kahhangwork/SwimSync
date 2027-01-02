"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";

type Failure = { studentId: string; name: string; problem: string };
type Failures = { startSave: (studentId: string) => (failure: Omit<Failure, "studentId">) => void };

const FailuresContext = createContext<Failures>({ startSave: () => () => {} });

export const usePaymentTagFailures = () => useContext(FailuresContext);

export function PaymentTagFailures({ children }: { children: React.ReactNode }) {
  const [failures, setFailures] = useState<Failure[]>([]);
  const latest = useRef(new Map<string, symbol>());
  const clear = useCallback((studentId: string) => {
    setFailures((prev) => prev.filter((f) => f.studentId !== studentId));
  }, []);
  const startSave = useCallback((studentId: string) => {
    const save = Symbol(studentId);
    latest.current.set(studentId, save);
    clear(studentId);
    return (failure: Omit<Failure, "studentId">) => {
      if (latest.current.get(studentId) !== save) return;
      setFailures((prev) => [...prev.filter((f) => f.studentId !== studentId), { studentId, ...failure }]);
    };
  }, [clear]);
  const value = useMemo(() => ({ startSave }), [startSave]);

  return (
    <FailuresContext.Provider value={value}>
      {children}
      {failures.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-2">
          {failures.map(({ studentId, name, problem }) => (
            <div
              key={studentId}
              role="alert"
              className="flex items-start gap-3 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text shadow-float"
            >
              <p className="min-w-0 flex-1 break-words">
                <span className="font-semibold">Payment tag for {name}.</span> {problem}
              </p>
              <button
                type="button"
                aria-label={`Dismiss the message about ${name}`}
                onClick={() => clear(studentId)}
                className="rounded-control p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </FailuresContext.Provider>
  );
}
