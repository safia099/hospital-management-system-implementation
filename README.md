# MediCare · Shared clinic

SE282 Assignment 03 · Part B. The application uses Vite, JavaScript, Supabase Auth and PostgreSQL. Use fictional data only. The GitHub Pages prototype is a separate project.

## Existing installation

The upgrade is designed for the original medicare-hms project and the owner of its first Demo Patient record. Run the downloaded prepare.mjs from the clean implementation repository. It checks the Git remote and original migration, installs temporary test dependencies, executes JavaScript tests and both SQL migrations in an in-memory PostgreSQL instance with simulated Auth identities, and builds the UI before copying changed source files. It preserves .env.local, the original SQL file, the lockfile and CLI configuration.

Check the linked target and pending migration in VS Code PowerShell.

```powershell
npx.cmd supabase projects list
npx.cmd supabase db push --linked --dry-run
```

Only proceed on medicare-hms (vjrlcftskmkiduvojxfz) with 20261224000200_shared_clinic.sql as the only pending file. The migration changes access for the whole application. No existing records are deleted. The old direct-table client, including clinic-demo.mjs, will no longer have access. Records belonging to other old private workspaces stay in PostgreSQL but are not shown in this clinic.

```powershell
npx.cmd supabase db push --linked
npx.cmd supabase migration list --linked
npm.cmd run dev
```

Open the local address printed by Vite. Use the confirmed application account. Never put private keys, CLI tokens or passwords in VITE_ variables. Disable the previously disclosed legacy keys in Supabase settings and change any reused password before using the project. The existing .env.local should contain the project URL and publishable key only.

## Demonstrate a visit

1. Sign in as the original owner. On Overview, select Set up demo and confirm. This one-time option appears only when there are no doctors or staff. If you already have staff, create any missing records manually. Add a doctor first, then a nurse assigned to that doctor and a receptionist under Team.
2. Select Preview role → Patient → Demo Patient. Find a doctor, select Dr. Ahmed Khan and book a slot for tomorrow. Use My visits to reschedule. Notice the reference stays the same. Refresh to confirm persistence.
3. Return to admin. Preview Receptionist and select Check in. Preview the assigned Nurse and select Mark ready. Preview the Doctor and choose Complete visit. Return to Patient → My visits to see Completed.
4. Preview Doctor → Availability. Block a free time, switch to Patient and verify it is missing, then reopen it as Doctor. Activity shows booking events and reminders for the next 24 hours.
5. Create a second visit, cancel it and check the slot is free again. Admin or reception can permanently delete the test visit. Linked doctors and patients cannot be deleted while visits still reference them. Test deletions with separate disposable records.
6. Admin preview is a real write to this demo database. Refreshing the browser returns the owner to the administrator view. Preview does not create separate login credentials.

## Separate accounts

Use Create account with an accessible email, verify it, and sign in. A new patient can register themselves. Existing patients and staff should stay at the setup screen until the administrator selects Link account on the correct record and enters the confirmed email. Check the person's identity before linking. Each account has one role. Refresh after linking. Unlink before deleting a linked record. Unlinking removes clinic access, while the Supabase Auth account remains. No automatic invitations are sent.

For confirmation and password recovery, configure the Supabase Auth URL allowlist for the actual Vite origin and reset URL including ?reset=1, and any deployed origin. Supabase's default email service may restrict recipients to organization members. Configure SMTP for external recipients. Sign-in and role preview work without extra invitations.

## Scope and permissions

| Role | Controls |
|---|---|
| Administrator | Patient and doctor CRUD, team management, account links, bookings, activity and role preview |
| Receptionist | Patient registration and edits, booking desk and check-in |
| Doctor | Own schedule, time blocks and visit completion |
| Nurse | Assigned doctor's active queue and preparation status |
| Patient | Own profile, doctor search, available dates, booking, rescheduling, cancellation and history |

The original login UUID is bound as the administrator in the second migration. A different Supabase project requires a corresponding confirmed owner and updated test fixture. Do not delete the owner account. Clinic hours are daily 09:00–17:00 Pakistan time, with 30-minute slots and the last start at 16:30. Check-in and consultation actions are allowed in advance for classroom demonstration. Refresh to see other users' changes. In-app notifications are computed on load. No external appointment emails, SMS, payments, or clinical records are included.

The browser calls public.clinic_action. Its private function checks the authenticated UUID and scopes every operation. Only the administrator can preview a different role. Public table access is revoked for the browser roles and RLS remains on. New staff, links, availability blocks and activity live in clinic_private. Doctor and patient slot conflicts are checked by database indexes and writes serialize on the single clinic settings row. This is an educational demo, not a production medical system.

## Tests and Git

```powershell
npm.cmd test
npm.cmd run build
git status --short
git add supabase/migrations/20261224000200_shared_clinic.sql check-database.mjs
git commit -m "Add shared clinic permissions, scheduling and database workflow tests"
git add app.js index.html clinic.css rules.js tests.js README.md
git commit -m "Connect five role dashboards and visit handoffs to Supabase"
git push origin main
```

For a repeat database test, install the optional development dependency with npm.cmd install --no-save --package-lock=false @electric-sql/pglite@0.3 then run node check-database.mjs. The in-memory test uses fake Auth users. It cannot verify hosted Supabase settings. Test a separate non-admin login against the live project before submission.
