# Mini SAT

**[Try the reference implementation](https://asymmetri.co/minisat)** · [Student REST API](docs/student-api.md) · [OpenAPI specification](docs/openapi.yaml)

Host a shared bank of SAT Hard practice questions for your students. Each 30-minute test has eight Reading and Writing questions and eight Math questions. Students can resume a timed test, review explanations after submission, and see their own history. The administrator can publish questions and see usernames, progress and scores.

**Taking a break?** Choose **Pause** next to the timer or on the practice plan. Wait for confirmation before leaving. The test hides its questions and saves your answers, flags, current question and remaining time. Choose **Resume session** on any device to continue. Closing the page without pausing leaves the timer running. Only working time counts toward the 30 minutes.

**A new installation starts empty.** Bring your own Markdown files. This repository contains no question bank, answer files, student records, passwords or PDFs. Only upload material you have permission to share with every student who can register. Anyone who can reach the site can create a student account.

**Starting with a downloaded PDF?** See [Convert a PDF to Mini SAT Markdown](docs/markdown-import.md) for a step-by-step walkthrough, a [batch conversion prompt](docs/markdown-import.md#convert-a-batch-with-a-pdf-assistant) and a [check against the PDF answer key](docs/markdown-import.md#check-a-batch-locally).

The app uses React, markdown-it and KaTeX in the browser. esbuild bundles the client. A Node.js HTTP server stores questions and practice records in SQLite. PDF.js remains available to read questions from older installations. It runs at `/minisat`. It needs no external login service, email service or API key.

## Connect an iPhone or iPad

Mini Study starts with an empty server address. The [reference page](https://asymmetri.co/ministudy) is available at `/ministudy`, with help and privacy at `/ministudy/support` and `/ministudy/privacy`. Its QR uses the separate student URL `/ministudy/api/v1/`. Both paths use one service, the same sign-ins and the same bank, attempts and scores. The new path exposes no browser session or administration API. Both website addresses can also be entered directly in the app. It checks the standard API path below the entered site before asking for confirmation.

For the original site, choose **Connect App** at the website before signing in or from a student or admin session. The public page at `/minisat/connect` reads the public API address from discovery. It encodes just that URL in a QR code in the browser. No session, login or private data is included. No external QR service is contacted. Copy URL provides a manual alternative. Download QR Code saves a PNG that can be saved to Photos on the same device.

In Mini Study, scan the code, import the image from Photos or enter the full HTTPS API base URL manually. Check the host and path before confirming, then use a student account from that server. The app and website share progress, test deadlines and history. Managing accounts and publishing questions remain web administrator tasks. See [the v1 contract](docs/student-api.md) for authentication, session expiry and synchronization.

Public `/minisat/support` and `/minisat/privacy` pages are served by the same process. Self-hosters should review the operator details, retention practices and contact information in `app/public-page.jsx` before publishing.

## Optional isolated practice demo

The [demo](https://asymmetri.co/ministudy/demo) uses the same student software with its own OS user, socket and database. Its QR code points to `/ministudy/demo/api/v1/`. Only the demo process serves that prefix. It exposes no web login, question import or administration endpoint. Use a distinct demo account. Accounts, sessions and scores stay separate from the main site.

To install the optional instance on a systemd host, build the project as usual and put the runtime modules, `app/markdown.js`, `app/metadata.js`, `ops/demo.mjs`, `package.json` and built demo assets under `/opt/ministudy-demo`. Keep the HTTPS origin in `origin.txt` there. Supply a root-only `practice.md` containing exactly eight original items per section, including answers and explanations. Both files stay out of Git. The service loads this file via systemd credentials. On restart it verifies the same catalog and keeps the existing demo accounts. It stops on a mismatch.

Install the demo socket and service from `ops`. Enable and start just `ministudy-demo.socket`. Test discovery through `/run/ministudy-demo.sock` before adding the location from `ops/nginx-demo.conf.example` ahead of the general location. Match the site's trusted client IP configuration. Validate and gracefully reload Nginx. Verify that the demo QR and returned API path both include `/demo/`. To roll back, remove only that location, test and reload Nginx, then stop the demo units and disable the demo socket. Preserve the separate demo state directory for recovery. The original service needs no restart.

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
2. Choose a username of 3–32 letters, digits, periods, hyphens or underscores. Enter a password of 12–128 characters twice. This activates the sole admin account. The public **Create an account** button always creates a student.
3. Visit [the local site](http://127.0.0.1:5187/minisat) for subsequent visits. Use that exact host so the browser origin matches. You should see zero questions and the **Upload questions** action.

Run commands from the project root. Local mode listens only on `127.0.0.1`. To change the defaults, export `PORT` and/or `MINISAT_DATA` **before** running both the admin command and the server. Local data defaults to `./local-data/`. Keep that directory when restarting. The automated tests run in isolated temporary directories with generated metadata.

## Import your own questions

Start with the PDF **with answers and explanations**. The admin uploader accepts Markdown. Conversion happens before upload.

1. Follow the [PDF conversion guide](docs/markdown-import.md#from-pdf-to-markdown) to transfer each prompt, answer and rationale. Leave out the printed question IDs.
2. Save one complete `.md` file per batch or one per question using the [format below](#prepare-markdown-files). You only need the version that includes solutions.
3. [Publish as the admin](#publish-as-the-admin) after checking the keys, equations and figures against the PDF.

### Prepare Markdown files

Save your Hard questions as UTF-8 `.md` files outside the checkout. Each file can contain one question or a batch. Repeat the following structure for each question, with a blank line between paragraphs. Replace the placeholders with your own material.

```md
### Reading and Writing 1

[Passage and question]

A. [Choice]

B. [Choice]

C. [Choice]

D. [Choice]

**Answer** B

**Explanation**

[Explain the correct choice.]

### Math 1

[Numeric question]

**Answer** 0.5, 1/2

**Explanation**

[Show the steps.]
```

- Use a numbered heading with exactly one of the two section names shown above. Numbers help you organize the files and may restart in each file. Omit question IDs.
- Use uppercase A, B, C or D for multiple choice. For Math you can also give a number, decimal or fraction. Separate accepted numeric answers with commas. Keep the key on the same line as `**Answer**`.
- Include the answer and explanation with every question. If you also have a matching question-only copy, you may select both together. The complete copy is sufficient on its own.
- Use Markdown tables, emphasis and inline math such as `$x^2$`. Embed diagrams as PNGs using `![Description](data:image/png;base64,BASE64_DATA)` with the actual image data. External images are disabled. Check rendering in Preview.
- The app treats all uploads as Hard. See [format rules and common mistakes](docs/markdown-import.md#markdown-format) for more on answer keys, formulas and images.

### Publish as the admin

1. Choose **Admin → Upload questions → Choose Markdown files** and select any number of `.md` files together. Only the admin can publish.
2. Check the totals by section, duplicates and new tests. The importer matches questions by section and prompt, including the choices. Changing only the heading number has no effect. Existing matches are skipped, so this workflow cannot overwrite answers to previously published questions.
3. Choose **Publish … to all students** and wait for the confirmation. Check **Question bank → Preview questions**. Students can refresh their practice plan to see new questions. They can view explanations for their own submitted tests.
4. Each group of eight Reading and Writing and eight Math questions adds a timed test. Extra questions stay in Preview and count toward the next test. Adding questions preserves existing test numbers and scores.

There is no fixed question count limit. The browser processes the selection in memory and publishes in groups based on byte size. Each question must fit in 12 MiB including embedded images and JSON encoding. Compress oversized figures or split a very large selection across uploads if your device runs low on memory. If a transfer stops, select the same files again to skip groups already published.

## Accounts and recovery

- **Register** with a username and matching passwords. Save the recovery code and username privately. Existing students can choose **Account → Get a recovery code** and enter their current password. A new code replaces the old one and cancels pending reset links.
- **Recover access** through **Sign in → Forgot your password?** Enter your username, saved code and new password twice. Save the replacement code. Each code works once and stays valid until used or replaced.
- **Change a username or password** under **Account**. Enter your current password and confirm a new password twice when changing it. Your scores stay with you. Save the new code. Other sessions, older codes and pending links stop working. A former username becomes available after a rename. Admins use **Change password** next to **Sign out**.
- **Student lost the recovery code and password**. Verify the student's identity, then expand their row under **Admin → Students**. Choose **Reset password → Create private link**. Share it privately with that student. They enter their existing username and a new password twice.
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
sudo install -d "$app/app" "$app/ops" "$app/docs"
sudo cp server.mjs student-api.mjs settings.mjs auth.mjs bank.mjs markdown-bank.mjs practice.mjs database.mjs package.json "$app/"
sudo cp docs/openapi.yaml "$app/docs/"
sudo cp app/metadata.js app/markdown.js "$app/app/"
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

Copy the location block in [ops/nginx.conf.example](ops/nginx.conf.example) into the HTTPS `server` block for your origin, before any competing regex location. The example sends requests to a private Unix socket and sets a 32 MB limit per HTTP request. Only the app should serve uploaded documents. Never expose the checkout, the data directory or admin tools as a static web root.

```sh
sudo nginx -t && sudo systemctl reload nginx
sudo -u minisat /usr/bin/node /opt/minisat/current/ops/admin.mjs init --production
```

Open the printed HTTPS link privately and activate your admin account. Sign in, import your own Markdown files, and test the student view with a separate browser profile. Share only the public URL ending in `/minisat` with students.

### Operate the service

Discovery at `GET /minisat/api/v1/` returns `apiBaseURL` using the configured HTTPS origin plus `/minisat/api/v1/`. Forwarded request headers cannot change the QR code. If a reverse proxy exposes the same API at a different public path, set `MINISAT_PUBLIC_API_URL` in the service environment to the full HTTPS base address, including that path. This changes the advertised address only. The proxy still needs to route the requests, preserve Authorization and allow a DELETE body. Use a trusted certificate and a URL without credentials, query or fragment. Test discovery without a session and verify the QR on another device before sharing.

For the 1.2 update, add `ministudy` alongside `minisat` in the proxy location as shown in the Nginx example. Retain any existing header restrictions. Check Nginx syntax before a graceful reload. Then run `npm ci`, `npm run build` and `npm test` in a clean checkout. Stage the same runtime files listed above, retaining the current origin and private data directory. Check the new build on a disposable data directory first. Keep the previous runtime for rollback, swap directories on the same filesystem and restart only `minisat.service` with its socket active. Check the website, Connect App, support, privacy, discovery and OpenAPI. If checks fail, restore the previous directory and restart the service. No new database migration or student enrollment step is needed for this update. Earlier clients can ignore the new discovery field. The new student deletion route is opt-in.

When upgrading, also apply the mobile token forwarding rule in [the Nginx example](ops/nginx.conf.example). Rebuild the web client and update the server files and OpenAPI document together. The service creates the recovery-code table on startup. Keep the same private data directory. Use your own base URL for native clients. The reference site is a separate live installation.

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
