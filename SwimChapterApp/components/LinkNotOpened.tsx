import { Text, View } from "react-native";
import { Link } from "expo-router";
import Logo from "@/components/Logo";
import { Button } from "@/components/ui/Button";
import { LINK_NOT_OPENED } from "@/lib/paymentLinkText";

export function LinkNotOpened({ retry }: { retry: () => void }) {
  return (
    <View className="flex-1 bg-ground items-center justify-center px-5">
      <Logo size="lg" className="mb-4" />
      <Text className="text-display font-semibold text-ink mb-2 text-center">Couldn't open this page</Text>
      <Text className="text-body text-ink-secondary text-center max-w-sm mb-4">{LINK_NOT_OPENED}</Text>
      <Button label="Try again" onPress={retry} />
      <Link href="/(auth)/login" replace className="mt-4 py-3 text-body font-semibold text-primary">
        Sign in to SwimChapter
      </Link>
    </View>
  );
}
