"use client";

import { PageHeader } from "@/components/PageHeader";
import { useJoinCode } from "./domain/useJoinCode";
import { useLogo } from "./domain/useLogo";
import { JoinCodeCard } from "./ui/JoinCodeCard";
import { LogoCard } from "./ui/LogoCard";
import { NameSettings } from "./ui/NameSettings";

export default function BusinessPage() {
  const joinCode = useJoinCode();
  const logo = useLogo();
  return (
    <div>
      <PageHeader title="Business profile" />
      <NameSettings
        notes={
          <>
            <LogoCard {...logo} />
            <JoinCodeCard {...joinCode} />
          </>
        }
      />
    </div>
  );
}
