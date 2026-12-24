import React from "react";
import { View } from "react-native";

export function Pool({ children }: { children: React.ReactNode }) {
  return (
    <View>
      <View className="overflow-hidden bg-primary px-5 pb-[34px] pt-[22px]">
        <View aria-hidden pointerEvents="none" className="absolute left-0 right-0 top-0 bottom-0">
          <View className="absolute bg-primary-hover" style={{ left: "66%", top: -60, bottom: -60, width: 56, transform: [{ skewX: "15deg" }] }} />
          <View className="absolute bg-primary-hover" style={{ left: "6%", top: -60, bottom: -60, width: 48, transform: [{ skewX: "-20deg" }] }} />
        </View>
        {children}
      </View>
      <View aria-hidden className="-mt-1.5 h-3 flex-row overflow-hidden">
        {Array.from({ length: 80 }, (_, i) => (
          <View
            key={i}
            className="h-3 rounded-control border"
            style={{
              width: 18,
              flexShrink: 0,
              backgroundColor: i % 6 < 2 ? "#dc2626" : "#ffffff",
              borderColor: i % 6 < 2 ? "#b91c1c" : "#c9d6ea",
            }}
          />
        ))}
      </View>
    </View>
  );
}
