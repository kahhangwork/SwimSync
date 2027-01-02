<img src="SwimChapterApp/assets/icon.png" alt="SwimChapter logo" width="80">

# SwimChapter

Attendance and billing for swim schools and private swimming coaches in Singapore.

Coaches mark attendance at the pool. SwimChapter turns the lessons that actually happened into
monthly invoices, and parents pay by PayNow.

**[Open the app](https://app.swimchapter.com)** · **[Admin panel](https://admin.swimchapter.com)**

<!-- Screenshots go here: parent invoice, coach attendance, admin invoices. Use seed data only, never real families. -->

## What it does

- **Attendance:** coaches mark each lesson from their phone, including trials and make-up classes.
- **Invoicing:** families who pay as they go get one monthly invoice per business, covering all their children there. Prepaid packages draw down instead.
- **PayNow:** parents scan a QR code that pays the business directly.
- **Corrections:** if a lesson already invoiced turns out not to be billable, a credit note comes off the next invoice. The original invoice stays as it was.
- **Running a school:** prepaid lesson packages, coach wages, swimming levels and a calendar.

## Who uses it

| Role | Where | What they do |
|---|---|---|
| Parent | App | Adds children, sees attendance, pays invoices |
| Coach | App | Marks attendance, sees their classes and their own pay |
| Business admin | Admin panel | Runs classes, students, billing, payments and staff |

One installation serves many businesses, each seeing only its own data. A private coach is simply
a business of one. A separate platform admin role handles support across businesses.

## How it's built

| Piece | Path | Stack |
|---|---|---|
| App (parent + coach) | `SwimChapterApp/` | Expo / React Native, also exported as a web app |
| Admin panel | `SwimChapterAdmin/` | Next.js |
| Backend | `supabase/` | Supabase: Postgres, Auth, Storage, Edge Functions |

- **Data isolation lives in the database.** Postgres row-level security separates businesses and families.
- **Billing refuses to guess.** A month with unmarked attendance cannot be invoiced, and there is no override.
- **The money path is tested.** Database, billing engine and both apps have their own suites, run in CI on every push to `main`.

More on the reasoning: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Run it locally

You need Docker, Node.js, Deno and the Supabase CLI. Set up the `.env` files first:
[LOCAL_DEV_GUIDE.md](LOCAL_DEV_GUIDE.md) covers those, the seed logins and the test flows.

```bash
supabase start           # local backend
scripts/db-reset.sh      # migrations + seed data; wipes the local database

# then one terminal each, from the repo root
supabase functions serve generate-invoices --env-file supabase/functions/.env --no-verify-jwt
cd SwimChapterAdmin && npm install && npm run dev      # localhost:3000
cd SwimChapterApp && npm install && npx expo start     # press w for web
```

Tests, each from the repo root:

```bash
supabase test db                               # database
supabase/functions/generate-invoices/test.sh   # billing engine: run it twice, both must pass
(cd SwimChapterAdmin && npm test)                 # admin panel
(cd SwimChapterApp && npm test)                   # app
```

## Working on the code

[HANDOVER.md](HANDOVER.md) has the current state and points to everything else.
[PRD.md](PRD.md) describes what the product does, and [docs/README.md](docs/README.md) explains how the
documents are organised.
