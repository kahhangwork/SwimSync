import React, { useState } from "react";
import { ActivityIndicator, Image, Text, View } from "react-native";
import { Dialog } from "@/components/ui/Dialog";
import { KeyValue } from "@/components/ui/ListRow";
import { Sheet } from "@/components/ui/Sheet";
import { formatSgd } from "@/lib/money";
import type { Bill } from "../../types";
import type { Sheets } from "../../domain/useSheets";
import { savePicture } from "../../domain/copyText";
import { usePay, type PayInfo } from "../../domain/usePay";
import { LinkText, Press, Problem } from "../bits";

function How({ info }: { info: PayInfo }) {
  if (info.qr || info.picture) {
    return (
      <>
        <Image
          source={{ uri: (info.qr ?? info.picture)! }}
          accessibilityLabel="PayNow QR code"
          resizeMode="contain"
          style={{ width: 200, height: 200, alignSelf: "center", marginBottom: 10 }}
        />
        <Text className="mb-3.5 text-center text-app-sub text-ink-secondary">
          PayNow to {info.payTo}.{" "}
          {info.qr
            ? "The amount and reference are already filled in."
            : `Type in ${formatSgd(info.amount)}${info.reference ? ` and the reference ${info.reference}` : ""}.`}
        </Text>
      </>
    );
  }
  if (!info.payId) {
    return (
      <Text className="mb-3.5 text-app-row text-ink">
        {info.payTo} has not set up PayNow here yet. Ask the school how to pay.
      </Text>
    );
  }
  return (
    <View className="mb-3.5">
      <KeyValue name="PayNow to" value={info.payTo} />
      <KeyValue name="PayNow ID" value={info.payId} />
      <KeyValue name="Amount" value={formatSgd(info.amount)} />
      {info.reference ? <KeyValue name="Reference" value={info.reference} last /> : null}
    </View>
  );
}

export function PaySheet(p: { bill: Bill; sheets: Sheets; reload: () => Promise<unknown> }) {
  const { bill, sheets, reload } = p;
  const { info, failed, saving, claim, copyId } = usePay({ bill: bill.kind, id: bill.id, shown: `${bill.amount} ${bill.state}` }, reload);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const amount = formatSgd(info?.amount ?? bill.amount);
  const sub = [bill.kind === "invoice" ? `${bill.title}${bill.what === bill.title ? "" : `. ${bill.what.replace(` in ${bill.title}`, "")}`}` : bill.what, bill.reference]
    .filter(Boolean)
    .join(". ");

  async function paid() {
    const here = sheets.open;
    const wrong = await claim();
    setAsking(false);
    setProblem(wrong);
    if (!wrong) sheets.swap(here, null);
  }

  return (
    <Sheet title={`Pay ${amount}`} sub={sub} onClose={sheets.close}>
      {bill.noEnd ? <Text className="mb-2 text-app-sub text-ink-secondary">No end date</Text> : null}
      {failed ? <Problem text="The payment details could not be loaded. Close this and try again." /> : null}
      {!info && !failed ? <ActivityIndicator color="#2563eb" className="my-16" accessibilityLabel="Loading" /> : null}
      {info ? (
        info.open ? (
          <>
            <How info={info} />
            {info.qr || info.payId ? (
              <View className="mb-2.5 flex-row gap-2.5">
                {info.qr ? (
                  <Press look="plain" icon="save" label="Save QR" className="flex-1" onPress={() => savePicture(info.qr!, info.reference ?? "paynow")} />
                ) : null}
                {info.payId ? <Press look="plain" label="Copy PayNow ID" className="flex-1" onPress={copyId} /> : null}
              </View>
            ) : null}
            {problem ? <Problem text={problem} /> : null}
            <Press label="I've paid" onPress={() => setAsking(true)} />
            {info.qr ? (
              <Text className="mt-3.5 text-app-sub text-ink-secondary">
                On this phone: save the QR, open your bank app, choose Scan, then pick the saved picture.
              </Text>
            ) : null}
          </>
        ) : info.amount <= 0 ? (
          <Text className="text-app-row text-ink">
            Nothing to pay. {bill.kind === "package" ? "The lessons are ready to use once the school confirms this package." : ""}
          </Text>
        ) : (
          <Text className="text-app-row text-ink">This has changed since you opened it. Close this to see where it stands.</Text>
        )
      ) : null}
      {bill.kind === "invoice" ? (
        <LinkText label="See each lesson" className="mt-1.5" onPress={() => sheets.show({ kind: "invoice", id: bill.id })} />
      ) : null}
      {asking ? (
        <Dialog title={`Have you sent ${amount}?`} yes="Yes, I've paid" no="Not yet" busy={saving} onYes={paid} onNo={() => setAsking(false)}>
          <Text className="text-app-row text-ink">
            Press yes only after your bank app shows the transfer. The school then checks its account.
          </Text>
        </Dialog>
      ) : null}
    </Sheet>
  );
}
