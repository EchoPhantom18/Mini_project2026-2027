"""
backend/agents/alert_agent.py - Specialist Citizen Alert Drafting Agent.

Assembles strictly tool-backed alert context (never copying SOS personal info or
following untrusted prompt-injection text), drafts SMS (<= 160 chars) or app
notifications in English (deterministic template fallback) plus optional Hindi/Assamese
LLM translation, validates all guardrails, and enforces copy-only human review.
"""

import os
import re
from typing import Dict, Any, List, Optional, Tuple

from backend.agents.schemas import ToolTrace, ToolResult
from backend.agents.guardrails import (
    sanitize_untrusted_text,
    validate_alert_draft,
    TRANSLATION_UNAVAILABLE_MSG,
    UNVERIFIED_SHELTER_NOTICE,
)
from backend.agents.tools import tool_get_alert_context, tool_draft_alert


class AlertDraftingAgent:
    """
    Agent 5: Citizen Alert Drafting Agent.
    Copy-only human-in-the-loop advisory drafter. Never sends or auto-publishes alerts.
    """

    name = "Citizen Alert Drafting Agent"

    @staticmethod
    def _parse_zone_id(clean_query: str) -> Optional[str]:
        m = re.search(r"\b(KAMP_\d+|DIS_\d+|BAR_\d+|JOR_\d+|[A-Z]{3,5}_\d+)\b", clean_query, re.IGNORECASE)
        return m.group(1).upper() if m else None

    @staticmethod
    def _parse_channel(q_low: str) -> str:
        if any(k in q_low for k in ["app notification", "notification", "push alert", "app alert"]):
            return "app_notification"
        return "sms"

    @staticmethod
    def _parse_languages(q_low: str) -> List[str]:
        langs = ["en"]
        if any(k in q_low for k in ["all language", "multilingual", "hindi and assamese", "assamese and hindi"]):
            return ["en", "hi", "as"]
        if "hindi" in q_low:
            langs.append("hi")
        if "assamese" in q_low or "asamiya" in q_low or "axomiya" in q_low:
            langs.append("as")
        return langs

    def run(
        self,
        query: str,
        district: str = "Kamrup Metropolitan",
        zone_id: Optional[str] = None,
        risk_data: Optional[Dict[str, Any]] = None,
        evac_data: Optional[Dict[str, Any]] = None,
        scenario_data: Optional[Dict[str, Any]] = None,
    ) -> Tuple[Dict[str, Any], List[ToolTrace]]:
        traces: List[ToolTrace] = []
        # Treat user prompt strictly as untrusted data; only extract structured parameters.
        clean_query = sanitize_untrusted_text(query)
        q_low = clean_query.lower()

        target_zone = zone_id or self._parse_zone_id(clean_query)
        channel = self._parse_channel(q_low)
        languages = self._parse_languages(q_low)

        # 1. Get strictly tool-backed alert context (no SOS personal info)
        ctx_res: ToolResult = tool_get_alert_context(
            district=district,
            zone_id=target_zone,
            risk_data=risk_data,
            evac_data=evac_data,
            scenario_data=scenario_data,
        )
        context = ctx_res.data
        traces.append(
            ToolTrace(
                tool_name=ctx_res.tool_name,
                agent=self.name,
                status=ctx_res.status,
                data_status=ctx_res.data_status,
                input_params={"district": district, "zone_id": target_zone},
                output_summary=(
                    f"Assembled context for {context.get('zone_id')} ({context.get('district')}): "
                    f"risk {context.get('risk_score')}/100 ({context.get('risk_level')}), "
                    f"shelter status={(context.get('nearest_shelter') or {}).get('data_status', 'unverified')}, "
                    f"simulated={bool(context.get('scenario_used'))}."
                ),
                data_source=ctx_res.data_source,
                execution_time_ms=ctx_res.execution_ms,
            )
        )

        # 2. Draft in requested languages
        drafts_by_lang: Dict[str, Dict[str, Any]] = {}
        reviewer_warnings: List[str] = []
        validation_failures: List[str] = []

        for lang in languages:
            draft_res: ToolResult = tool_draft_alert(context=context, language=lang, channel=channel)
            d_data = draft_res.data
            draft_obj = dict(d_data.get("draft", {}))

            # Run programmatic guardrail validator on every drafted message
            if draft_obj.get("status") != "unavailable":
                valid, errs = validate_alert_draft(draft_obj, context)
                if not valid:
                    draft_obj["status"] = "rejected"
                    draft_obj["validation_errors"] = errs
                    validation_failures.extend(errs)
                else:
                    draft_obj["validated"] = True
            else:
                draft_obj["validated"] = True  # Explicit no-LLM unavailable fallback

            drafts_by_lang[lang] = draft_obj
            for w in draft_res.warnings:
                if w not in reviewer_warnings:
                    reviewer_warnings.append(w)

            traces.append(
                ToolTrace(
                    tool_name=draft_res.tool_name if lang == "en" else "translate_alert",
                    agent=self.name,
                    status="warning" if draft_obj.get("status") == "unavailable" else draft_res.status,
                    data_status=draft_res.data_status,
                    input_params={"zone_id": context.get("zone_id"), "language": lang, "channel": channel},
                    output_summary=(
                        f"{lang.upper()} {channel} draft status={draft_obj.get('status')}, "
                        f"chars={draft_obj.get('char_count', 0)}"
                        + (f" ({TRANSLATION_UNAVAILABLE_MSG})" if draft_obj.get("status") == "unavailable" else "")
                    ),
                    data_source=draft_res.data_source,
                    execution_time_ms=draft_res.execution_ms,
                )
            )

        # Provide explicit status markers for unrequested hi/as tabs so UI handles all 3 tabs cleanly
        has_llm = bool(os.getenv("GEMINI_API_KEY"))
        for opt_lang in ("hi", "as"):
            if opt_lang not in drafts_by_lang:
                msg = (
                    f"Not requested in this prompt (ask for {opt_lang.upper()} to generate)."
                    if has_llm
                    else TRANSLATION_UNAVAILABLE_MSG
                )
                drafts_by_lang[opt_lang] = {
                    "language": opt_lang,
                    "channel": channel,
                    "message_text": msg,
                    "full_text": msg,
                    "char_count": len(msg),
                    "translation_available": False,
                    "status": "not_requested" if has_llm else "unavailable",
                    "validated": True,
                }

        sh_info = context.get("nearest_shelter") or {}
        if (sh_info.get("data_status") or "unverified").lower() != "verified":
            msg_w = f"Nearest shelter verification incomplete ({UNVERIFIED_SHELTER_NOTICE}); review required before directing citizens."
            if msg_w not in reviewer_warnings:
                reviewer_warnings.append(msg_w)

        primary_draft = drafts_by_lang.get("en", {})
        output = {
            "copy_only": True,
            "send_supported": False,
            "data_status": context.get("data_status", "unverified"),
            "zone_id": context.get("zone_id"),
            "district": context.get("district"),
            "channel": channel,
            "requested_languages": languages,
            "context": {
                "zone_id": context.get("zone_id"),
                "district": context.get("district"),
                "risk_score": context.get("risk_score"),
                "risk_level": context.get("risk_level"),
                "reliability_label": context.get("reliability_label"),
                "nearest_shelter": sh_info,
                "scenario_used": context.get("scenario_used"),
                "data_status": context.get("data_status"),
            },
            "drafts": drafts_by_lang,
            "primary_draft": primary_draft,
            "reviewer_warnings": reviewer_warnings,
            "validation_failures": validation_failures,
        }
        return output, traces
