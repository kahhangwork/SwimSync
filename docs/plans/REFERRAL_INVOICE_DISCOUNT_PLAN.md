# Referral discount on a monthly invoice

2026-12-24 · Approved by the user. **Built 2026-12-25 on the branch `feat/absence-charging`, not shipped.** Status in [plan index](README.md). It ships after [absence charging](WAVE17_B2_ABSENCE_CHARGES_PLAN.md) is live, because both change the same functions.

Friends "who joined with a code" means families who typed a parent's referral code. Joining with the school's own code never counts.

## What the user decided on 2026-12-24
- If the discount is bigger than the invoice, the invoice becomes S$0 and the rest is lost.
- A friend gets one discount in total, on whichever bill comes first, package or invoice.
- The referrer earns theirs when the school confirms the friend's first payment above S$0.
- The referrer can use theirs on a monthly invoice, unless the family has package lessons left. Then it waits for their next package.
- A credit note gives back what the family paid for that lesson, not its full price.
- The discount covers attended lessons only. Paid trials and lessons missed without notice stay full price and don't use it up.

## Riskiest parts first
1. **Changing invoices for schools that don't use this.** It ships switched off. The same test month must give identical invoices before and after.
2. **Using one discount twice**, on a package and an invoice at the same moment. Lock the reward while it is used, and test two people at once.
3. **Giving back too much credit.** Save each lesson's share of the discount on the invoice, to the cent. The shares must add up exactly.

## Release 1: it works, still switched off
1. Database: the discount on each invoice, each lesson's share, and which invoice used or earned a reward.
2. Work it out in `create_invoice_with_items`, in the same save as the invoice. Take off the discount first, then any credit, then add old debt. An issued invoice never changes afterwards.
3. Use the oldest reward first, one per invoice. If an unpaid package offer already holds the reward, the invoice stays full price.
4. Move "the referrer earns a reward" into one shared function, used by package payments and invoice payments. Keep the same-household check.
   - ⚠ The reward email allows only Packages edit today. An admin with only Billing edit can confirm an invoice, so the email must allow them too.
5. Change the shared credit function from the absence plan to give the lesson price less its share.
6. Show a "Referral discount" line on the invoice, its email, the parent app and Billing. Accounting needs the line too, or its sums won't add up. The PayNow and reminder amounts already use the final total, so I only test them.

## Release 2: switch it on
7. Settings → Referral programme: "Also discount monthly invoices", with its own amount. Changing either needs both Billing edit and Packages edit.
8. The Referrals page shows which invoice used each reward.
9. Fix "Your first package is discounted!" in its two places. It must be true for that school, including when referrals are off. This closes that backlog item.
10. Update the guides.

## Also decided on 2026-12-24
- Monthly invoices get their own discount amount. S$50 off a S$400 package may be too much off a S$140 month.
- When a school switches this on, friends who joined with a referral code and haven't used their discount get it on their next invoice, even if it isn't their first. Families who joined without a code never do.
- A reward counts if it was still valid on the last day of the month being billed. Generating late never costs a family their reward.

## Undo
Switch it off, which stops new discounts. ⚠ Never go back to the old database functions once a discounted invoice exists, or a credit note would give back too much.

## Before a school switches it on
- [ ] With it off, invoices, credit notes and accounting are identical.
- [ ] Tested: a discount smaller than, equal to and bigger than the invoice. Shares add up in every case.
- [ ] Tested: only trials, only charged misses, a mix, and a family with package lessons left.
- [ ] Tested: credit for one lesson, for every lesson, and a credit note that is reversed.
- [ ] A S$0 invoice or "I've paid" never earns a reward. A second payment never earns another.
- [ ] One example month, worked out by hand with the user, matches the app.

## How this and charged misses affect each other
- **A charged miss is never discounted.** It stays full price, so undoing it gives back the full charge.
- **An invoice with only charged misses or trials** leaves the friend's discount for later, and paying it earns the referrer nothing.
- **A miss that uses a package lesson** has nothing to do with the discount. A returned lesson is worth a full lesson, even from a discounted package.
- **Present corrected to a charged miss after invoicing:** no credit note, and the invoice keeps its discount.
- **A charged miss corrected to Present after invoicing:** the amount stays the same, with no late discount.
- **Both change the same places:** writing the invoice, making credit notes, the invoice screens and the pay page. So they never run at the same time.
