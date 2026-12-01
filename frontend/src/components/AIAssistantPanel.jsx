import React, { useState } from 'react';
import {
  Sparkles,
  Bot,
  Send,
  Loader2,
  AlertTriangle,
  ShieldCheck,
  CheckCircle2,
  Layers,
  ChevronDown,
  ChevronUp,
  FileText,
  Clock,
  Cpu,
  CloudRain,
  MessageSquareWarning,
  Copy,
  Check,
  UserCheck
} from 'lucide-react';
import { queryMultiAgent, logAlertReview } from '../api';
import { PROVENANCE_BADGE, getVerificationToken } from '../tokens/statusTokens';

const QUICK_QUESTIONS = [
  "Run Heavy Monsoon Surge for Kamrup Metropolitan and summarise the impact.",
  "Draft an SMS alert for the highest-risk zone in English.",
  "Analyse high-risk zones in Kamrup Metropolitan and prepare an evacuation planning report.",
  "Evaluate shelter capacities and safest routes from Jalukbari."
];

export default function AIAssistantPanel({ activeScenario }) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);
  const [showTraces, setShowTraces] = useState(false);
  const [approvedActions, setApprovedActions] = useState(new Set());
  const [alertLangTab, setAlertLangTab] = useState('en');
  const [copiedLang, setCopiedLang] = useState(null);
  const [reviewerName, setReviewerName] = useState('');
  const [reviewLogging, setReviewLogging] = useState(false);
  const [reviewReceipt, setReviewReceipt] = useState(null);
  const [reviewError, setReviewError] = useState('');

  const handleRunQuery = async (queryText) => {
    const text = queryText || query;
    if (!text.trim() || loading) return;

    setLoading(true);
    setError('');
    setReviewReceipt(null);
    setReviewError('');
    setAlertLangTab('en');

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
      setQuery(text);
    } catch (err) {
      setError(err.message || 'Multi-agent request failed. Please verify the backend is running and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyDraft = async (textToCopy, lang) => {
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedLang(lang);
      setTimeout(() => setCopiedLang(null), 2000);
    } catch {
      setCopiedLang(lang);
      setTimeout(() => setCopiedLang(null), 2000);
    }
  };

  const handleLogAlertReview = async (e) => {
    e.preventDefault();
    if (!reviewerName.trim() || !report?.alert_drafts) return;
    const activeDraft = report.alert_drafts.drafts?.[alertLangTab] || report.alert_drafts.primary_draft;
    if (!activeDraft) return;

    setReviewLogging(true);
    setReviewError('');
    try {
      const receipt = await logAlertReview({
        reviewer_name: reviewerName.trim(),
        channel: report.alert_drafts.channel || 'sms',
        language: alertLangTab,
        zone_id: report.alert_drafts.zone_id,
        district: report.alert_drafts.district || 'Kamrup Metropolitan',
        draft_excerpt: activeDraft.message_text || 'Draft reviewed',
        note: 'Reviewed in Emergency AI Assistant copy-only panel'
      });
      setReviewReceipt(receipt);
    } catch (err) {
      setReviewError(err.message || 'Could not log review. Verify officer name and try again.');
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

  const agentTags = [
    'Coordinator',
    'Risk analyst (SHAP)',
    'Shelter & route planner',
    'Scenario / what-if',
    'Alert drafter (copy-only)'
  ];

  return (
    <div className="space-y-4 text-sm font-sans text-ink">
      {/* Header Card */}
      <div className="bg-canvas border border-line rounded-panel p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-control bg-brand text-white flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-ink text-sm truncate">Emergency AI assistant</h3>
              <p className="text-xs text-ink-muted truncate">LangGraph multi-agent orchestration</p>
            </div>
          </div>
          <span className={`px-2 py-0.5 rounded-control text-xs font-semibold shrink-0 ${PROVENANCE_BADGE.demo}`}>
            Demo data
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-ink-muted flex-wrap pt-2 border-t border-line">
          <span className="flex items-center gap-1 font-semibold text-ink">
            <Cpu className="w-3.5 h-3.5 text-brand" />
            <span>5 agents:</span>
          </span>
          {agentTags.map((label) => (
            <span key={label} className="bg-surface px-2 py-0.5 rounded-control border border-line text-ink text-xs font-medium">
              {label}
            </span>
          ))}
        </div>
      </div>

      {/* Query Input Box */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleRunQuery(query);
        }}
        className="space-y-2.5"
      >
        <div className="relative">
          <label htmlFor="ai-assistant-query" className="sr-only">Ask the Emergency Coordinator</label>
          <textarea
            id="ai-assistant-query"
            name="aiQuery"
            rows={2}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask for a risk briefing, what-if scenario, or alert draft..."
            className="w-full bg-surface border border-line rounded-panel p-3 pr-11 text-sm text-ink placeholder:text-ink-muted/70 focus:border-brand resize-none transition-colors"
          />
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="absolute right-2.5 bottom-3 w-8 h-8 rounded-control bg-brand hover:bg-brand-hover disabled:bg-line text-white flex items-center justify-center transition-colors"
            title="Send query"
            aria-label="Send query"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </div>

        {/* Quick Suggestion Chips */}
        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-ink-muted block">Suggested queries</span>
          <div className="flex flex-col gap-1.5">
            {QUICK_QUESTIONS.map((q, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setQuery(q);
                  handleRunQuery(q);
                }}
                disabled={loading}
                className="text-left text-xs px-3 py-2 rounded-control bg-surface hover:bg-brand-soft border border-line hover:border-brand-border text-ink transition-colors flex items-center justify-between gap-2"
              >
                <span className="line-clamp-2">{q}</span>
                <Sparkles className="w-3.5 h-3.5 text-brand shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </form>

      {/* Error Alert */}
      {error && (
        <div className="p-3 bg-emergency-soft border border-emergency-border rounded-panel text-xs text-emergency-ink flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-emergency shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Loading Indicator */}
      {loading && (
        <div className="bg-canvas border border-brand-border rounded-panel p-4 text-center space-y-2">
          <Loader2 className="w-5 h-5 animate-spin text-brand mx-auto" />
          <h4 className="font-semibold text-sm text-ink">Running multi-agent pipeline...</h4>
          <p className="text-xs text-ink-muted">
            Routing query through Coordinator, Scenario, Risk, Evacuation, and Alert agents.
          </p>
        </div>
      )}

      {/* Multi-Agent Report Output */}
      {!loading && report && (
        <div className="space-y-3.5">
          {/* Status & Invoked Agents */}
          <div className="bg-surface border border-line rounded-panel p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-ink text-sm flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#047857]" />
                <span>Decision-support briefing</span>
              </span>
              <span className="text-xs text-ink-muted font-mono tabular-nums flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                <span>{report.execution_duration_sec}s</span>
              </span>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-ink-muted block">Agents invoked:</span>
              <div className="flex flex-wrap gap-1.5">
                {report.agents_invoked.map((agent, i) => (
                  <span
                    key={i}
                    className="px-2 py-0.5 rounded-control text-xs font-medium bg-brand-soft text-brand border border-brand-border flex items-center gap-1"
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>{agent}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Combined Executive Analysis */}
          <div className="bg-surface border border-line rounded-panel p-3.5 space-y-2">
            <h4 className="font-bold text-sm text-ink flex items-center gap-1.5 border-b border-line pb-2">
              <FileText className="w-4 h-4 text-brand" />
              <span>Combined analysis</span>
            </h4>
            <div className="text-xs sm:text-sm text-ink leading-relaxed whitespace-pre-line">
              {report.summary}
            </div>
          </div>

          {/* Recommended Actions for Human Review */}
          {report.recommended_actions && report.recommended_actions.length > 0 && (
            <div className="bg-surface border border-line rounded-panel p-3.5 space-y-3">
              <div className="flex items-center justify-between border-b border-line pb-2 gap-2">
                <h4 className="font-bold text-sm text-ink flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#047857]" />
                  <span>Recommended actions</span>
                </h4>
                <span className="text-xs font-medium text-ink-muted">
                  {approvedActions.size} of {report.recommended_actions.length} signed off
                </span>
              </div>

              <div className="space-y-2">
                {report.recommended_actions.map((act) => {
                  const isApproved = approvedActions.has(act.id);
                  const priorityColor =
                    act.priority === 'Urgent'
                      ? 'bg-[#FEE2E2] text-[#7F1D1D] border border-[#FCA5A5]'
                      : act.priority === 'High'
                      ? 'bg-[#FEF3C7] text-[#78350F] border border-[#FCD34D]'
                      : 'bg-brand-soft text-brand border border-brand-border';

                  return (
                    <div
                      key={act.id}
                      className={`p-3 rounded-panel border transition-colors ${
                        isApproved ? 'bg-[#ECFDF5] border-[#6EE7B7]' : 'bg-canvas border-line'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-xs font-semibold text-ink-muted">{act.id}</span>
                          <span className={`px-2 py-0.5 rounded-control text-xs font-semibold ${priorityColor}`}>
                            {act.priority}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleActionApproval(act.id)}
                          className={`px-2.5 py-1 rounded-control text-xs font-semibold border transition-colors flex items-center gap-1 ${
                            isApproved
                              ? 'bg-[#047857] text-white border-[#047857]'
                              : 'bg-surface text-ink border-line hover:bg-subtle'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{isApproved ? 'Approved' : 'Sign off'}</span>
                        </button>
                      </div>

                      <p className="font-semibold text-xs sm:text-sm text-ink mt-1.5 leading-snug">
                        {act.action}
                      </p>
                      <p className="text-xs text-ink-muted mt-1 leading-snug">
                        {act.rationale}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Conflicts & Limitations */}
          {(report.conflicts_detected?.length > 0 || report.limitations_and_warnings?.length > 0) && (
            <div className="bg-[#FFFBEB] border border-[#FCD34D] rounded-panel p-3.5 space-y-2 text-xs text-[#78350F]">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" />
                <span>Verification warnings &amp; guardrails</span>
              </div>

              {report.conflicts_detected?.length > 0 && (
                <div className="space-y-1 pt-1.5 border-t border-[#FCD34D]/60">
                  <span className="font-semibold block">Conflict alerts:</span>
                  <ul className="list-disc list-inside space-y-0.5">
                    {report.conflicts_detected.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </div>
              )}

              {report.limitations_and_warnings?.length > 0 && (
                <div className="space-y-1 pt-1.5 border-t border-[#FCD34D]/60">
                  <span className="font-semibold block">Data limitations &amp; guardrails:</span>
                  <ul className="list-disc list-inside space-y-0.5">
                    {report.limitations_and_warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* SHAP Factor Attribution Card */}
          {report.risk_analysis?.shap_explanations && report.risk_analysis.shap_explanations.length > 0 && (
            <div className="bg-surface border border-line rounded-panel p-3.5 space-y-3">
              <div className="flex items-center justify-between border-b border-line pb-2 gap-2">
                <div>
                  <h4 className="font-bold text-sm text-ink flex items-center gap-1.5">
                    <Cpu className="w-4 h-4 text-brand" />
                    <span>SHAP factor attribution</span>
                  </h4>
                  <p className="text-xs text-ink-muted">
                    Susceptibility index drivers; risk score, not flood probability.
                  </p>
                </div>
                <span className="text-xs font-semibold text-brand bg-brand-soft px-2 py-0.5 rounded-control border border-brand-border shrink-0">
                  On-demand SHAP
                </span>
              </div>

              {report.district?.toLowerCase().includes('kamrup') && (
                <div className="p-2.5 rounded-panel bg-[#FFFBEB] border border-[#FCD34D] text-xs text-[#78350F] leading-snug">
                  <b>Urban waterlogging limitation:</b> Kamrup Metropolitan shares Fold 4 with Barpeta (GroupKFold AUC: 0.6054, weakest fold). Model measures floodplain/hydrological susceptibility; localized drainage clogs require field checks.
                </div>
              )}

              <div className="space-y-2.5">
                {report.risk_analysis.shap_explanations.map((sh, idx) => (
                  <div key={idx} className="bg-canvas border border-line rounded-panel p-3 space-y-2">
                    <div className="flex items-center justify-between gap-1.5 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-xs text-ink">Zone {sh.zone_id}</span>
                        <span className="text-xs px-2 py-0.5 rounded-control font-semibold bg-[#FEF3C7] text-[#78350F] border border-[#FCD34D]">
                          Score: {sh.predicted_risk_score}/100 ({sh.risk_level})
                        </span>
                        {sh.percentile_rank !== undefined && sh.percentile_rank !== null && (
                          <span className="text-xs px-2 py-0.5 rounded-control font-medium bg-brand-soft text-brand border border-brand-border">
                            {sh.percentile_rank}th percentile
                          </span>
                        )}
                        {sh.reliability_label && (
                          <span
                            className={`text-xs px-2 py-0.5 rounded-control font-semibold border ${
                              sh.reliability_label === 'High'
                                ? 'bg-[#ECFDF5] text-[#047857] border-[#6EE7B7]'
                                : sh.reliability_label === 'Moderate'
                                ? 'bg-[#FFFBEB] text-[#92400E] border-[#FCD34D]'
                                : 'bg-[#FEE2E2] text-[#7F1D1D] border-[#FCA5A5]'
                            }`}
                          >
                            Reliability: {sh.reliability_label} ({sh.reliability_basis || 'district'})
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-ink-muted font-mono tabular-nums">Conf: {(sh.confidence * 100).toFixed(0)}%</span>
                    </div>

                    <div className="space-y-1">
                      <span className="text-xs font-medium text-ink-muted">Key contributing factors:</span>
                      <div className="grid grid-cols-1 gap-1">
                        {sh.top_contributing_factors?.slice(0, 3).map((f, fi) => (
                          <div key={fi} className="flex items-center justify-between text-xs bg-surface p-2 rounded-control border border-line">
                            <span className="font-medium text-ink">
                              {f.feature}: <b className="font-mono">{f.observed_value}</b>
                            </span>
                            <span className={`px-1.5 py-0.5 rounded-control text-xs font-semibold ${
                              f.impact_direction === 'increases_risk'
                                ? 'bg-[#FEE2E2] text-[#7F1D1D] border border-[#FCA5A5]'
                                : 'bg-[#ECFDF5] text-[#047857] border border-[#6EE7B7]'
                            }`}>
                              {f.shap_attribution > 0 ? `+${f.shap_attribution}` : f.shap_attribution}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Shelter Verification Status Breakdown */}
          {report.evacuation_plan?.shelter_audit?.verification_counts && (() => {
            const vc = report.evacuation_plan.shelter_audit.verification_counts;
            const vOk = getVerificationToken('verified');
            const vStale = getVerificationToken('stale');
            const vUn = getVerificationToken('unverified');
            return (
              <div className="bg-surface border border-line rounded-panel p-3.5 space-y-3">
                <div className="flex items-center justify-between border-b border-line pb-2 gap-2">
                  <h4 className="font-bold text-sm text-ink flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#047857]" />
                    <span>Shelter verification audit</span>
                  </h4>
                  <span className={`px-2 py-0.5 rounded-control text-xs font-semibold ${PROVENANCE_BADGE.demo}`}>
                    Demo data
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className={`p-2 rounded-panel ${vOk.badgeClass}`}>
                    <span className="text-xs font-medium block">{vOk.label}</span>
                    <span className="text-base font-bold font-mono tabular-nums">{vc.verified || 0}</span>
                  </div>
                  <div className={`p-2 rounded-panel ${vStale.badgeClass}`}>
                    <span className="text-xs font-medium block">{vStale.label}</span>
                    <span className="text-base font-bold font-mono tabular-nums">{vc.stale || 0}</span>
                  </div>
                  <div className={`p-2 rounded-panel ${vUn.badgeClass}`}>
                    <span className="text-xs font-medium block">{vUn.label}</span>
                    <span className="text-base font-bold font-mono tabular-nums">{vc.unverified || 0}</span>
                  </div>
                </div>

                <div className="p-2.5 bg-canvas border border-line rounded-panel text-xs text-ink-muted leading-snug">
                  Verification confirms physical location only. Capacity ({report.evacuation_plan.shelter_audit.total_capacity_beds} beds) and occupancy are <b>demo data</b>.
                </div>
              </div>
            );
          })()}

          {/* Scenario / What-If Impact Card */}
          {report.scenario_analysis && (
            <div className="bg-surface border border-[#C4B5FD] rounded-panel p-3.5 space-y-3">
              <div className="flex items-center justify-between border-b border-line pb-2 gap-2">
                <div>
                  <h4 className="font-bold text-sm text-ink flex items-center gap-1.5">
                    <CloudRain className="w-4 h-4 text-[#5B21B6]" />
                    <span>Scenario impact: {report.scenario_analysis.scenario_label || 'Demo presets'}</span>
                  </h4>
                  <p className="text-xs text-ink-muted">
                    Modelled risk-score shifts only (not flood probability, depth, or timing).
                  </p>
                </div>
                <span className={`px-2 py-0.5 rounded-control text-xs font-semibold shrink-0 ${PROVENANCE_BADGE.simulated}`}>
                  Simulated
                </span>
              </div>

              {report.scenario_analysis.mode === 'list' ? (
                <div className="space-y-1.5">
                  {report.scenario_analysis.presets?.map((p) => (
                    <div key={p.id} className="p-2.5 rounded-control bg-[#F3E8FF]/60 border border-[#C4B5FD] text-xs flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{p.label || p.name}</span>
                      <span className="font-mono text-xs text-[#5B21B6] shrink-0">
                        {(p.assumed_rainfall_mm?.rain_7d ?? p.rain_7d_mm)} / {(p.assumed_rainfall_mm?.rain_15d ?? p.rain_15d_mm)} / {(p.assumed_rainfall_mm?.rain_30d ?? p.rain_30d_mm)} mm
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  {report.scenario_analysis.assumed_rainfall_mm && (
                    <div className="p-2.5 rounded-control bg-[#F3E8FF]/60 border border-[#C4B5FD] flex items-center justify-between flex-wrap gap-2 text-xs">
                      <span className="font-semibold text-[#5B21B6]">Assumed rainfall:</span>
                      <span className="font-mono font-semibold text-[#5B21B6] tabular-nums">
                        7d: {report.scenario_analysis.assumed_rainfall_mm.rain_7d_mm} mm · 15d: {report.scenario_analysis.assumed_rainfall_mm.rain_15d_mm} mm · 30d: {report.scenario_analysis.assumed_rainfall_mm.rain_30d_mm} mm
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2 bg-canvas border border-line rounded-panel">
                      <span className="text-xs font-medium text-ink-muted block">Zones re-scored</span>
                      <span className="text-base font-bold text-ink font-mono tabular-nums">
                        {report.scenario_analysis.zones_rescored ?? 0}
                      </span>
                    </div>
                    <div className="p-2 bg-emergency-soft border border-emergency-border rounded-panel">
                      <span className="text-xs font-medium text-emergency-ink block">High/Crit change</span>
                      <span className="text-base font-bold text-emergency-ink font-mono tabular-nums">
                        {(report.scenario_analysis.high_risk_zone_delta ?? 0) >= 0
                          ? `+${report.scenario_analysis.high_risk_zone_delta ?? 0}`
                          : report.scenario_analysis.high_risk_zone_delta}
                      </span>
                    </div>
                    <div className="p-2 bg-[#FFFBEB] border border-[#FCD34D] rounded-panel">
                      <span className="text-xs font-medium text-[#78350F] block">Mean delta</span>
                      <span className="text-base font-bold text-[#78350F] font-mono tabular-nums">
                        {(report.scenario_analysis.mean_risk_score_change ?? 0) >= 0
                          ? `+${report.scenario_analysis.mean_risk_score_change ?? 0}`
                          : report.scenario_analysis.mean_risk_score_change}
                      </span>
                    </div>
                  </div>

                  {report.scenario_analysis.top_changed_zones?.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-xs font-semibold text-ink-muted block">Top zones by score shift:</span>
                      <div className="space-y-1">
                        {report.scenario_analysis.top_changed_zones.slice(0, 4).map((z, idx) => (
                          <div key={idx} className="flex items-center justify-between text-xs bg-canvas px-2.5 py-1.5 rounded-control border border-line">
                            <span className="font-semibold text-ink">{z.zone_id}</span>
                            <span className="font-mono text-ink-muted tabular-nums">
                              {z.baseline_score} → <b className="text-ink">{z.simulated_score}</b>{' '}
                              <span className="text-emergency-ink font-semibold">({z.score_delta >= 0 ? `+${z.score_delta}` : z.score_delta})</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {report.scenario_analysis.shelters_in_newly_high_risk_zones?.length > 0 && (
                    <div className="p-2.5 rounded-panel bg-[#FFFBEB] border border-[#FCD34D] text-xs text-[#78350F] space-y-1">
                      <span className="font-semibold block">Shelters in newly high-risk zones:</span>
                      <p>
                        {report.scenario_analysis.shelters_in_newly_high_risk_zones
                          .map((s) => `${s.name} (${s.zone_id})`)
                          .join(', ')}
                      </p>
                    </div>
                  )}
                </>
              )}

              {report.scenario_analysis.preset_note && (
                <p className="text-xs text-ink-muted leading-snug">
                  {report.scenario_analysis.preset_note}
                </p>
              )}
            </div>
          )}

          {/* Citizen Alert Drafts Panel (Copy-Only, No Send Button) */}
          {report.alert_drafts && (() => {
            const draftsMap = report.alert_drafts.drafts || {};
            const activeDraft = draftsMap[alertLangTab] || report.alert_drafts.primary_draft || {};
            const isSms = (report.alert_drafts.channel || 'sms') === 'sms';
            const charCount = activeDraft.char_count ?? (activeDraft.message_text?.length || 0);
            const overLimit = isSms && charCount > 160;
            const isUnavailable = activeDraft.status === 'unavailable' || activeDraft.status === 'not_requested';
            const isRejected = activeDraft.status === 'rejected';

            return (
              <div className="bg-surface border border-[#FCD34D] rounded-panel p-3.5 space-y-3">
                <div className="flex items-center justify-between border-b border-line pb-2 gap-2 flex-wrap">
                  <div>
                    <h4 className="font-bold text-sm text-ink flex items-center gap-1.5">
                      <MessageSquareWarning className="w-4 h-4 text-[#B45309]" />
                      <span>Citizen alert drafts ({report.alert_drafts.zone_id})</span>
                    </h4>
                    <p className="text-xs text-ink-muted">
                      Copy-only drafts; no automated send capability.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2 py-0.5 rounded-control text-xs font-semibold bg-canvas text-ink border border-line">
                      {isSms ? 'SMS' : 'App alert'}
                    </span>
                    <span className={`px-2 py-0.5 rounded-control text-xs font-semibold ${PROVENANCE_BADGE.demo}`}>
                      Copy-only
                    </span>
                  </div>
                </div>

                {/* Language Tabs */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1 bg-subtle p-1 rounded-control">
                    {[
                      { id: 'en', label: 'English' },
                      { id: 'hi', label: 'Hindi' },
                      { id: 'as', label: 'Assamese' }
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setAlertLangTab(tab.id)}
                        className={`px-2.5 py-1 rounded-control text-xs font-semibold transition-colors ${
                          alertLangTab === tab.id
                            ? 'bg-surface text-ink border border-line'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {isSms && !isUnavailable && (
                    <span
                      className={`text-xs font-mono font-semibold px-2 py-0.5 rounded-control border tabular-nums ${
                        overLimit
                          ? 'bg-emergency-soft text-emergency-ink border-emergency-border'
                          : 'bg-[#ECFDF5] text-[#047857] border-[#6EE7B7]'
                      }`}
                    >
                      {charCount} / 160 chars
                    </span>
                  )}
                </div>

                {/* Mandatory Warnings */}
                {report.alert_drafts.reviewer_warnings?.length > 0 && (
                  <div className="p-2.5 rounded-panel bg-[#FFFBEB] border border-[#FCD34D] space-y-1 text-xs text-[#78350F]">
                    {report.alert_drafts.reviewer_warnings.map((w, wi) => (
                      <p key={wi} className="leading-snug flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-[#B45309] shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </p>
                    ))}
                  </div>
                )}

                {/* Draft Text Box (Noto Sans supports Latin, Devanagari & Assamese clearly) */}
                <div className={`p-3 rounded-panel border text-sm space-y-2 ${
                  isRejected
                    ? 'bg-emergency-soft border-emergency-border text-emergency-ink'
                    : isUnavailable
                    ? 'bg-canvas border-line text-ink-muted'
                    : 'bg-canvas border-line text-ink'
                }`}>
                  {activeDraft.scenario_label && !isUnavailable && (
                    <div className={`text-xs font-semibold px-2 py-0.5 rounded-control inline-block ${PROVENANCE_BADGE.simulated}`}>
                      {activeDraft.scenario_label}
                    </div>
                  )}

                  <p className="font-sans text-sm leading-relaxed whitespace-pre-wrap select-all">
                    {activeDraft.message_text || 'No draft text available.'}
                  </p>

                  {!isUnavailable && (
                    <div className="pt-2 border-t border-line text-xs font-medium text-ink-muted space-y-0.5">
                      <p>{activeDraft.review_label || 'MACHINE-DRAFTED - requires human review before sending'}</p>
                      {alertLangTab !== 'en' && (
                        <p>{activeDraft.translation_label || 'machine-translated, needs native-speaker review'}</p>
                      )}
                    </div>
                  )}
                </div>

                {/* Copy Button (No Send button) */}
                {!isUnavailable && !isRejected && (
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleCopyDraft(activeDraft.full_text || activeDraft.message_text, alertLangTab)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-control bg-brand hover:bg-brand-hover text-white font-semibold text-xs transition-colors"
                    >
                      {copiedLang === alertLangTab ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      <span>{copiedLang === alertLangTab ? 'Copied draft' : 'Copy draft for manual review'}</span>
                    </button>
                    <span className="text-xs text-ink-muted">Copy-only (no send gateway)</span>
                  </div>
                )}

                {/* Reviewed-By Audit Log Form */}
                <form onSubmit={handleLogAlertReview} className="pt-2.5 border-t border-line space-y-2">
                  <label htmlFor="alert-reviewer-name" className="text-xs font-semibold text-ink block">
                    Human review sign-off (logs reviewer name and timestamp):
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="alert-reviewer-name"
                      name="reviewerName"
                      type="text"
                      value={reviewerName}
                      onChange={(e) => setReviewerName(e.target.value)}
                      placeholder="Reviewed by (officer name)"
                      className="flex-1 bg-surface border border-line rounded-control px-3 py-1.5 text-xs text-ink"
                    />
                    <button
                      type="submit"
                      disabled={reviewLogging || reviewerName.trim().length < 2 || isUnavailable || isRejected}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-control bg-[#047857] hover:bg-[#065F46] disabled:opacity-50 text-white font-semibold text-xs transition-colors shrink-0"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>{reviewLogging ? 'Logging...' : 'Log review'}</span>
                    </button>
                  </div>
                  {reviewError && <p className="text-xs text-emergency-ink font-medium">{reviewError}</p>}
                  {reviewReceipt && (
                    <div className="p-2.5 rounded-control bg-[#ECFDF5] border border-[#6EE7B7] text-xs text-[#047857] flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        Audit #{reviewReceipt.audit_id} logged by <b>{reviewReceipt.reviewed_by}</b> at {reviewReceipt.reviewed_at} (copy-only).
                      </span>
                    </div>
                  )}
                </form>
              </div>
            );
          })()}

          {/* Tool Traces Accordion */}
          {report.tool_traces && report.tool_traces.length > 0 && (
            <div className="bg-canvas border border-line rounded-panel overflow-hidden">
              <button
                type="button"
                onClick={() => setShowTraces(!showTraces)}
                className="w-full p-3.5 flex items-center justify-between text-xs font-semibold text-ink hover:bg-subtle transition-colors"
              >
                <div className="flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-brand" />
                  <span>Tool outputs &amp; data sources ({report.tool_traces.length})</span>
                </div>
                {showTraces ? <ChevronUp className="w-4 h-4 text-ink-muted" /> : <ChevronDown className="w-4 h-4 text-ink-muted" />}
              </button>

              {showTraces && (
                <div className="p-3.5 pt-0 space-y-2 border-t border-line">
                  {report.tool_traces.map((trace, i) => (
                    <div key={i} className="bg-surface p-2.5 rounded-control border border-line space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-semibold text-brand font-mono">{trace.tool_name}</span>
                        <div className="flex items-center gap-1.5">
                          {trace.data_status && (
                            <span className="text-xs font-medium px-1.5 py-0.5 rounded-control bg-canvas text-ink border border-line">
                              {trace.data_status}
                            </span>
                          )}
                          <span className="text-xs text-ink-muted font-mono tabular-nums">{trace.execution_time_ms} ms</span>
                        </div>
                      </div>
                      <p className="text-xs text-ink leading-snug">
                        {trace.output_summary}
                      </p>
                      <div className="flex items-center justify-between text-xs text-ink-muted pt-1 border-t border-line flex-wrap gap-1">
                        <span>Agent: <b className="text-ink">{trace.agent}</b></span>
                        <span>Source: <b className="text-ink">{trace.data_source}</b></span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
