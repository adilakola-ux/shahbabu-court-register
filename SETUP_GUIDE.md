# ShahBabu Court Case Register — Online Blogger + Daily Nagpur Bench Automation

## What is already set up
1. **Google Drive PDFs Folder (`adilakola@gmail.com`):**
   - Folder: `ShahBabu_Court_Orders_PDFs` (`ID: 1G5qubEWacCfvX5KtGVprzSb13hwhiUJE`)
   - Shared as **Anyone with the link can view**, so every order PDF has both **Open PDF (View)** and **⬇ Download PDF** buttons on your blog.
2. **Live Bombay High Court (Nagpur Bench) Sync (`scripts/sync-court.mjs`):**
   - Automatically checks all active/pending cases via `https://bombayhighcourt.gov.in/bhc/casestatus/CNR` (`bench=N`).
   - Automatically checks today's and tomorrow's Nagpur Bench Causelist for `SHAHBABU`.
   - Updates **Next Listing Date**, moves **Pending → Disposed** automatically when disposed on the court site, downloads any **new Order/Judgment PDFs**, and updates the top **"Court Website Sync: Updated as per Bombay High Court (Nagpur Bench) up to ..."** remark.
3. **Generated Blog Files (`dist/`):**
   - `dist/blogger-auto.html` (~340 KB) — paste into a **brand-new Blogger blog** (so your existing blog is untouched).
   - `dist/shahbabu_register_feed.json` (~272 KB) — uploaded to Google Drive on every daily sync so your Blogger blog updates automatically without re-pasting HTML!

## One-time Blogger & Automation Setup (3 minutes)
1. **Create a brand-new Blogger blog** on `adilakola@gmail.com`:
   - Go to https://www.blogger.com → Click the blog dropdown (top-left) → **New Blog** (e.g. `ShahBabu Court Case Register`).
   - This creates a completely separate blog without touching or merging with your existing blog.
2. **Deploy the 1-file Google Apps Script Feed** (so Blogger updates automatically every day):
   - Go to https://script.google.com (signed in as `adilakola@gmail.com`) → **New project**.
   - Paste the contents of `scripts/apps-script/Code.gs`.
   - Click **Deploy → New deployment → Web app** → Execute as: **Me** → Who has access: **Anyone** → Copy the Web App URL.
   - Save the URL in `data/feed-config.json` as `{"webAppUrl": "YOUR_URL_HERE"}` and run `node scripts/build-blog.mjs`.
3. **Paste `dist/blogger-auto.html` into your new Blogger blog**:
   - Create a new **Page** (or **Post**) in HTML view (`<>`), paste the contents of `dist/blogger-auto.html`, and click **Publish**.
4. **Enable Daily Automatic Sync on Windows**:
   - Run `powershell -ExecutionPolicy Bypass -File scripts/setup-daily-task.ps1` to schedule `scripts/daily-run.ps1` every day at **8:00 PM IST**.
