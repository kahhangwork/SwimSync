import React, { useState } from "react";
import { Platform, Text, TouchableOpacity } from "react-native";
import { Dialog } from "@/components/ui/Dialog";
import { formatSgDate, todayInSg } from "@/lib/lessonDates";
import { fromPickerDate, toPickerDate } from "@/lib/pickerDate";

const USUAL_AGE = 6;

const WEB_INPUT: React.CSSProperties = {
  boxSizing: "border-box",
  width: "100%",
  minHeight: 44,
  padding: "0 12px",
  border: "1px solid #d4d4d4",
  borderRadius: 6,
  background: "#ffffff",
  color: "#0a0a0a",
  fontFamily: "inherit",
  fontSize: 14,
};

type Props = {
  value: string;
  onChange: (v: string) => void;
  accessibilityLabel: string;
};

const inWords = (day: string) => formatSgDate(day, { day: "numeric", month: "short", year: "numeric" });

function PhoneDateField({ value, onChange, accessibilityLabel }: Props) {
  const [wheel, setWheel] = useState<Date | null>(null);
  const [failed, setFailed] = useState(false);
  const saved = toPickerDate(value);

  function show() {
    if (Platform.OS === "web") return;
    const today = todayInSg();
    const latest = toPickerDate(today)!;
    const first = saved ?? toPickerDate(`${Number(today.slice(0, 4)) - USUAL_AGE}-01-01`)!;
    const start = first > latest ? latest : first;
    setFailed(false);
    if (Platform.OS !== "android") return setWheel(start);
    const { DateTimePickerAndroid } =
      require("@react-native-community/datetimepicker") as typeof import("@react-native-community/datetimepicker");
    DateTimePickerAndroid.open({
      value: start,
      mode: "date",
      maximumDate: latest,
      startOnYearSelection: !saved,
      onValueChange: (_, date) => onChange(fromPickerDate(date)),
      onError: () => setFailed(true),
    });
  }

  function wheelDialog(date: Date) {
    if (Platform.OS === "web") return null;
    const { default: Wheel } =
      require("@react-native-community/datetimepicker") as typeof import("@react-native-community/datetimepicker");
    const day = fromPickerDate(date);
    const choose = () => {
      setWheel(null);
      onChange(day);
    };
    return (
      <Dialog title={accessibilityLabel} yes={`Use ${inWords(day)}`} no="Cancel" onYes={choose} onNo={() => setWheel(null)}>
        <Wheel
          value={date}
          mode="date"
          display="spinner"
          themeVariant="light"
          maximumDate={toPickerDate(todayInSg())!}
          onValueChange={(_, moved) => setWheel(moved)}
        />
      </Dialog>
    );
  }

  return (
    <>
      <TouchableOpacity
        onPress={show}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={{ text: saved ? inWords(value) : "Not chosen" }}
        testID="date-field"
        className="min-h-11 justify-center rounded-control border border-border-strong bg-surface px-3"
      >
        <Text className={`text-body ${saved ? "text-ink" : "text-ink-muted"}`}>{saved ? inWords(value) : "Choose a date"}</Text>
      </TouchableOpacity>
      {failed ? <Text className="mt-1 text-label text-status-danger-text">The calendar could not be opened. Try again.</Text> : null}
      {wheel ? wheelDialog(wheel) : null}
    </>
  );
}

export function DateField(props: Props) {
  if (Platform.OS !== "web") return <PhoneDateField {...props} />;
  return (
    <input
      type="date"
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
      placeholder="YYYY-MM-DD"
      aria-label={props.accessibilityLabel}
      style={WEB_INPUT}
    />
  );
}
