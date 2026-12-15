
export type MyPayout = {
  id: string;
  period_month: string;
  gross_amount: number;
  status: "draft" | "paid";
};
