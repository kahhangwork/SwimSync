import React from "react";
import { TouchableOpacity, Text, type TouchableOpacityProps } from "react-native";
import { confirmAction } from "@/lib/confirm";

export type ButtonVariant = "primary" | "secondary" | "destructive" | "link";

const BOX: Record<ButtonVariant, string> = {
  primary: "min-h-11 px-4 rounded-control items-center justify-center bg-primary",
  secondary: "min-h-11 px-4 rounded-control items-center justify-center bg-surface border border-border-strong",
  destructive: "min-h-11 px-4 rounded-control items-center justify-center bg-surface border border-border-strong",
  link: "min-h-11 justify-center",
};

const LABEL: Record<ButtonVariant, string> = {
  primary: "text-body font-semibold text-white",
  secondary: "text-body font-semibold text-ink",
  destructive: "text-body font-semibold text-status-danger-text",
  link: "text-body font-semibold text-primary",
};

const DISABLED_BOX: Record<ButtonVariant, string> = {
  primary: "min-h-11 px-4 rounded-control items-center justify-center bg-status-neutral-bg",
  secondary: "min-h-11 px-4 rounded-control items-center justify-center bg-status-neutral-bg",
  destructive: "min-h-11 px-4 rounded-control items-center justify-center bg-status-neutral-bg",
  link: "min-h-11 justify-center",
};

const DISABLED_LABEL = "text-body font-semibold text-ink-muted";

const WITH_ICON = "flex-row gap-2";

type Common = Omit<TouchableOpacityProps, "onPress" | "children"> & {
  label: string;
  icon?: React.ReactNode;
  onPress?: () => void;
};

type Props =
  | (Common & { variant?: "primary" | "secondary" | "link" })
  | (Common & {
      variant: "destructive";
      confirm: { title: string; message: string; confirmLabel?: string };
    });

export function Button(props: Props) {
  const { label, icon, onPress, className = "", disabled, ...rest } = props;
  const variant = props.variant ?? "primary";
  const passThrough = { ...rest } as Record<string, unknown>;
  delete passThrough.variant;
  delete passThrough.confirm;

  const press =
    props.variant === "destructive"
      ? () => {
          const { title, message, confirmLabel } = props.confirm;
          confirmAction(title, message, () => onPress?.(), confirmLabel);
        }
      : onPress;

  const box = disabled ? DISABLED_BOX[variant] : BOX[variant];
  const text = disabled ? DISABLED_LABEL : LABEL[variant];

  return (
    <TouchableOpacity
      className={`${box} ${icon ? WITH_ICON : ""} ${className}`}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={press}
      {...passThrough}
    >
      {icon}
      <Text className={text}>{label}</Text>
    </TouchableOpacity>
  );
}
