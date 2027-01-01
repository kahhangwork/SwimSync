export const releases = [
  {
    role: "admin", version: "v1.5.9", date: "2027-01-01",
    title: "Test your PayNow number before families use it",
    text: "When you save a PayNow number, SwimChapter shows a test QR. Scan it with your bank app and check the account name. Bills use the new number only after you confirm it.",
    guide: "/admin/money/paynow/", link: "Add and test your PayNow number",
  },
  {
    role: "admin", version: "v1.5.2", date: "2026-12-28",
    title: "Check that the month closed",
    text: "If SwimChapter cannot confirm that a month closed, your saved invoices are still there. Check the month again. If it is open, generate for that month again. Families who already have an invoice are skipped.",
    guide: "/admin/money/monthly-invoices/", link: "Finish a month’s invoices",
  },
  {
    role: "parent", version: "v1.5.0", date: "2026-12-25",
    title: "Read how your family’s details are used",
    text: "New parents read the privacy policy before signing up. If you already have an account, you can read it again in your account, even after closing the welcome note.",
    guide: "/parent/your-account/", link: "Find the privacy policy",
  },
  {
    role: "parent", version: "v1.4.5", date: "2026-12-25",
    title: "If your PayNow picture won’t save",
    text: "If the QR code won’t save, you’ll see a message. You can try again or copy the PayNow ID when it’s shown. Check the recipient, amount and reference before sending money.",
    guide: "/parent/pay/", link: "Pay an invoice",
  },
  {
    role: "admin", version: "v1.4.3", date: "2026-12-25",
    title: "Bring back lessons after a holiday change",
    text: "You can restore a day you marked as a public holiday by mistake. Check every class first. Restoring the day affects all its holiday marks and can change what families owe.",
    guide: "/admin/lessons/holidays/", link: "Check a holiday before restoring it",
  },
  {
    role: "coach", version: "v1.4.1", date: "2026-12-24",
    title: "Find help in the coach app",
    text: "Your coach account links straight to these guides. Check how to correct a mark or record a trial without searching for a separate link.",
    guide: "/coach/mark-attendance/", link: "Check how to mark a lesson",
  },
  {
    role: "coach", version: "v1.4.0", date: "2026-12-24",
    title: "Send a progress update to your school",
    text: "You can write a short note for each child you teach about what went well and what to practise next. Your school checks the update before sharing it. If you also have permission to share directly, check the wording before you send it.",
    guide: "/coach/write-an-update/", link: "Write an update",
  },
  {
    role: "parent", version: "v1.4.0", date: "2026-12-24",
    title: "Follow your child’s progress",
    text: "Your child’s page brings together updates from the school, assessment results and changes of level. The newest entries appear first.",
    guide: "/parent/lessons/", link: "Find your child’s progress",
  },
  {
    role: "admin", version: "v1.4.0", date: "2026-12-24",
    title: "Review updates before families read them",
    text: "You can review coaches’ drafts in one place. You can edit the wording before sharing it or keep the update private. You can also set a schedule for coaches.",
    guide: "/admin/children/progress-updates/", link: "Review and share progress updates",
  },
  {
    role: "parent", version: "v1.3.0", date: "2026-12-24",
    title: "Tell the school about several missed lessons at once",
    text: "Going away? You can report several absences for one child in a single message to the school. Check the dates and the notice needed before confirming.",
    guide: "/parent/cant-make-it/", link: "Tell the school your child can’t come",
  },
  {
    role: "coach", version: "v1.2.18", date: "2026-12-24",
    title: "See which lessons still need a mark",
    text: "Your daily list shows lessons that still need attention, including ones from earlier days. The weekly view lets you check a different day.",
    guide: "/coach/your-week/", link: "Check your week",
  },
  {
    role: "admin", version: "v1.2.16", date: "2026-12-23",
    title: "Set a missing class price before billing",
    text: "A class with lessons to bill at S$0 can hold up invoices for the whole school. Ask someone who can edit prices to set the correct price from the first affected lesson, then try again.",
    guide: "/admin/set-up/price-or-coach-change/", link: "Change a class price",
  },
  {
    role: "admin", version: "v1.2.15", date: "2026-12-23",
    title: "See how much of a month’s invoices is unpaid",
    text: "For each closed month, the accounting report separates invoice payments received from the amount still outstanding.",
    guide: "/admin/money/accounting/", link: "Read the monthly figures",
  },
];

export const newsFor = role => releases.filter(entry => entry.role === role);
