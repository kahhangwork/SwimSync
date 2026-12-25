import React from "react";
import { Disc } from "@/components/ui/Disc";
import { ListRow } from "@/components/ui/ListRow";
import type { Family } from "../types";
import type { Sheets } from "../domain/useSheets";
import { listOf } from "../domain/format";
import { classLine } from "./ChildCard";
import { Card, SectionHead } from "./bits";

export function AccountBody(p: {
  family: Family;
  sheets: Sheets;
  onChild: (id: string) => void;
  onAddChild: () => void;
  onJoin: () => void;
}) {
  const { family, sheets, onChild, onAddChild, onJoin } = p;
  const reachable = family.schools.filter((s) => s.phone && (s.active || s.credit > 0));
  return (
    <>
      <SectionHead title="Children" first />
      <Card className="py-1.5">
        {family.children.map((c) => (
          <ListRow
            key={c.id}
            lead={<Disc name={c.fullName} />}
            title={c.fullName}
            strong
            lines={[c.classes.length > 0 ? listOf(c.classes.map((x) => x.title)) : classLine(c, family)]}
            onPress={() => onChild(c.id)}
          />
        ))}
        <ListRow icon="plus" title="Add a child" last onPress={onAddChild} />
      </Card>
      <SectionHead title="School" />
      <Card className="py-1.5">
        {reachable.length > 0 ? (
          <ListRow
            icon="chat"
            title="Contact the school"
            lines={[listOf(reachable.map((s) => s.name))]}
            onPress={() => sheets.show({ kind: "contact", schoolId: null })}
          />
        ) : null}
        <ListRow icon="plus" title={family.schools.some((s) => s.active) ? "Join another school" : "Join your school"} last onPress={onJoin} />
      </Card>
    </>
  );
}

export function AccountYou(p: { onContact: () => void; onPassword: () => void; onHelp: () => void; onPrivacy: () => void; onSignOut: () => void }) {
  return (
    <>
      <SectionHead title="You" />
      <Card className="py-1.5">
        <ListRow icon="person" title="Phone and address" onPress={p.onContact} />
        <ListRow icon="lock" title="Change password" onPress={p.onPassword} />
        <ListRow icon="help" title="Help" onPress={p.onHelp} />
        <ListRow icon="eye" title="Privacy policy" onPress={p.onPrivacy} />
        <ListRow icon="out" title="Sign out" end={null} last onPress={p.onSignOut} />
      </Card>
    </>
  );
}
