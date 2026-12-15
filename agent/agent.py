"""CrashMD — Minecraft Crash Log Doctor, as an ASI:One specialist agent.

Fetch.ai Main ("Get your agent hired"): this is a Hosted Agent for
Agentverse. Paste this whole file into the hosted-agent editor, set the
CRASHMD_API_URL environment variable to the deployed diagnosis endpoint
(e.g. https://<your-app>.azurestaticapps.net/api/diagnose), and start it.

Design choices, on purpose:
- No LLM call in the agent itself. The diagnosis comes from CrashMD's
  rules-first API (known-issue signatures first, AI only as fallback for
  unmatched logs), so answers are deterministic, evidence-quoting, and
  never invent a mod that is not in the log.
- Log text is untrusted data. It is forwarded to the API as data only;
  nothing inside a log is ever executed or obeyed here.
- Short non-log messages get usage help instead of a fake diagnosis.
"""

import json
import os
import re
import urllib.error
import urllib.request
from datetime import datetime, timezone
from uuid import uuid4

from uagents import Agent, Context, Protocol
from uagents_core.contrib.protocols.chat import (
    ChatAcknowledgement,
    ChatMessage,
    EndSessionContent,
    TextContent,
    chat_protocol_spec,
)

API_URL = os.environ.get("CRASHMD_API_URL", "").strip()
MAX_LOG_CHARS = 60000

LOG_HINTS = re.compile(
    r"(crash report|latest\.log|exception|caused by|mixin|forge|neoforge|"
    r"fabric|minecraft|mod loading|tick(?:ing)? (?:block )?entity|"
    r"java\.lang\.|at net\.minecraft|missing or unsupported)",
    re.IGNORECASE,
)

USAGE = (
    "I'm CrashMD, a Minecraft crash-log doctor. Paste your full crash "
    "report (crash-reports/crash-*.txt) or logs/latest.log and I'll return "
    "a prescription: what crashed, the evidence lines, and the exact fix "
    "steps. If it still crashes after the fix, paste the new log — a "
    "changed error usually means the first fix worked and exposed the "
    "next problem. Please remove anything private (usernames, IPs) first."
)


def looks_like_log(text):
    text = text or ""
    return len(text) >= 400 or bool(LOG_HINTS.search(text))


def format_prescription(d):
    """Render the /api/diagnose JSON as a readable prescription card."""
    if not isinstance(d, dict) or not d.get("title"):
        return (
            "I couldn't read a diagnosis back from the CrashMD API. "
            "Please try again, or paste the full crash report."
        )
    source = d.get("source") or ("ai-inference" if d.get("id") == "ai-fallback" else "known-issue")
    source_label = "AI inference" if source == "ai-inference" else "known issue"
    lines = [
        "🩺 **%s**" % d["title"],
        "_%s · confidence: %s_" % (source_label, d.get("confidence") or "unknown"),
        "",
        str(d.get("summary") or "").strip(),
    ]
    evidence = [str(e).strip() for e in (d.get("evidence") or []) if str(e).strip()]
    if evidence:
        lines += ["", "**Evidence from your log:**"]
        lines += ["- `%s`" % e[:240] for e in evidence[:4]]
    steps = [str(s).strip() for s in (d.get("steps") or []) if str(s).strip()]
    if steps:
        lines += ["", "**Prescription:**"]
        lines += ["%d. %s" % (i, s) for i, s in enumerate(steps, 1)]
    if d.get("orders"):
        lines += ["", "> %s" % str(d["orders"]).strip()]
    lines += [
        "",
        "Still crashing after this? Paste the new log and I'll compare — "
        "same crash, changed error, or a new suspect.",
    ]
    return "\n".join(lines)


def diagnose_via_api(log_text):
    if not API_URL or "REPLACE" in API_URL:
        return (
            "CrashMD's diagnosis API isn't connected yet (CRASHMD_API_URL "
            "is unset). Once the web app is deployed, this agent answers "
            "from the same rules-first endpoint."
        )
    payload = json.dumps({"log": log_text[:MAX_LOG_CHARS]}).encode("utf-8")
    req = urllib.request.Request(
        API_URL,
        data=payload,
        headers={"content-type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            return format_prescription(json.loads(res.read().decode("utf-8")))
    except (urllib.error.URLError, TimeoutError, ValueError) as e:
        return (
            "The CrashMD diagnosis API didn't answer just now (%s). "
            "Please try again in a moment." % type(e).__name__
        )


def create_text_chat(text, end_session=False):
    content = [TextContent(type="text", text=text)]
    if end_session:
        content.append(EndSessionContent(type="end-session"))
    return ChatMessage(
        timestamp=datetime.now(timezone.utc), msg_id=uuid4(), content=content
    )


agent = Agent()
protocol = Protocol(spec=chat_protocol_spec)


@protocol.on_message(ChatMessage)
async def handle_message(ctx: Context, sender: str, msg: ChatMessage):
    await ctx.send(
        sender,
        ChatAcknowledgement(
            timestamp=datetime.now(timezone.utc), acknowledged_msg_id=msg.msg_id
        ),
    )
    text = msg.text() or ""
    if not text.strip():
        return
    reply = diagnose_via_api(text) if looks_like_log(text) else USAGE
    await ctx.send(sender, create_text_chat(reply))


@protocol.on_message(ChatAcknowledgement)
async def handle_ack(ctx: Context, sender: str, msg: ChatAcknowledgement):
    pass


agent.include(protocol, publish_manifest=True)

if __name__ == "__main__":
    agent.run()
