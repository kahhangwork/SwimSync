import React from "react";
import { Platform, SafeAreaView, View, type ViewProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export function Screen({ className = "", style, children, ...rest }: ViewProps & { className?: string }) {
  const { top } = useSafeAreaInsets();
  const box = `flex-1 bg-ground ${className}`;
  if (Platform.OS === "web") {
    return (
      <SafeAreaView className={box} style={style} {...rest}>
        {children}
      </SafeAreaView>
    );
  }
  return (
    <View className={box} style={[{ paddingTop: top }, style]} {...rest}>
      {children}
    </View>
  );
}
