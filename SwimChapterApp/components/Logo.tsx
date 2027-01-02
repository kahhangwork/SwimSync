import React from "react";
import { View, Image, ViewProps } from "react-native";


interface Props extends ViewProps {
  size?: "sm" | "md" | "lg";
  tint?: string;
  className?: string;
}

const SIZES = {
  sm: { box: "w-10 h-10 rounded-xl", mark: 28 },
  md: { box: "w-14 h-14 rounded-2xl", mark: 40 },
  lg: { box: "w-16 h-16 rounded-2xl", mark: 46 },
} as const;

export default function Logo({
  size = "lg",
  tint = "#ffffff",
  className = "",
  ...rest
}: Props) {
  const { box, mark } = SIZES[size];

  return (
    <View
      className={`bg-primary items-center justify-center ${box} ${className}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      {...rest}
    >
      <Image
        source={size === "sm" ? require("../assets/logo-mark-small.png") : require("../assets/logo-mark.png")}
        style={{ width: mark, height: mark, tintColor: tint }}
        resizeMode="contain"
      />
    </View>
  );
}
