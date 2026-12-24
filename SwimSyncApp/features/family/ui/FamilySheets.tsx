import React from "react";
import type { Family } from "../types";
import type { Sheets } from "../domain/useSheets";
import type { Absence } from "../domain/useAbsence";
import type { useBuy } from "../domain/useBuy";
import { schoolOf } from "../domain/family";
import { BuySheet } from "./sheets/BuySheet";
import { CantSheet } from "./sheets/CantSheet";
import { ContactSheet } from "./sheets/ContactSheet";
import { InviteSheet } from "./sheets/InviteSheet";
import { InvoiceSheet } from "./sheets/InvoiceSheet";
import { LessonSheet } from "./sheets/LessonSheet";
import { PaidPackageSheet, UsedSheet } from "./sheets/PackageSheets";
import { PastSheet } from "./sheets/PastSheet";
import { PaySheet } from "./sheets/PaySheet";

export function FamilySheets(p: {
  family: Family;
  sheets: Sheets;
  absence: Absence;
  buy: ReturnType<typeof useBuy>;
  reload: () => Promise<unknown>;
}) {
  const { family: f, sheets, absence, buy, reload } = p;
  const s = sheets.open;
  if (!s) return null;
  const named = (id: string) => (f.schools.length > 1 ? (schoolOf(f, id)?.name ?? null) : null);
  switch (s.kind) {
    case "lesson": {
      const lesson = f.upcoming.find((l) => l.key === s.key);
      return lesson ? <LessonSheet family={f} lesson={lesson} sheets={sheets} absence={absence} /> : null;
    }
    case "past": {
      const lesson = f.past.find((l) => l.key === s.key);
      return lesson ? <PastSheet family={f} lesson={lesson} sheets={sheets} /> : null;
    }
    case "cant": {
      const child = f.children.find((c) => c.id === s.childId);
      return child ? <CantSheet key={`${s.childId}:${s.ticked}`} family={f} child={child} ticked={s.ticked} sheets={sheets} absence={absence} /> : null;
    }
    case "contact":
      return <ContactSheet schools={f.schools.filter((x) => (s.schoolId === null ? x.active || x.credit > 0 : x.id === s.schoolId))} onClose={sheets.close} />;
    case "pay": {
      const bill = f.bills.find((b) => b.kind === s.bill && b.id === s.id);
      return bill ? <PaySheet key={bill.id} bill={bill} sheets={sheets} reload={reload} /> : null;
    }
    case "invoice": {
      const invoice = f.invoices.find((i) => i.id === s.id);
      return invoice ? <InvoiceSheet invoice={invoice} school={named(invoice.schoolId)} onClose={sheets.close} /> : null;
    }
    case "package": {
      const payment = f.payments.find((x) => x.key === s.id);
      return payment ? <PaidPackageSheet family={f} payment={payment} onClose={sheets.close} /> : null;
    }
    case "used": {
      const pack = f.packs.find((k) => k.id === s.id);
      return pack ? <UsedSheet pack={pack} school={named(pack.schoolId)} onClose={sheets.close} /> : null;
    }
    case "buy": {
      const product = f.products.find((x) => x.id === s.id);
      return product ? <BuySheet key={product.id} family={f} product={product} sheets={sheets} buy={buy} /> : null;
    }
    case "invite": {
      const school = f.schools.find((x) => x.id === s.schoolId);
      return school ? <InviteSheet school={school} onClose={sheets.close} /> : null;
    }
  }
}
