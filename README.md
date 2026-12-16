# Mini SAT

Host a shared bank of SAT Hard practice questions for your students. Each 30-minute test has eight Reading and Writing questions and eight Math questions. Students can resume a timed test, review explanations after submission, and see their own history. The administrator can publish questions and see usernames, progress and scores.

**A new installation starts empty.** Bring your own paired PDF exports. This repository contains no question bank, answer files, student records, passwords or PDFs. Only upload material you have permission to share with every student who can register. Anyone who can reach the site can create a student account.

The app uses React, esbuild and PDF.js in the browser, a Node.js HTTP server, and SQLite with a private directory for uploaded files. It runs at `/minisat`. It needs no external login service, email service or API key.

## Run locally

Use Node.js 22.13+ or 24 LTS, npm, Git and a modern browser. Run these commands from a private terminal.

```sh
git clone https://github.com/eugenelin89/minisat.git
cd minisat
npm ci
npm run build
npm test
node ops/admin.mjs init
npm start
```

1. Open the **one-time setup link** printed by `init` after the server starts. It expires in 30 minutes. If it expires before activation, run the same command again in a second terminal.
2. Choose a username of 3–32 letters, digits, periods, hyphens or underscores. Choose a password of 12–128 characters. This activates the sole admin account. The public **Create an account** button always creates a student.
3. Visit [the local site](http://127.0.0.1:5187/minisat) for subsequent visits. Use that exact host so the browser origin matches. You should see zero questions and the **Upload questions** action.

Run commands from the project root. Local mode listens only on `127.0.0.1`. To change the defaults, export `PORT` and/or `MINISAT_DATA` **before** running both the admin command and the server. Local data defaults to `./local-data/`. Keep that directory when restarting. The automated tests run in isolated temporary directories with generated metadata.

## Import your own questions

### 1. Export matching pairs

1. Sign in to the [College Board Student Question Bank](https://mypractice.collegeboard.org/questionbank/search). Choose **SAT**, then **Reading and Writing**. Select the desired domains, search, and filter to **Hard**.
2. Select at least eight distinct questions for your first test. Export a PDF **without answers** with the question headers enabled.
3. Keep the same selection. Export a second PDF **with answers and explanations**, again with headers. Keep both copies together. The importer reads the question IDs, section, difficulty, page ranges and correct answers from the printed text.
4. Repeat for **Math**. To start one test you need eight distinct questions in each section. This normally gives you four PDFs. Store exports outside the repository.

### 2. Review and publish

1. Sign in as the admin. Open **Admin → Upload questions → Choose PDFs**.
2. Select both PDFs for each pair in the same file picker. You can send both sections together or publish one complete pair at a time. The limits per batch are 16 PDFs, 32 MB per file and 1,000 new questions.
3. Check the preview counts for each section, duplicates and additional tests. File analysis happens in the browser. Cancel by leaving the tab before publishing, or use **Choose different PDFs**.
4. Choose **Publish … to all students**. Wait for the success message. Open **Question bank** to verify the total and preview the pages. With eight new questions per section on a fresh installation, you should see 16 questions and one test.
5. Add more pairs whenever needed. Matching IDs already in the bank are skipped. Additional questions remain available for preview until there are eight of each section to form another test. Publishing appends to the shared bank and preserves prior test numbers and scores.

If a batch is rejected, re-export both copies with headers, selectable text, the same selection and the Hard filter. Scans, password-protected PDFs, other exams and incomplete pairs cannot be imported reliably. If a file exceeds the limit, export a smaller selection in both formats. Students can refresh their practice plan after publication.

## Accounts and recovery

- **Change a known password** using **Change password** next to **Sign out**. Supply the current password and enter the new one twice. This keeps the current browser signed in, signs out other sessions and cancels pending reset links.
- **Student forgot a password**. Verify the student's identity, then expand their row under **Admin → Students**. Choose **Reset password → Create private link**. Share it privately with that student. They enter their existing username and a new password.
- **Admin forgot a password**. In a private terminal with access to the installation, run `node ops/admin.mjs recover` for local mode. For the Linux service below use the production command shown under **Operate the service**. The command prints the existing username and a private reset link. Open the link, enter that username and choose a new password. The `check` command verifies availability without issuing a link.

Links expire after 30 minutes and work once. A new link replaces the previous one for the same account. Issuing a recovery link leaves the current password in place until the link is redeemed. Keep the entire link private, including the part after `#`. Recovery requires server access if you are the admin.

## Install on a Linux server

The supplied example assumes a Debian-style host with systemd, Nginx running as `www-data`, an existing HTTPS virtual host and a supported Node at `/usr/bin/node`. Use a dedicated hostname when practical. The app is mounted at `/minisat` on the configured origin. Local and production accounts and data are separate.

### Install the runtime

Clone, install, build and test as above. Skip the local `init` and `npm start` steps. From that clean checkout on the server, replace `https://practice.example.org` below with your actual HTTPS origin. Omit the path and trailing slash.

```sh
/usr/bin/node --version
sudo useradd --system --user-group --home-dir /var/lib/minisat --no-create-home --shell /usr/sbin/nologin minisat
sudo install -d -o root -g minisat -m 0750 /opt/minisat /opt/minisat/current
sudo install -d -o minisat -g minisat -m 0700 /var/lib/minisat
app=/opt/minisat/current
sudo install -d "$app/app" "$app/ops"
sudo cp server.mjs settings.mjs auth.mjs bank.mjs practice.mjs database.mjs package.json "$app/"
sudo cp app/metadata.js "$app/app/"
sudo cp ops/admin.mjs "$app/ops/"
sudo cp -R dist "$app/"
printf '%s\n' 'https://practice.example.org' | sudo tee "$app/origin.txt" >/dev/null
sudo chown -R root:minisat "$app"
sudo chmod -R u=rwX,g=rX,o= "$app"
sudo install -m 0644 ops/minisat.socket ops/minisat.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now minisat.socket minisat.service
```

### Route HTTPS and activate the admin

Copy the location block in [ops/nginx.conf.example](ops/nginx.conf.example) into the HTTPS `server` block for your origin, before any competing regex location. The example sends requests to a private Unix socket and sets a 32 MB upload limit. Only the app should serve uploaded documents. Never expose the checkout, the data directory or admin tools as a static web root.

```sh
sudo nginx -t && sudo systemctl reload nginx
sudo -u minisat /usr/bin/node /opt/minisat/current/ops/admin.mjs init --production
```

Open the printed HTTPS link privately and activate your admin account. Sign in, import your own pairs, and test the student view with a separate browser profile. Share only the public URL ending in `/minisat` with students.

### Operate the service

```sh
# Read-only check for an activated admin
sudo -u minisat /usr/bin/node /opt/minisat/current/ops/admin.mjs check --production
# Issue a private link only when the admin needs a new password
sudo -u minisat /usr/bin/node /opt/minisat/current/ops/admin.mjs recover --production
```

Back up the **entire** private data directory, including SQLite, its journal files, the `files/` directory and any private legacy catalog. For a straightforward consistent backup, stop the socket and service together during a maintenance window, copy the data to protected storage, then start both again. Keep the same data directory across app upgrades. Build updates in a clean checkout, test them, then replace the runtime files while retaining your configured `origin.txt`.

A blank bank after a move usually means the service is reading a different data directory. Check `systemctl status minisat.service minisat.socket` and `journalctl -u minisat.service`. A sign-in origin mismatch usually means the public HTTPS origin differs from `origin.txt`.

---

Mini SAT is independent of College Board. SAT is a registered trademark of College Board. Scores are practice results out of 16.
