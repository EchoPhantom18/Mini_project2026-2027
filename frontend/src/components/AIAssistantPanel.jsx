import React, { useEffect, useMemo, useState } from 'react';
import {
  Send,
  Loader2,
  AlertTriangle,
  ShieldCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  MapPin,
  RotateCcw,
  UserCheck
} from 'lucide-react';
import {
  queryMultiAgent,
  logAlertReview,
  fetchVerificationSummary,
  fetchModelMetrics
} from '../api';
import { PROVENANCE_BADGE } from '../tokens/statusTokens';

const CHIP_LIMIT = 3;
const TABLE_ROW_LIMIT = 5;
const PROSE_SENTENCE_LIMIT = 2;
const COPY_RESET_MS = 2000;
const MIN_REVIEWER_CHARS = 2;
const AUC_DECIMALS = 2;

/**
 * Normalizes backend text for authority wording guardrails:
 * - routes described as "lower modelled risk" rather than "safe" / "safest"
 * - removes "real-time" and "live" phrasing
 */
function normalizeAuthorityText(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/\*\*/g, '')
    .replace(/\bsafest\s+(?:evacuation\s+)?route(s)?\b/gi, 'lower modelled risk route$1')
    .replace(/\bsafe\s+(?:evacuation\s+)?route(s)?\b/gi, 'lower modelled risk route$1')
    .replace(/\bsafest\s+(?:corridor|path)(s)?\b/gi, 'lower modelled risk corridor$1')
    .replace(/\bsafe\s+(?:corridor|path)(s)?\b/gi, 'lower modelled risk corridor$1')
    .replace(/\bsafe\s+routes\b/gi, 'lower modelled risk routes')
    .replace(/\bsafe\s+route\b/gi, 'lower modelled risk route')
    .replace(/\bsafest\b/gi, 'lower modelled risk')
    .replace(/\breal-time\b/gi, 'current')
    .replace(/\blive\b/gi, 'current')
    .replace(/\s+/g, ' ')
    .trim();
}

function takeSentences(text, limit = PROSE_SENTENCE_LIMIT) {
  const clean = normalizeAuthorityText(text);
  if (!clean) return '';
  const parts = clean.match(/[^.!?]+[.!?]+/g);
  if (!parts || parts.length === 0) return clean;
  return parts.slice(0, limit).join(' ').trim();
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Strips any reference to an unverified shelter from English-only alert draft text.
 */
function sanitizeAlertDraftText(text, nearestShelter) {
  const clean = normalizeAuthorityText(text);
  if (!clean) return '';
  const dataStatus = (nearestShelter?.data_status || 'unverified').toLowerCase();
  if (dataStatus === 'verified') return clean;

  const shelterName = nearestShelter?.name;
  let redacted = clean
    .replace(/Proceed\s+to\s+[^.]+?\(\s*unverified\s*\)\.?/gi, 'Await verified shelter guidance from DDMA.')
    .replace(/Nearest\s+shelter:\s+[^.]+?\./gi, 'No verified shelter on record.')
    .replace(/\(\s*unverified[^)]*\)/gi, '');

  if (shelterName) {
    const nameRe = new RegExp(escapeRegExp(shelterName), 'gi');
    redacted = redacted.replace(nameRe, 'a verified DDMA shelter');
  }
  return redacted
    .replace(/\s+/g, ' ')
    .replace(/(^\s*|[.!?]\s+)([a-z])/g, (_, p, c) => p + c.toUpperCase())
    .trim();
}

function findKamrupFold(modelMetrics) {
  const folds = modelMetrics?.metrics?.fold_details || [];
  return folds.find((f) =>
    (f.held_out_districts || []).some((d) => d.toLowerCase().includes('kamrup'))
  ) || null;
}

function buildResultCardView(report, verificationSummary) {
  if (!report) return null;

  const risk = report.risk_analysis;
  const evac = report.evacuation_plan;
  const scen = report.scenario_analysis;
  const alert = report.alert_drafts;

  const isScenarioSingle = Boolean(scen && scen.mode !== 'list');
  const isScenarioList = Boolean(scen && scen.mode === 'list');
  const isRouteFocus = Boolean(evac?.corridor_evaluation && /\b(route|corridor|shelter)/i.test(report.query || ''));
  const riskMetrics = risk?.risk_metrics || risk?.risk_breakdown || null;
  const riskHighCritTotal =
    risk?.high_or_critical_total ??
    (riskMetrics
      ? Number(riskMetrics.critical_count ?? 0) + Number(riskMetrics.high_count ?? 0)
      : null);

  const verTotal = verificationSummary?.total ?? evac?.shelter_audit?.total_shelters ?? null;
  const verCount =
    verificationSummary?.verified ??
    evac?.shelter_audit?.verification_counts?.verified ??
    null;

  // 1. Headline metric + source chip
  let headlineValue = report.status || 'completed';
  let headlineLabel = 'Coordinator result';
  let sourceKind = 'model';

  if (isScenarioSingle) {
    headlineValue = String(scen.simulated_high_or_critical_count ?? 'n/a');
    headlineLabel = `High or critical zones (${scen.scenario_label || 'simulated'})`;
    sourceKind = 'simulated';
  } else if (isScenarioList) {
    headlineValue = String(scen.presets?.length ?? 'n/a');
    headlineLabel = 'Scenario presets evaluated';
    sourceKind = 'simulated';
  } else if (alert?.context) {
    headlineValue = String(alert.context.risk_score ?? 'n/a');
    headlineLabel = `${alert.context.zone_id || report.district} susceptibility score`;
    sourceKind = alert.context.scenario_used ? 'simulated' : 'model';
  } else if (evac?.corridor_evaluation?.safe_route?.distance_km != null && (!risk || isRouteFocus)) {
    headlineValue = `${evac.corridor_evaluation.safe_route.distance_km} km`;
    headlineLabel = 'Lower modelled risk route';
    sourceKind = 'demo';
  } else if (risk) {
    headlineValue = String(riskHighCritTotal ?? 'n/a');
    headlineLabel = risk.total_zones
      ? `High or critical of ${risk.total_zones} zones`
      : 'High or critical zones';
    sourceKind = risk.rainfall_scenario?.is_simulated ? 'simulated' : 'model';
  } else if (evac?.shelter_audit) {
    headlineValue = String(evac.shelter_audit.available_beds ?? 'n/a');
    headlineLabel = 'Demo beds across listed shelters';
    sourceKind = 'demo';
  }

  // 2. Metric chips (max 3)
  const chips = [];
  if (isScenarioSingle) {
    const delta = scen.high_risk_zone_delta;
    if (delta != null) {
      chips.push({ label: 'High/Crit shift', value: delta >= 0 ? `+${delta}` : String(delta) });
    }
    if (scen.mean_risk_score_change != null) {
      chips.push({
        label: 'Mean shift',
        value: scen.mean_risk_score_change >= 0 ? `+${scen.mean_risk_score_change}` : String(scen.mean_risk_score_change)
      });
    }
    if (scen.all_elevated_risk_shelters) {
      chips.push({ label: 'Elevated shelters', value: String(scen.all_elevated_risk_shelters.length) });
    }
  } else if (evac && (!risk || isRouteFocus) && !alert) {
    const comp = evac.corridor_evaluation;
    if (comp?.safety_delta?.risk_reduction_pct != null) {
      chips.push({ label: 'Risk reduction', value: `${comp.safety_delta.risk_reduction_pct}%` });
    }
    if (comp?.safety_delta?.distance_overhead_km != null) {
      chips.push({ label: 'Distance diff', value: `+${comp.safety_delta.distance_overhead_km} km` });
    }
    if (verCount != null && verTotal != null) {
      chips.push({ label: 'Verified shelters', value: `${verCount}/${verTotal}` });
    }
  } else if (risk) {
    if (riskMetrics?.critical_count != null) {
      chips.push({ label: 'Critical', value: String(riskMetrics.critical_count) });
    }
    if (riskMetrics?.high_count != null) {
      chips.push({ label: 'High', value: String(riskMetrics.high_count) });
    }
    if (evac?.corridor_evaluation?.safe_route?.distance_km != null) {
      chips.push({ label: 'Route', value: `${evac.corridor_evaluation.safe_route.distance_km} km` });
    } else if (risk.district_reliability?.fold_context?.fold_auc != null) {
      chips.push({ label: 'Fold AUC', value: Number(risk.district_reliability.fold_context.fold_auc).toFixed(AUC_DECIMALS) });
    }
  } else if (alert) {
    const primary = alert.drafts?.en || alert.primary_draft || {};
    chips.push({ label: 'Channel', value: (alert.channel || 'sms').toUpperCase() });
    if (primary.char_count != null) {
      chips.push({ label: 'Length', value: `${primary.char_count} chars` });
    }
    if (alert.zone_id) {
      chips.push({ label: 'Zone', value: alert.zone_id });
    }
  }

  // 3. Structured Table (max 5 rows, 3 cols)
  let tableHeaders = [];
  let tableRows = [];

  if (isScenarioSingle && scen.top_changed_zones?.length > 0) {
    tableHeaders = ['Zone', 'Base → Sim', 'Shift'];
    tableRows = scen.top_changed_zones.slice(0, TABLE_ROW_LIMIT).map((z) => [
      z.zone_id,
      `${z.baseline_score} → ${z.simulated_score}`,
      z.score_delta >= 0 ? `+${z.score_delta}` : String(z.score_delta)
    ]);
  } else if (isScenarioList && scen.presets?.length > 0) {
    tableHeaders = ['Preset', 'Rainfall (mm)', 'Severity'];
    tableRows = scen.presets.slice(0, TABLE_ROW_LIMIT).map((p) => {
      const r = p.assumed_rainfall_mm || p;
      return [
        normalizeAuthorityText(p.label || p.name),
        `${r.rain_7d_mm ?? r.rain_7d}/${r.rain_15d_mm ?? r.rain_15d}/${r.rain_30d_mm ?? r.rain_30d}`,
        p.severity || 'Demo'
      ];
    });
  } else if (evac?.corridor_evaluation && (!risk || isRouteFocus) && !alert) {
    const comp = evac.corridor_evaluation;
    tableHeaders = ['Corridor / Shelter', 'Distance / Beds', 'Avg risk / Status'];
    if (comp.safe_route) {
      tableRows.push([
        'Lower modelled risk',
        `${comp.safe_route.distance_km} km`,
        `${comp.safe_route.avg_risk ?? 'n/a'} avg`
      ]);
    }
    if (comp.shortest_route) {
      tableRows.push([
        'Shortest road path',
        `${comp.shortest_route.distance_km} km`,
        `${comp.shortest_route.avg_risk ?? 'n/a'} avg`
      ]);
    }
    const sample = evac.shelter_audit?.shelters_sample || [];
    sample.slice(0, Math.max(0, TABLE_ROW_LIMIT - tableRows.length)).forEach((s) => {
      tableRows.push([
        s.name,
        `${s.available_beds} demo beds`,
        s.data_status || 'unverified'
      ]);
    });
  } else if (risk?.top_hotspots?.length > 0) {
    tableHeaders = ['Zone', 'Score', 'Level'];
    tableRows = risk.top_hotspots.slice(0, TABLE_ROW_LIMIT).map((z) => [
      z.zone_id,
      String(z.risk_score),
      z.risk_level === 'Safe' ? 'Low' : z.risk_level
    ]);
  } else if (alert?.context) {
    const sh = alert.context.nearest_shelter || {};
    const shVerified = (sh.data_status || '').toLowerCase() === 'verified';
    tableHeaders = ['Field', 'Value', 'Status'];
    tableRows = [
      ['Target zone', alert.zone_id || 'n/a', alert.context.risk_level || 'n/a'],
      ['Susceptibility', String(alert.context.risk_score ?? 'n/a'), alert.context.reliability_label || 'n/a'],
      ['Shelter ref', shVerified ? sh.name : 'Omitted (unverified)', sh.data_status || 'unverified']
    ];
  } else if (report.recommended_actions?.length > 0) {
    tableHeaders = ['Action', 'Priority', 'Review'];
    tableRows = report.recommended_actions.slice(0, TABLE_ROW_LIMIT).map((a) => [
      normalizeAuthorityText(a.action),
      a.priority,
      a.requires_human_signoff ? 'Sign-off' : 'Optional'
    ]);
  }

  // 4. Mappable highlights (zones + verified/audit shelters from result)
  const zoneIds = new Set();
  const shelterNames = new Set();

  (risk?.top_hotspots || []).forEach((z) => z.zone_id && zoneIds.add(z.zone_id));
  (scen?.top_changed_zones || []).forEach((z) => z.zone_id && zoneIds.add(z.zone_id));
  if (alert?.zone_id) zoneIds.add(alert.zone_id);

  if (evac?.corridor_evaluation?.destination_shelter) {
    shelterNames.add(evac.corridor_evaluation.destination_shelter);
  }
  (evac?.shelter_audit?.shelters_sample || []).slice(0, TABLE_ROW_LIMIT).forEach((s) => {
    if (s.name) shelterNames.add(s.name);
  });
  (scen?.all_elevated_risk_shelters || []).forEach((s) => s.name && shelterNames.add(s.name));
  if (alert?.context?.nearest_shelter?.data_status === 'verified' && alert.context.nearest_shelter.name) {
    shelterNames.add(alert.context.nearest_shelter.name);
  }

  // 5. Max 2 sentences of normalized prose (also omit unverified shelter name if alert draft ran)
  const rawProse = alert?.context?.nearest_shelter
    ? sanitizeAlertDraftText(report.summary, alert.context.nearest_shelter)
    : report.summary;
  const prose = takeSentences(rawProse, PROSE_SENTENCE_LIMIT);

  return {
    headlineValue,
    headlineLabel,
    sourceKind,
    chips: chips.slice(0, CHIP_LIMIT),
    prose,
    tableHeaders,
    tableRows: tableRows.slice(0, TABLE_ROW_LIMIT),
    zoneIds: Array.from(zoneIds),
    shelterNames: Array.from(shelterNames),
    traceText: (report.agents_invoked || []).length > 0
      ? `Trace: ${report.agents_invoked.join(' → ')}`
      : 'Trace: Coordinator'
  };
}

export default function AIAssistantPanel({
  activeScenario,
  zonesGeoJSON,
  triageData,
  shelters = [],
  onHighlightFeatures
}) {
  const [query, setQuery] = useState('');
  const [lastSubmittedQuery, setLastSubmittedQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);
  const [showDetails, setShowDetails] = useState(false);
  const [showTraces, setShowTraces] = useState(false);
  const [approvedActions, setApprovedActions] = useState(new Set());
  const [copiedDraft, setCopiedDraft] = useState(false);
  const [reviewerName, setReviewerName] = useState('');
  const [reviewLogging, setReviewLogging] = useState(false);
  const [reviewReceipt, setReviewReceipt] = useState(null);
  const [reviewError, setReviewError] = useState('');

  // Context telemetry read strictly from backend endpoints
  const [verificationSummary, setVerificationSummary] = useState(null);
  const [modelMetrics, setModelMetrics] = useState(null);

  useEffect(() => {
    let active = true;
    fetchModelMetrics()
      .then((res) => {
        if (active) setModelMetrics(res);
      })
      .catch(() => {
        if (active) setModelMetrics(null);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchVerificationSummary('shelter', 'Kamrup Metropolitan')
      .then((res) => {
        if (active) setVerificationSummary(res);
      })
      .catch(() => {
        if (active) setVerificationSummary(null);
      });
    return () => {
      active = false;
    };
  }, [shelters]);

  // Derived backend-only context values (never fallback to fake placeholder numbers)
  const highRiskCount = useMemo(() => {
    const rb = zonesGeoJSON?.summary?.risk_breakdown;
    if (!rb) return null;
    if (rb.High == null && rb.Critical == null) return null;
    return Number(rb.High ?? 0) + Number(rb.Critical ?? 0);
  }, [zonesGeoJSON]);

  const topRiskZoneId = useMemo(() => {
    const features = zonesGeoJSON?.features;
    if (!Array.isArray(features) || features.length === 0) return null;
    let best = null;
    for (const f of features) {
      const p = f?.properties;
      if (p && p.risk_score != null && (!best || p.risk_score > best.risk_score)) {
        best = p;
      }
    }
    return best?.zone_id || null;
  }, [zonesGeoJSON]);

  const pendingSosCount = triageData?.summary?.pending_requests ?? null;
  const kamrupFold = useMemo(() => findKamrupFold(modelMetrics), [modelMetrics]);
  const globalAuc = modelMetrics?.metrics?.roc_auc ?? null;
  const foldAuc = kamrupFold?.roc_auc ?? null;

  const shelterDot = useMemo(() => {
    if (!verificationSummary) {
      return { colorClass: 'bg-line', tip: 'Verification status unavailable' };
    }
    const v = verificationSummary.verified;
    const st = verificationSummary.stale;
    const un = verificationSummary.unverified;
    const tot = verificationSummary.total;
    if (tot && v === tot) {
      return { colorClass: 'bg-safe', tip: `Verified (${v}/${tot} shelters confirmed)` };
    }
    if (st && un === 0) {
      return { colorClass: 'bg-moderate', tip: `Stale (${st} over threshold, ${v} verified)` };
    }
    return {
      colorClass: 'bg-ink-muted',
      tip: `Unverified (${v} verified, ${st} stale, ${un} unverified)`
    };
  }, [verificationSummary]);

  const contextItems = useMemo(() => {
    const shelterValue =
      verificationSummary && verificationSummary.verified != null && verificationSummary.total != null
        ? `${verificationSummary.verified}/${verificationSummary.total}`
        : 'n/a';

    const aucValue =
      globalAuc != null && foldAuc != null
        ? `${Number(globalAuc).toFixed(AUC_DECIMALS)} / F${kamrupFold.fold} ${Number(foldAuc).toFixed(AUC_DECIMALS)}`
        : 'n/a';

    return [
      {
        label: 'High-risk zones',
        value: highRiskCount != null ? String(highRiskCount) : 'n/a',
        dotClass: 'bg-brand',
        tooltip: 'Modelled susceptibility tier (High and Critical zones)'
      },
      {
        label: 'Shelters verified',
        value: shelterValue,
        dotClass: shelterDot.colorClass,
        tooltip: shelterDot.tip
      },
      {
        label: 'SOS pending',
        value: pendingSosCount != null ? String(pendingSosCount) : 'n/a',
        dotClass: 'bg-[#F59E0B]',
        tooltip: 'Demo SOS triage queue (hand-authored)'
      },
      {
        label: 'Model AUC',
        value: aucValue,
        dotClass: 'bg-brand',
        tooltip: 'Model validation: Global GroupKFold AUC and held-out Kamrup fold AUC'
      }
    ];
  }, [highRiskCount, verificationSummary, shelterDot, pendingSosCount, globalAuc, foldAuc, kamrupFold]);

  const actionTiles = useMemo(
    () => [
      {
        id: 'briefing',
        label: 'Briefing',
        hint: highRiskCount != null ? `${highRiskCount} high-risk zones` : '',
        query: 'Analyse high-risk zones in Kamrup Metropolitan and prepare an evacuation planning report.'
      },
      {
        id: 'whatif',
        label: 'What-if',
        hint: activeScenario?.isSimulated
          ? (activeScenario.name || '').replace(/\(demo\)/i, '').trim()
          : activeScenario?.name
          ? 'Baseline rainfall'
          : '',
        query: 'Run Heavy Monsoon Surge for Kamrup Metropolitan and summarise the impact.'
      },
      {
        id: 'alert',
        label: 'Alert draft',
        hint: topRiskZoneId ? `Top zone: ${topRiskZoneId}` : '',
        query: 'Draft an SMS alert for the highest-risk zone in English.'
      },
      {
        id: 'route',
        label: 'Route check',
        hint: shelters.length ? `${shelters.length} shelters listed` : '',
        query: 'Evaluate shelter capacities and lower modelled risk routes from Jalukbari.'
      }
    ],
    [highRiskCount, activeScenario, topRiskZoneId, shelters]
  );

  const handleRunQuery = async (queryText) => {
    const text = (queryText ?? query).trim();
    if (!text || loading) return;

    setLoading(true);
    setError('');
    setLastSubmittedQuery(text);
    setReviewReceipt(null);
    setReviewError('');
    setShowDetails(false);
    setShowTraces(false);

    try {
      const res = await queryMultiAgent(
        text,
        'Kamrup Metropolitan',
        activeScenario?.rain7d,
        activeScenario?.rain15d,
        activeScenario?.rain30d,
        activeScenario?.isSimulated
      );
      setReport(res);
      setQuery('');
    } catch (err) {
      setError(err.message || 'Assistant request failed. Verify the backend server and retry.');
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setReport(null);
    setError('');
    setShowDetails(false);
    setShowTraces(false);
    if (onHighlightFeatures) onHighlightFeatures(null);
  };

  const cardView = useMemo(
    () => buildResultCardView(report, verificationSummary),
    [report, verificationSummary]
  );

  const englishAlert = useMemo(() => {
    const ad = report?.alert_drafts;
    if (!ad) return null;
    const rawDraft = ad.drafts?.en || ad.primary_draft || {};
    const nearestShelter = ad.context?.nearest_shelter || {};
    const shelterVerified = (nearestShelter.data_status || '').toLowerCase() === 'verified';
    const text = sanitizeAlertDraftText(
      rawDraft.message_text || rawDraft.full_text || '',
      nearestShelter
    );
    return {
      zoneId: ad.zone_id,
      district: ad.district,
      channel: ad.channel,
      text,
      rawStatus: rawDraft.status,
      shelterVerified,
      hasWarnings: Boolean(ad.reviewer_warnings?.length)
    };
  }, [report]);

  const handleCopyDraft = async () => {
    if (!englishAlert?.text) return;
    try {
      await navigator.clipboard.writeText(englishAlert.text);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
    setCopiedDraft(true);
    setTimeout(() => setCopiedDraft(false), COPY_RESET_MS);
  };

  const handleLogAlertReview = async (e) => {
    e.preventDefault();
    if (reviewerName.trim().length < MIN_REVIEWER_CHARS || !englishAlert) return;

    setReviewLogging(true);
    setReviewError('');
    try {
      const receipt = await logAlertReview({
        reviewer_name: reviewerName.trim(),
        channel: englishAlert.channel || 'sms',
        language: 'en',
        zone_id: englishAlert.zoneId,
        district: englishAlert.district || 'Kamrup Metropolitan',
        draft_excerpt: englishAlert.text || 'Draft reviewed',
        note: 'Reviewed in Authority AI Assistant copy-only panel'
      });
      setReviewReceipt(receipt);
    } catch (err) {
      setReviewError(err.message || 'Could not record review.');
    } finally {
      setReviewLogging(false);
    }
  };

  const toggleActionApproval = (actionId) => {
    setApprovedActions((prev) => {
      const next = new Set(prev);
      if (next.has(actionId)) next.delete(actionId);
      else next.add(actionId);
      return next;
    });
  };

  const hasMapTargets = Boolean(
    cardView && (cardView.zoneIds.length || cardView.shelterNames.length)
  );

  const sourceChipClass =
    cardView?.sourceKind === 'simulated'
      ? PROVENANCE_BADGE.simulated
      : cardView?.sourceKind === 'demo'
      ? PROVENANCE_BADGE.demo
      : 'bg-brand-soft text-brand border border-brand-border';

  const sourceChipLabel =
    cardView?.sourceKind === 'simulated'
      ? 'Simulated'
      : cardView?.sourceKind === 'demo'
      ? 'Demo data'
      : 'Modelled';

  return (
    <div className="h-full min-h-0 flex flex-col justify-between gap-2 text-xs font-sans text-ink">
      {/* Header + Backend Context Strip (Fixed Top) */}
      <div className="shrink-0 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="font-bold text-sm text-ink truncate">Kamrup Metropolitan</h3>
            <span className={`px-1.5 py-0.5 rounded-control text-[11px] font-semibold shrink-0 ${PROVENANCE_BADGE.demo}`}>
              Demo
            </span>
          </div>
          {report && (
            <button
              type="button"
              onClick={handleClear}
              className="text-xs font-semibold text-brand hover:text-brand-hover underline shrink-0"
            >
              Reset
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5 bg-canvas border border-line rounded-panel p-2">
          {contextItems.map((item) => (
            <div key={item.label} className="min-w-0 flex items-center justify-between gap-1.5 px-1">
              <span
                className="flex items-center gap-1.5 text-[11px] text-ink-muted truncate"
                title={item.tooltip}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${item.dotClass}`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </span>
              <span className="font-semibold text-xs text-ink tabular-nums shrink-0">
                {item.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Main Middle Area (Fits without scrolling in empty state; scrolls only for long results) */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-0.5 space-y-2.5">
        {/* Compact Action Switcher Strip when a report is visible */}
        {report && !loading && (
          <div className="grid grid-cols-4 gap-1">
            {actionTiles.map((tile) => (
              <button
                key={tile.id}
                type="button"
                onClick={() => handleRunQuery(tile.query)}
                disabled={loading}
                className="px-1.5 py-1.5 rounded-control border border-line bg-canvas hover:bg-brand-soft hover:border-brand-border text-[11px] font-semibold text-ink text-center truncate transition-colors"
              >
                {tile.label}
              </button>
            ))}
          </div>
        )}

        {/* EMPTY STATE */}
        {!loading && !error && !report && (
          <div className="space-y-2.5 pt-1">
            <div className="grid grid-cols-2 gap-2">
              {actionTiles.map((tile) => (
                <button
                  key={tile.id}
                  type="button"
                  onClick={() => handleRunQuery(tile.query)}
                  className="p-3 rounded-panel border border-line bg-surface hover:bg-brand-soft hover:border-brand-border text-left transition-colors flex flex-col justify-between gap-1 min-w-0"
                >
                  <span className="font-semibold text-xs text-ink">{tile.label}</span>
                  {tile.hint ? (
                    <span className="text-[11px] text-ink-muted truncate w-full">
                      {tile.hint}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
            <p className="text-xs text-ink-muted px-0.5">
              Select a preset task or ask a question below.
            </p>
          </div>
        )}

        {/* LOADING STATE */}
        {loading && (
          <div className="p-4 rounded-panel border border-brand-border bg-canvas space-y-2">
            <div className="flex items-center gap-2 text-ink font-semibold text-xs">
              <Loader2 className="w-4 h-4 animate-spin text-brand shrink-0" />
              <span className="truncate">Running analysis…</span>
            </div>
            {lastSubmittedQuery && (
              <p className="text-xs text-ink-muted line-clamp-2">
                {lastSubmittedQuery}
              </p>
            )}
          </div>
        )}

        {/* ERROR STATE */}
        {!loading && error && (
          <div className="p-3.5 rounded-panel bg-emergency-soft border border-emergency-border text-emergency-ink space-y-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-emergency shrink-0 mt-0.5" />
              <span className="text-xs leading-snug">{error}</span>
            </div>
            {lastSubmittedQuery && (
              <button
                type="button"
                onClick={() => handleRunQuery(lastSubmittedQuery)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control bg-surface border border-emergency-border text-emergency-ink text-xs font-semibold hover:bg-canvas transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {/* RESULT CARD STATE (LLM & deterministic fallback share identical structure) */}
        {!loading && cardView && (
          <div className="bg-surface border border-line rounded-panel p-3 space-y-2.5">
            {/* Headline + Source Chip */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xl font-bold text-ink tabular-nums leading-tight">
                  {cardView.headlineValue}
                </div>
                <div className="text-xs text-ink-muted truncate">{cardView.headlineLabel}</div>
              </div>
              <span className={`px-2 py-0.5 rounded-control text-[11px] font-semibold shrink-0 ${sourceChipClass}`}>
                {sourceChipLabel}
              </span>
            </div>

            {/* Metric Chips */}
            {Boolean(cardView.chips.length) && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {cardView.chips.map((c) => (
                  <span
                    key={c.label}
                    className="px-2 py-0.5 rounded-control bg-canvas border border-line text-[11px] text-ink tabular-nums"
                  >
                    <span className="text-ink-muted">{c.label}: </span>
                    <b className="font-semibold">{c.value}</b>
                  </span>
                ))}
              </div>
            )}

            {/* Concise Prose */}
            {cardView.prose && (
              <p className="text-xs text-ink leading-relaxed">
                {cardView.prose}
              </p>
            )}

            {/* Structured Table */}
            {Boolean(cardView.tableRows.length) && (
              <div className="border border-line rounded-control overflow-hidden">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead className="bg-canvas border-b border-line text-ink-muted">
                    <tr>
                      {cardView.tableHeaders.map((h) => (
                        <th key={h} className="px-2 py-1 font-semibold truncate">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {cardView.tableRows.map((row, idx) => (
                      <tr key={idx} className="bg-surface">
                        {row.map((cell, ci) => {
                          const isFirstCol = !ci;
                          return (
                            <td
                              key={ci}
                              className={`px-2 py-1 truncate max-w-[140px] ${
                                isFirstCol ? 'font-medium text-ink' : 'text-ink-muted tabular-nums'
                              }`}
                            >
                              {cell}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* English-only Copy-Only Alert Draft Sub-block */}
            {englishAlert && (
              <div className="p-2.5 rounded-control bg-canvas border border-line space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-control text-[11px] font-semibold bg-[#FFFBEB] text-[#92400E] border border-[#FCD34D]">
                    Draft - needs human review
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyDraft}
                    disabled={!englishAlert.text}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control bg-brand hover:bg-brand-hover disabled:opacity-50 text-white text-[11px] font-semibold transition-colors"
                  >
                    {copiedDraft ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedDraft ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <p className="text-xs text-ink leading-snug select-all">
                  {englishAlert.text}
                </p>

                {!englishAlert.shelterVerified && (
                  <p className="text-[11px] text-[#92400E] font-medium">
                    Unverified shelter omitted; confirm DDMA shelter verification before manual broadcast.
                  </p>
                )}
              </div>
            )}

            {/* Card Action Row: Show on map + Show details */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-line">
              <button
                type="button"
                onClick={() =>
                  onHighlightFeatures &&
                  onHighlightFeatures({
                    zoneIds: cardView.zoneIds,
                    shelterNames: cardView.shelterNames
                  })
                }
                disabled={!hasMapTargets}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control bg-surface hover:bg-subtle disabled:opacity-45 border border-line text-xs font-semibold text-brand transition-colors"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Show on map</span>
              </button>

              <button
                type="button"
                onClick={() => setShowDetails((prev) => !prev)}
                aria-expanded={showDetails}
                className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink transition-colors"
              >
                <span>{showDetails ? 'Hide details' : 'Show details'}</span>
                {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            {/* Collapsible Long Details */}
            {showDetails && (
              <div className="pt-2 border-t border-line space-y-2.5 text-xs">
                {report.summary && (
                  <div className="p-2.5 rounded-control bg-canvas border border-line text-ink leading-relaxed whitespace-pre-line">
                    {englishAlert
                      ? sanitizeAlertDraftText(report.summary, report.alert_drafts?.context?.nearest_shelter)
                      : normalizeAuthorityText(report.summary)}
                  </div>
                )}

                {Boolean(report.recommended_actions?.length) && (
                  <div className="space-y-1.5">
                    <div className="font-semibold text-ink flex items-center justify-between">
                      <span>Recommended actions</span>
                      <span className="text-[11px] text-ink-muted tabular-nums">
                        {approvedActions.size}/{report.recommended_actions.length} signed off
                      </span>
                    </div>
                    {report.recommended_actions.map((act) => {
                      const isApproved = approvedActions.has(act.id);
                      return (
                        <div
                          key={act.id}
                          className={`p-2 rounded-control border space-y-1 ${
                            isApproved ? 'bg-[#ECFDF5] border-[#6EE7B7]' : 'bg-canvas border-line'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-ink">{act.priority}</span>
                            <button
                              type="button"
                              onClick={() => toggleActionApproval(act.id)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-control border border-line bg-surface text-[11px] font-semibold text-ink"
                            >
                              <CheckCircle2 className="w-3 h-3 text-[#047857]" />
                              <span>{isApproved ? 'Signed off' : 'Sign off'}</span>
                            </button>
                          </div>
                          <p className="text-ink">{normalizeAuthorityText(act.action)}</p>
                          <p className="text-[11px] text-ink-muted">{normalizeAuthorityText(act.rationale)}</p>
                        </div>
                      );
                    })}
                  </div>
                )}

                {Boolean(report.conflicts_detected?.length || report.limitations_and_warnings?.length) && (
                  <div className="p-2.5 rounded-control bg-[#FFFBEB] border border-[#FCD34D] text-[#78350F] space-y-1">
                    <div className="font-semibold flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#B45309]" />
                      <span>Guardrails &amp; notes</span>
                    </div>
                    {[...(report.conflicts_detected || []), ...(report.limitations_and_warnings || [])].map((w, idx) => (
                      <p key={idx} className="text-[11px] leading-snug">
                        • {normalizeAuthorityText(w)}
                      </p>
                    ))}
                  </div>
                )}

                {englishAlert && (
                  <form onSubmit={handleLogAlertReview} className="pt-2 border-t border-line space-y-1.5">
                    <label htmlFor="alert-reviewer-name" className="text-[11px] font-semibold text-ink block">
                      Log human review (copy-only audit)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        id="alert-reviewer-name"
                        type="text"
                        value={reviewerName}
                        onChange={(e) => setReviewerName(e.target.value)}
                        placeholder="Officer name"
                        className="flex-1 bg-canvas border border-line rounded-control px-2.5 py-1 text-xs text-ink"
                      />
                      <button
                        type="submit"
                        disabled={reviewLogging || reviewerName.trim().length < MIN_REVIEWER_CHARS}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control bg-[#047857] hover:bg-[#065F46] disabled:opacity-50 text-white text-xs font-semibold shrink-0"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>{reviewLogging ? 'Saving…' : 'Log'}</span>
                      </button>
                    </div>
                    {reviewError && <p className="text-[11px] text-emergency-ink">{reviewError}</p>}
                    {reviewReceipt && (
                      <p className="text-[11px] text-[#047857] font-medium">
                        Logged by {reviewReceipt.reviewed_by} at {reviewReceipt.reviewed_at}.
                      </p>
                    )}
                  </form>
                )}
              </div>
            )}

            {/* Collapsed Agent Trace Toggle */}
            <div className="pt-1 border-t border-line">
              <button
                type="button"
                onClick={() => setShowTraces((prev) => !prev)}
                aria-expanded={showTraces}
                className="w-full flex items-center justify-between gap-2 text-[11px] text-ink-muted hover:text-ink py-0.5 transition-colors"
              >
                <span className="truncate font-medium">{cardView.traceText}</span>
                <span className="inline-flex items-center gap-1 shrink-0 tabular-nums">
                  {report.execution_duration_sec != null && <span>{report.execution_duration_sec}s</span>}
                  {showTraces ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </span>
              </button>

              {showTraces && Boolean(report.tool_traces?.length) && (
                <div className="mt-1.5 space-y-1">
                  {report.tool_traces.map((trace, i) => (
                    <div key={i} className="p-2 rounded-control bg-canvas border border-line text-[11px] space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-brand truncate">{trace.tool_name}</span>
                        <span className="text-ink-muted tabular-nums shrink-0">{trace.execution_time_ms} ms</span>
                      </div>
                      <p className="text-ink-muted leading-snug">
                        {normalizeAuthorityText(trace.output_summary)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Pinned Bottom Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleRunQuery(query);
        }}
        className="shrink-0 pt-2 border-t border-line flex items-center gap-1.5 bg-surface"
      >
        <label htmlFor="ai-assistant-query" className="sr-only">Ask AI Assistant</label>
        <input
          id="ai-assistant-query"
          name="aiQuery"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ask…"
          className="flex-1 min-w-0 bg-canvas focus:bg-surface border border-line focus:border-brand rounded-control px-3 py-2 text-xs text-ink placeholder:text-ink-muted transition-colors"
        />
        <button
          type="submit"
          disabled={loading || !query.trim()}
          aria-label="Send query"
          title="Send"
          className="w-9 h-9 rounded-control bg-brand hover:bg-brand-hover disabled:bg-line text-white flex items-center justify-center shrink-0 transition-colors"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>
    </div>
  );
}
