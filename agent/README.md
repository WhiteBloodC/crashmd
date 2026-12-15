# CrashMD agent — Fetch.ai Main registration pack

Prepared 2026-12-13 (Day 1 afternoon) so Day 2 is paste-and-register, not
write-from-scratch. `agent.py` is a single-file Agentverse **Hosted Agent**
speaking the Agent Chat Protocol, per the official guide
(https://docs.agentverse.ai/documentation/getting-started/enable-chat-protocol).
It forwards pasted logs to CrashMD's rules-first `POST /api/diagnose` and
formats the structured prescription back — no LLM call inside the agent,
so no ASI:One API key is needed for the agent itself.

## Registration steps (needs Wang logged in, ~10 min, after web deploy)

1. Deploy the web app first (Azure Static Web Apps) and note the live URL.
2. Agentverse → Launch an Agent → Hosted Agent. Paste all of `agent.py`.
3. Set env var `CRASHMD_API_URL` =
   `https://<live-app>.azurestaticapps.net/api/diagnose`
   (never hard-code a key here; the API key, if any, lives in Azure config).
4. Fill the discovery fields from the copy below, then Start the agent.
5. Acceptance test: in ASI:One, enable the Agents toggle and ask
   "diagnose my Minecraft crash log", paste a real log, confirm a
   prescription comes back. Screenshot it for the submission.
6. Also test the refusal path: paste two lines of nonsense and confirm it
   asks for the full log instead of inventing a mod.

## Discovery copy (paste as-is)

- **Name:** CrashMD — Minecraft Crash Log Doctor
- **Keywords:** minecraft, crash log, mod conflict, forge, neoforge,
  fabric, mixin, missing dependency, game crash, modpack
- **Description:** Specialist agent that diagnoses Minecraft crash reports
  and latest.log files. Paste a full crash log and get a prescription:
  the cause, quoted evidence lines from your own log, and exact fix steps
  (missing dependency, Mixin version mismatch, corrupt config, ticking
  entity, wrong Java, out of memory, and more). Rules-first against
  known-issue signatures with AI fallback for unmatched logs; it refuses
  to guess when the log has too little evidence, and compares a second
  log after a failed fix to tell a same-crash from a changed error.
- **Example prompts:**
  - "My Forge 1.20.1 modpack crashes on launch, here's the crash report…"
  - "Diagnose this Minecraft latest.log"
  - "It still crashes after removing the mod, here's the new log"

## Honest limits

- The agent is only as live as the web API: if the Azure app is down, the
  agent says so instead of fabricating a diagnosis (tested).
- Hosted-agent runtime behaviour (imports, env injection) can only be
  verified inside Agentverse after Wang logs in; locally we verified the
  formatting, log detection, and placeholder/unreachable-API paths with
  the uagents modules stubbed (`test_agent.py`).
- Second-log comparison currently lives in the web UI; via the agent, a
  follow-up log gets a fresh diagnosis plus the same/changed guidance
  line. Wiring the comparison into the API is a Day 3+ nice-to-have.
