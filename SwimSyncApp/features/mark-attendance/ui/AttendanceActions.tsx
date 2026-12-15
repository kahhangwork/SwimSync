import React from "react";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "@/components/ui/Button";

export default function AttendanceActions(p: {
  hasStudents: boolean;
  menuOpen: boolean;
  setMenuOpen: (f: (v: boolean) => boolean) => void;
  saving: boolean;
  onSave: () => void;
}) {
  const { hasStudents, menuOpen, setMenuOpen, saving, onSave } = p;
  return (
    <View
      testID="mark-attendance-actions"
      className="flex-row gap-3 px-5 py-3 bg-surface border-t border-border"
    >
      {hasStudents && (
        <Button
          variant="secondary"
          label="Set all"
          onPress={() => setMenuOpen((v) => !v)}
          icon={
            <Ionicons name={menuOpen ? "chevron-down" : "chevron-up"} size={16} color="#0a0a0a" />
          }
        />
      )}
      <Button
        label={saving ? "Saving…" : "Save Attendance"}
        onPress={onSave}
        className="flex-1"
      />
    </View>
  );
}
