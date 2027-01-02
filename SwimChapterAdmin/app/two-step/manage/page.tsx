"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PairForm } from "@/components/twoStep/PairForm";
import { Button } from "@/components/ui/Button";
import { useAuthenticators } from "./domain/useAuthenticators";
import { AuthenticatorList } from "./ui/AuthenticatorList";
import { Frame } from "@/components/twoStep/Frame";

export default function ManageTwoStepPage() {
  const router = useRouter();
  const go = useCallback((href: string) => router.replace(href), [router]);
  const { list, keep, problem, removing, load, remove } = useAuthenticators(go);
  const [adding, setAdding] = useState(false);

  return (
    <Frame title="Two-step sign-in">
      {problem && (
        <>
          <p role="alert" className="text-body text-status-danger-text">{problem}</p>
          <Button onClick={() => void load()} className="w-full">Try again</Button>
        </>
      )}
      {list === null && !problem && <p className="text-center text-body text-ink-secondary">Loading…</p>}
      {list !== null && (
        <>
          <AuthenticatorList list={list} keep={keep} removing={removing} onRemove={(id) => void remove(id)} />
          {adding ? (
            <PairForm
              name={list.length === 0 ? "Main" : "Backup"}
              onDone={() => {
                setAdding(false);
                void load();
              }}
            />
          ) : (
            <Button onClick={() => setAdding(true)} className="w-full">Add an authenticator</Button>
          )}
        </>
      )}
      <Link href="/dashboard" className="block text-center text-body font-medium text-primary underline-offset-2 hover:underline">
        Back to the admin panel
      </Link>
    </Frame>
  );
}
