import React, { useState } from "react";
import { Text, View } from "react-native";
import { KeyValue } from "@/components/ui/ListRow";
import { Sheet } from "@/components/ui/Sheet";
import { formatSgd } from "@/lib/money";
import type { Family, Product } from "../../types";
import type { Sheets } from "../../domain/useSheets";
import type { useBuy } from "../../domain/useBuy";
import { productTotal } from "../../domain/money";
import { lessonCount } from "../../domain/format";
import { Choice, Press, Problem } from "../bits";

export function BuySheet(p: { family: Family; product: Product; sheets: Sheets; buy: ReturnType<typeof useBuy> }) {
  const { family, product, sheets, buy } = p;
  const children = family.children.filter((c) => c.active && c.schoolId === product.schoolId);
  const [picked, setPicked] = useState<string | null>(children.length === 1 ? children[0].id : null);
  const ready = !product.oneChild || picked !== null;
  const total = formatSgd(productTotal(product));

  async function order() {
    const here = sheets.open;
    const id = await buy.order(product, picked);
    if (id) sheets.swap(here, { kind: "pay", bill: "package", id });
  }

  return (
    <Sheet title={lessonCount(product.count)} sub={product.category ? `For ${product.category} classes` : product.name} onClose={sheets.close}>
      <KeyValue name="Price" value={total} />
      <KeyValue name="A lesson" value={formatSgd(product.rate)} />
      <KeyValue name="Use within" value={product.noEnd ? "No end date" : `${product.weeks} ${product.weeks === 1 ? "week" : "weeks"}`} last />
      {product.oneChild ? (
        children.length === 0 ? (
          <Text className="mt-3.5 text-app-row text-ink">Add your child at this school first.</Text>
        ) : (
          <>
            <Text className="mb-2 mt-3.5 text-app-row font-semibold text-ink">Who is it for?</Text>
            <View className="flex-row flex-wrap gap-2.5">
              {children.map((c) => (
                <Choice key={c.id} label={c.name} on={picked === c.id} onPress={() => setPicked(c.id)} />
              ))}
            </View>
          </>
        )
      ) : (
        <Text className="mt-3.5 text-app-row text-ink">All your children at this school can use it.</Text>
      )}
      {buy.problem ? <View className="mt-3"><Problem text={buy.problem} /></View> : null}
      <Press
        label={buy.saving ? "Saving…" : ready ? `Pay ${total}` : "Choose a child first"}
        disabled={!ready || buy.saving}
        className="mt-4"
        onPress={order}
      />
      <Text className="mt-3 text-app-sub text-ink-secondary">
        You get a PayNow QR straight away. The school sees your order, and the lessons are ready to use once it confirms your payment.
      </Text>
    </Sheet>
  );
}
