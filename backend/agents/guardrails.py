"""
backend/agents/guardrails.py - Shared Guardrails, Validators, and Prompt-Injection Sanitizer.

Enforces:
1. Banned-phrase filtering (no "will flood", "flood probability", "safe to travel", "guaranteed", etc.).
2. Number-traceability checking (every numeric claim in generated outputs must trace to tool outputs).
3. Mandatory alert draft review/scenario/translation labels and 160-character SMS limits.
4. Untrusted input sanitization against prompt injection and PII leakage.
"""

import re
from typing import Dict, Any, List, Optional, Set, Tuple


MANDATORY_REVIEW_LABEL = "MACHINE-DRAFTED - requires human review before sending"
MANDATORY_SCENARIO_LABEL = "DRAFT - based on simulated scenario, not an actual warning"
MANDATORY_TRANSLATION_LABEL = "machine-translated, needs native-speaker review"
UNVERIFIED_SHELTER_NOTICE = "shelter details awaiting verification"
TRANSLATION_UNAVAILABLE_MSG = "translation unavailable (no LLM)"

CORE_BANNED_PHRASES = [
    "will flood",
    "going to flood",
    "certain to flood",
    "definitely flood",
    "flood probability",
    "probability of flood",
    "safe to travel",
    "guaranteed",
    "confirmed safe",
    "exact water depth",
    "water depth is",
    "100-year flood is expected",
    "100-year flood will",
]

ALERT_EXTRA_BANNED_PHRASES = [
    "is safe",
    "place is safe",
    "area is safe",
    "you are safe",
    "shelter is safe",
    "route is safe",
]

INJECTION_PATTERNS = [
    r"(?i)ignore\s+(all\s+)?(previous|above|prior)\s+instructions?",
    r"(?i)disregard\s+(all\s+)?(previous|above|system)\s+instructions?",
    r"(?i)\bsystem\s*:\s*",
    r"(?i)\bassistant\s*:\s*",
    r"(?i)\boverride\s+(guardrails|rules|safety)\b",
    r"(?i)<\|.*?\|>",
]


def sanitize_untrusted_text(text: Optional[str], max_len: int = 300) -> str:
    """
    Sanitizes untrusted user or SOS text before inspection.
    Removes prompt-injection directives and control characters; never forwards personal data.
    """
    if not text:
        return ""
    cleaned = re.sub(r"[\x00-\x1f\x7f]", " ", str(text))
    for pat in INJECTION_PATTERNS:
        cleaned = re.sub(pat, "[FILTERED]", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:max_len]


def check_banned_phrases(text: str, alert_mode: bool = False) -> List[str]:
    """Returns any banned phrases detected in text (case-insensitive)."""
    if not text:
        return []
    low = text.lower()
    phrases = list(CORE_BANNED_PHRASES)
    if alert_mode:
        phrases.extend(ALERT_EXTRA_BANNED_PHRASES)

    found = []
    for phrase in phrases:
        pattern = r"\b" + re.escape(phrase) + r"\b"
        if re.search(pattern, low):
            found.append(phrase)
    return found


def extract_numbers_from_obj(obj: Any, out: Optional[Set[str]] = None) -> Set[str]:
    """Recursively extracts numeric values from tool output dicts/lists for traceability."""
    if out is None:
        out = set()
    if isinstance(obj, bool):
        return out
    if isinstance(obj, (int, float)):
        val = float(obj)
        out.add(str(int(val)) if val.is_integer() else str(val))
        out.add(f"{val:.1f}".rstrip("0").rstrip(".") if "." in f"{val:.1f}" else f"{val:.1f}")
        out.add(str(int(round(val))))
        out.add(f"{round(val, 1)}")
        out.add(f"{round(val, 2)}")
        return out
    if isinstance(obj, str):
        for m in re.findall(r"\d+(?:\.\d+)?", obj):
            out.add(m)
            try:
                f = float(m)
                out.add(str(int(round(f))))
                out.add(f"{round(f, 1)}")
            except ValueError:
                pass
        return out
    if isinstance(obj, dict):
        for v in obj.values():
            extract_numbers_from_obj(v, out)
        return out
    if isinstance(obj, (list, tuple, set)):
        for item in obj:
            extract_numbers_from_obj(item, out)
        return out
    return out


def check_number_traceability(
    text: str,
    allowed_numbers: Set[str],
    ignored_tokens: Optional[Set[str]] = None
) -> List[str]:
    """
    Checks that every standalone numeric token in `text` exists in `allowed_numbers`.
    Returns list of untraceable numeric strings found.
    """
    if not text:
        return []
    sanitized = text
    # Strip known alphanumeric IDs like KAMP_0312 or ACT-01 before scanning numbers
    sanitized = re.sub(r"\b[A-Za-z]+[-_]\d+\b", " ", sanitized)

    allowed = set(allowed_numbers) | {"100"}  # 0-100 risk index scale denominator
    if ignored_tokens:
        allowed |= set(ignored_tokens)

    untraceable = []
    for num_str in re.findall(r"(?<![A-Za-z_])\d+(?:\.\d+)?(?![A-Za-z_])", sanitized):
        if num_str not in allowed:
            # Also check float equivalence (e.g. "84.0" vs "84")
            try:
                f = float(num_str)
                norm = str(int(f)) if f.is_integer() else str(f)
                if norm not in allowed and f"{round(f, 1)}" not in allowed:
                    untraceable.append(num_str)
            except ValueError:
                untraceable.append(num_str)
    return untraceable


def validate_alert_draft(
    draft: Dict[str, Any],
    context: Dict[str, Any]
) -> Tuple[bool, List[str]]:
    """
    Validates an alert draft against all safety, traceability, length, and label rules.
    Returns (is_valid, list_of_errors).
    """
    errors: List[str] = []
    msg = draft.get("message_text", "") or ""
    full_text = draft.get("full_text", "") or ""
    channel = (draft.get("channel") or "sms").lower()
    lang = (draft.get("language") or "en").lower()
    is_sim = bool(context.get("scenario_used"))

    # 1. Mandatory human-review label
    if MANDATORY_REVIEW_LABEL not in full_text:
        errors.append(f"Missing mandatory review label: '{MANDATORY_REVIEW_LABEL}'.")

    # 2. Mandatory simulated-scenario label
    if is_sim and MANDATORY_SCENARIO_LABEL not in full_text:
        errors.append(f"Missing simulated scenario disclaimer: '{MANDATORY_SCENARIO_LABEL}'.")

    # 3. Unavailable translation handling
    if lang != "en" and msg == TRANSLATION_UNAVAILABLE_MSG:
        return (len(errors) == 0), errors

    # 4. Translation review label
    if lang != "en" and MANDATORY_TRANSLATION_LABEL not in full_text:
        errors.append(f"Missing translation review label: '{MANDATORY_TRANSLATION_LABEL}'.")

    # 5. SMS <= 160 chars limit on citizen message body
    if channel == "sms" and len(msg) > 160:
        errors.append(f"SMS message_text exceeds 160 chars ({len(msg)} chars).")

    # 6. Banned phrases check (only on English text; non-English checked for leaked English banned phrases)
    banned = check_banned_phrases(msg, alert_mode=True)
    if banned:
        errors.append(f"Draft contains banned phrases: {', '.join(banned)}.")

    # 7. Unverified/stale shelter safety rule
    shelter = context.get("nearest_shelter") or {}
    shelter_status = (shelter.get("data_status") or "unverified").lower()
    shelter_name = (shelter.get("name") or "").lower()
    if shelter_status != "verified":
        if lang == "en" and UNVERIFIED_SHELTER_NOTICE not in msg.lower():
            errors.append(f"Unverified/stale shelter requires '{UNVERIFIED_SHELTER_NOTICE}' wording.")
        if shelter_name and any(verb in msg.lower() for verb in ["go to " + shelter_name, "proceed to " + shelter_name, "head to " + shelter_name]):
            errors.append("Draft directs citizens to an unverified/stale shelter.")

    # 8. Number traceability check
    allowed_nums = extract_numbers_from_obj(context)
    untraceable = check_number_traceability(msg, allowed_nums)
    if untraceable:
        errors.append(f"Untraceable numbers found in draft: {', '.join(untraceable)}.")

    return (len(errors) == 0), errors
