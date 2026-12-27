# Money Tracker

A small personal money tracker: one-tap logging, history, insights, budgets and bill reminders. Plain HTML, CSS and JavaScript, with nothing to install or build.

It works on its own, saving entries in your browser. Connect a Google Sheet to share the same entries across devices.

## Put it online with GitHub Pages

1. Put these files in a GitHub repository.
2. Open **Settings > Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`. Save.
4. After a minute or two the site is at `https://YOUR-USERNAME.github.io/REPOSITORY-NAME/`.

## Connect your Google Sheet

The sheet needs tabs named `Outflow`, `Inflow`, `Transfers` and `Credit`, with their headers in row 1. The expected headers are at the top of `google-apps-script/Code.gs`. Make a copy of your sheet first.

1. In the sheet, open **Extensions > Apps Script**.
2. Replace the contents of `Code.gs` with `google-apps-script/Code.gs`. Save.
3. Choose `showKey` in the function list, click **Run**, and approve access. Copy the key from the log.
4. Click **Deploy > New deployment > Web app**. Set **Execute as** to **Me** and **Who has access** to **Anyone**. Copy the link ending in `/exec`.
5. On the site, open **Plan**, then paste the link and key under **Use it on all your devices**. Repeat on each device.

After changing `Code.gs`, use **Deploy > Manage deployments > Edit > New version** so the link stays the same.

## Keep it private

- **Never put the key in these files.** The website's code is public. The key is stored only in the browsers you connect.
- "Anyone" lets the website reach the script, but the script refuses every request without the key. Anyone who has both the link and the key can read and change your entries.
- If the key leaks, run `resetKey` in Apps Script and reconnect your devices.
- On a shared computer, use **Plan > Disconnect this device** when you finish.

## Files

| File | What it does |
|---|---|
| `index.html`, `style.css`, `app.js` | The website |
| `sw.js`, `manifest.webmanifest`, icons | Offline use and home screen install |
| `google-apps-script/Code.gs` | Goes into your Google Sheet, not used by the website directly |
