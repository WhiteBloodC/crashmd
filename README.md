# CrashMD — Minecraft Crash Log Doctor (Day 1 skeleton)

Static web app, no build step. Rules-first parser runs in the browser for
instant diagnosis, and the same parser is bundled into the Azure Function so
`POST /api/diagnose {log}` returns the same structured prescription to agent
callers (ASI:One specialist agent, LiteMC later). AI is fallback-only, for
logs the rules cannot match, and stays off until configured.

## Open locally
- Double-click `index.html` (works via `file://`), or serve it:
  `python3 -m http.server 8000` in this folder → http://localhost:8000
- Click **Try a sample log** (synthetic, labelled) or paste/upload a real
  crash report / `latest.log`.

## Test (real-log gate)
```
node test/run.mjs
```
Runs the parser against the core 10 real logs in
`../../hidden_files/real-logs-public/` + the server-02 refusal sample +
world-03 prompt-injection fixture. Publish gate: ≥7/10.
Latest result (2026-12-13): **10/10**, refusal ok, injection fixture ok,
second-log comparison ok (same-crash / changed-error / unknown).
Note: world-02 and server-01 are diagnosed at medium / low-medium confidence —
their logs are truncated and name no fatal error, so the prescription is an
isolation step ("disable the first suspect and verify"), not a conviction.

## Deploy tomorrow (Azure Static Web Apps, recommended)
1. Push this folder to a GitHub repo (Wang logs in / confirms).
2. Azure Portal → Create **Static Web App** (Free plan) → connect the repo.
   - App location: `/` (or the subfolder if the repo root is higher)
   - Api location: `api`
   - Output location: *(empty — no build)*
3. You get a `*.azurestaticapps.net` URL with HTTPS. Put that in the Shipmas
   app as the live link. Custom domain can come later; not a launch blocker.
4. **AI fallback (optional, after the rules version is live):** in the Static
   Web App → Configuration, add app settings `AI_API_KEY`, `AI_ENDPOINT`,
   `AI_MODEL`. Key goes ONLY there — never in frontend code, never in chat.
   For the Nebius Power-Up, `AI_ENDPOINT` is
   `https://api.tokenfactory.nebius.com/v1/chat/completions` (OpenAI-compatible)
   and `AI_MODEL` is an open model from the Token Factory catalog.
   Until set, `/api/diagnose` still answers rules-only (known-issue matches
   and honest low-confidence refusals), so agent callers work from day one.
5. Set a budget alert on the resource group so the $100 Azure credit
   cannot be silently burned.

Fallback route: same static files on GitHub Pages + a separate Azure Function
for `/api/diagnose` (adjust the fetch URL in `app.js`).

## What's in here
- `index.html` / `style.css` / `app.js` — one-page UI, prescription card,
  roast toggle, fixed/not-fixed ("still crashing" + a new log triggers an
  automatic second-log comparison: same crash vs changed error vs unknown),
  share link (diagnosis encoded in URL hash),
  localStorage counter (placeholder for a server counter; starts at real
  local counts, nothing faked).
- `parser.js` — rules engine (browser + Node). Extracts MC/loader/Java/mod
  list/exception/deepest cause; implements the signature sheet (6 launch
  types + world + server-connection templates). No-match never invents a mod.
- `api/diagnose/` — Azure Function: bundled copy of `parser.js` (kept
  byte-identical, asserted in tests) answers rules-first; AI fallback only
  on no-match, log wrapped as untrusted data, output schema-validated,
  key from env only. This is the endpoint the ASI:One agent wraps.
- `staticwebapp.config.json` — SWA routing/headers.
- `test/run.mjs` — real-log test gate.

## Security notes
- Log text is untrusted: rendered via `textContent` only, instruction-like
  lines excluded from quoted evidence, and the AI prompt treats the log as
  data. world-03 (real log with an embedded note to AI) is the fixture.
- Day 3 one-click fix must stay whitelist-only (disable mod / switch Java /
  adjust memory), user-confirmed and reversible — see
  `../shipmas-useful-skills-checklist.md`.
