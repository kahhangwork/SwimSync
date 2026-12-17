import React from "react";
import { Pressable, View, Text } from "react-native";
import { Surface } from "@/components/ui/Surface";
import type { ChildDetail } from "../types";
import { capitalize } from "../domain/childFormat";
import { useOpenMaps } from "../domain/useOpenMaps";
import { Row } from "./Row";

export function ClassAssignmentCard(p: { child: ChildDetail }) {
  const { child } = p;
  const openMaps = useOpenMaps();
  return (
    <Surface>
      <Text className="text-headline font-semibold text-ink mb-1">
        Class Assignment
      </Text>
      {child.is_active && child.assignment_status === "assigned" ? (
        <View>
          {child.classes.map((c, i) => (
            <View
              key={`${c.day}-${c.time}-${i}`}
              className={i > 0 ? "pt-2 mt-2 border-t border-border" : ""}
            >
              <Row label="Coach"    value={c.coach_name ?? "—"} />
              <Row label="Day"      value={capitalize(c.day)} />
              <Row label="Time"     value={c.time ?? "—"} />
              <Row label="Location" value={c.location ?? "—"} />
              {c.location_address ? (
                <>
                  <Row label="Address" value={c.location_address} selectable />
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={`Open ${c.location ?? "the address"} in Maps`}
                    className="min-h-[44px] justify-center self-end"
                    onPress={() => openMaps(c.location_address!)}
                  >
                    <Text className="text-body font-semibold text-primary">Open in Maps</Text>
                  </Pressable>
                </>
              ) : null}
              {c.location_notes ? (
                <Row label="Getting there" value={c.location_notes} />
              ) : null}
            </View>
          ))}
        </View>
      ) : !child.is_active ? (
        <View className="mt-2 bg-ground border border-border rounded-control p-3">
          <Text className="text-body text-ink-secondary">
            No longer attending. Their attendance history and invoices are
            still here. Contact your coach if this looks wrong.
          </Text>
        </View>
      ) : (
        <View className="mt-2 bg-ground border border-border rounded-control p-3">
          <Text className="text-body text-ink-secondary">
            Your child has not been assigned to a class yet. The admin will
            assign them shortly.
          </Text>
        </View>
      )}
    </Surface>
  );
}
