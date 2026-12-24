# MediCare · SE282 Part B

Run this folder separately from the GitHub Pages prototype. The app uses Vite, Supabase Auth, the Supabase JavaScript client and PostgreSQL. Each signed-in user has a private demo workspace. This version does not implement shared staff permissions or the five simulated identities from Part A. Use fictional records only.

## 1. Start in VS Code PowerShell

This is a standalone repository called hospital-management-system-implementation. Extract the archive to a new folder outside the prototype. Open the new folder in VS Code. If you already initialized Git and created the repository, skip the following block.

```powershell
git init -b main
git add README.md .gitignore .env.example
git commit -m "Document Part B setup and exclude local credentials"
gh auth status
gh repo create safia099/hospital-management-system-implementation --private --source=. --remote=origin --push
```

From the new repository root, run:

```powershell
node --version
npm.cmd install
npm.cmd test
npm.cmd run build
npx.cmd supabase --version
npx.cmd supabase init
npx.cmd supabase login
npx.cmd supabase projects list
```

Use current Node LTS (22.12+). Run init only once. The migration is already in supabase/migrations. Browser authorization for the CLI is separate from logging into the app.

## 2. Choose the database

Use a new empty project for the assignment. If needed, create one at https://supabase.com/dashboard/new and wait for it to finish provisioning. Store your database password privately. Return to the terminal, list projects again and copy the intended reference ID.

```powershell
npx.cmd supabase projects list
$ref = Read-Host "Paste your assignment project reference ID"
npx.cmd supabase link --project-ref $ref
npx.cmd supabase db push --dry-run
```

Check the project name and the migration list. If the target is wrong, stop and link the correct project. If only 20261224000100_clinic.sql is pending on the intended project, run:

```powershell
npx.cmd supabase db push
npx.cmd supabase migration list
```

Confirm the migration appears in the remote column. No local database or Docker is needed for this hosted workflow.

## 3. Configure the web application

In the Supabase dashboard, copy the Project URL and publishable key from Connect or project API settings. Under Authentication → Users, add an email/password demo user with email confirmed. Keep that password private. This user signs in to the app.

```powershell
Copy-Item .env.example .env.local
code .env.local
```

Replace both placeholder values. Use a publishable key beginning with sb_publishable_. Never put a secret key, service role key, database password or CLI token in VITE_ variables. Vite exposes these variables to the browser. Save the file.

```powershell
npm.cmd run dev
```

Open the Local address printed by Vite. Live Server is for Part A. Restart Vite after environment changes. Use Ctrl+C to stop the server.

## 4. Verify real CRUD before the viva

1. Sign in as a demo user. Create Demo Patient with phone 03000000000. Try a short phone number and check validation. Edit the name and refresh.
2. Add Dr. Sample with specialty Cardiology. Change the specialty and search for it.
3. Book a future visit for tomorrow at 09:00 PKT. Reload and confirm that the same reference is still visible. Check the three tables in Supabase Table Editor.
4. Attempt a second booking for the same doctor and time. The slot should be unavailable. Reschedule to 09:30. The original time should reappear.
5. Try deleting the linked doctor. PostgreSQL should reject the deletion. Cancel the appointment and check that it stays in history while the slot becomes available.
6. Sign out. If you create a second test account, it should see none of the first account's records.
7. Sign back in as the first account. Delete the test appointment, then delete the doctor and patient. Verify the changes after reload. Cancellation updates status. Delete permanently removes a row.

Clinic hours are a demo assumption of 09:00–17:00 Pakistan time every day, with 30-minute visits. The last slot starts at 16:30. The app uses database constraints to handle simultaneous bookings. Refresh to see changes from another tab.

## 5. Version control

From the implementation repository after initialization, use a second terminal in the same directory or stop Vite first.

```powershell
git remote -v
git branch --show-current
git status --short
git add .gitignore package.json package-lock.json .env.example supabase
git diff --cached --name-only
```

Verify origin points to safia099/hospital-management-system-implementation, the branch is main and no credentials or temporary files are staged. Then run:

```powershell
git commit -m "Add Supabase schema, ownership policies and slot constraints"
git add index.html app.js artwork.js base.css clinic.css rules.js tests.js README.md
git commit -m "Connect patient, doctor and appointment screens to Supabase"
git push -u origin main
```

The separate Part A repository stays unchanged. Invite your team and instructor to this private repository before submission.
