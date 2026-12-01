import React, { useState } from 'react';
import {
  Sparkles,
  Bot,
  Send,
  Loader2,
  AlertTriangle,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  Layers,
  ChevronDown,
  ChevronUp,
  MapPin,
  FileText,
  Clock,
  Cpu,
  RefreshCw,
  ExternalLink,
  Home,
  CloudRain,
  MessageSquareWarning,
  Copy,
  Check,
  UserCheck
} from 'lucide-react';
import { queryMultiAgent, logAlertReview } from '../api';

const QUICK_QUESTIONS = [
  "Run Heavy Monsoon Surge for Kamrup Metropolitan and summarise the impact.",
  "Draft an SMS alert for the highest-risk zone in English.",
  "Analyse high-risk zones in Kamrup Metropolitan and prepare an evacuation planning report.",
  "Evaluate shelter capacities and safest routes from Jalukbari."
];

export default function AIAssistantPanel({ activeScenario, onPanToLocation }) {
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
      setError(err.message || 'Failed to query multi-agent system');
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
      setReviewError(err.message || 'Failed to log alert review');
    } finally {
      setReviewLogging(false);
    }
  };

  const toggleActionApproval = (actionId) => {
    setApprovedActions((prev) => {
      const next = new Set(prev);
      if (next.has(actionId)) {
        next.delete(actionId);
      } else {
        next.add(actionId);
      }
      return next;
    });
  };

  return (
    <div className="space-y-4 text-xs font-sans">
      {/* Header & Framework Badge */}
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200/80 rounded-2xl p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Emergency AI Decision-Support</h3>
              <p className="text-[11px] text-slate-500">Multi-Agent System powered by LangGraph</p>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 uppercase">
            DEMO DATA
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-slate-600 flex-wrap pt-1 border-t border-blue-200/60">
          <span className="flex items-center gap-1 font-medium">
            <Cpu className="w-3.5 h-3.5 text-blue-600" />
            <span>5 Specialist Agents:</span>
          </span>
          <span className="bg-white/80 px-1.5 py-0.5 rounded border border-slate-200 text-slate-700 font-semibold text-[10px]">Coordinator</span>
          <span className="bg-white/80 px-1.5 py-0.5 rounded border border-slate-200 text-slate-700 font-semibold text-[10px]">Risk Analyst (SHAP)</span>
          <span className="bg-white/80 px-1.5 py-0.5 rounded border border-slate-200 text-slate-700 font-semibold text-[10px]">Shelter &amp; Route Planner</span>
          <span className="bg-white/80 px-1.5 py-0.5 rounded border border-purple-200 text-purple-800 font-semibold text-[10px]">Scenario / What-If</span>
          <span className="bg-white/80 px-1.5 py-0.5 rounded border border-amber-200 text-amber-800 font-semibold text-[10px]">Alert Drafter (Copy-Only)</span>
        </div>
      </div>

      {/* Query Input Box */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleRunQuery(query);
        }}
        className="space-y-2"
      >
        <div className="relative">
          <textarea
            rows={2}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask the Emergency Coordinator a question or request an evacuation report..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 pr-10 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white resize-none transition"
          />
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="absolute right-2.5 bottom-3.5 w-7 h-7 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white flex items-center justify-center transition shadow-xs"
            title="Send query"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Quick Suggestion Chips */}
        <div className="space-y-1">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Suggested Inquiries:</span>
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
                className="text-left text-[11px] p-2 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-slate-700 hover:text-blue-900 transition flex items-center justify-between group"
              >
                <span className="truncate pr-2">{q}</span>
                <Sparkles className="w-3 h-3 text-slate-400 group-hover:text-blue-600 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </form>

      {/* Error Alert */}
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Loading Indicator */}
      {loading && (
        <div className="bg-slate-50 border border-blue-200 rounded-2xl p-5 text-center space-y-3 animate-pulse">
          <div className="w-9 h-9 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center mx-auto">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
          <div className="space-y-1">
            <h4 className="font-bold text-xs text-slate-900">Orchestrating Multi-Agent Pipeline</h4>
            <p className="text-[11px] text-slate-500">
              Coordinating Risk Analyst (SHAP) and Evacuation Planner via LangGraph...
            </p>
          </div>
        </div>
      )}

      {/* Multi-Agent Report Output */}
      {!loading && report && (
        <div className="space-y-3.5 animate-fade-in">
          {/* Status & Invoked Agents Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Decision-Support Briefing</span>
              </span>
              <span className="text-[10px] text-slate-500 font-mono flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>{report.execution_duration_sec}s</span>
              </span>
            </div>

            {/* Invoked Agents */}
            <div className="space-y-1">
              <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Agents Invoked:</span>
              <div className="flex flex-wrap gap-1.5">
                {report.agents_invoked.map((agent, i) => (
                  <span
                    key={i}
                    className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-blue-50 text-blue-800 border border-blue-200 flex items-center gap-1"
                  >
                    <Bot className="w-3 h-3 text-blue-600" />
                    <span>{agent}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Combined Executive Analysis */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 shadow-xs">
            <h4 className="font-bold text-xs text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-2">
              <FileText className="w-4 h-4 text-blue-600" />
              <span>Combined Multi-Agent Analysis</span>
            </h4>
            <div className="text-xs text-slate-700 leading-relaxed space-y-2 whitespace-pre-line">
              {report.summary}
            </div>
          </div>

          {/* Recommended Actions for Human Review */}
          {report.recommended_actions && report.recommended_actions.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h4 className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Recommended Actions (Human Sign-off)</span>
                </h4>
                <span className="text-[10px] font-semibold text-slate-400">
                  {approvedActions.size} of {report.recommended_actions.length} signed off
                </span>
              </div>

              <div className="space-y-2.5">
                {report.recommended_actions.map((act) => {
                  const isApproved = approvedActions.has(act.id);
                  const priorityColor =
                    act.priority === 'Urgent'
                      ? 'bg-red-100 text-red-800 border-red-300'
                      : act.priority === 'High'
                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                      : 'bg-blue-100 text-blue-800 border-blue-300';

                  return (
                    <div
                      key={act.id}
                      className={`p-3 rounded-xl border transition ${
                        isApproved
                          ? 'bg-emerald-50/60 border-emerald-300'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[10px] font-bold text-slate-500">{act.id}</span>
                          <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold border uppercase ${priorityColor}`}>
                            {act.priority}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleActionApproval(act.id)}
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition flex items-center gap-1 ${
                            isApproved
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{isApproved ? 'Approved' : 'Sign Off'}</span>
                        </button>
                      </div>

                      <p className="font-bold text-xs text-slate-900 mt-1.5 leading-snug">
                        {act.action}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        {act.rationale}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Conflicts Detected & Limitations Alert */}
          {(report.conflicts_detected?.length > 0 || report.limitations_and_warnings?.length > 0) && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-3.5 space-y-2 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Verification Warnings & Operational Guardrails</span>
              </div>

              {/* Conflicts */}
              {report.conflicts_detected?.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-amber-200/60">
                  <span className="font-bold text-[11px] text-amber-900">Conflict / Bottleneck Alerts:</span>
                  <ul className="list-disc list-inside text-[11px] text-amber-800 space-y-0.5">
                    {report.conflicts_detected.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Limitations */}
              {report.limitations_and_warnings?.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-amber-200/60">
                  <span className="font-bold text-[11px] text-amber-900">Data Limitations & Guardrails:</span>
                  <ul className="list-disc list-inside text-[11px] text-amber-800 space-y-0.5">
                    {report.limitations_and_warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* SHAP Factor Attribution Card (if risk analysis present) */}
          {report.risk_analysis?.shap_explanations && report.risk_analysis.shap_explanations.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div>
                  <h4 className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                    <Cpu className="w-4 h-4 text-blue-600" />
                    <span>On-Demand SHAP Factor Attribution</span>
                  </h4>
                  <p className="text-[10px] text-slate-500">
                    Calculated on-demand for top vulnerable zones. Susceptibility index, not a flood probability.
                  </p>
                </div>
                <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 shrink-0">
                  on-demand SHAP
                </span>
              </div>

              {/* Urban Drainage Limitation if Kamrup */}
              {report.district?.toLowerCase().includes('kamrup') && (
                <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200 text-[11px] text-amber-900 leading-snug">
                  <b>Urban Waterlogging Limitation:</b> Kamrup Metropolitan shares Fold 4 with Barpeta (GroupKFold AUC: 0.6054, weakest fold). Model measures natural floodplain/hydrological susceptibility; localized Guwahati street drainage clogs require field spotters.
                </div>
              )}

              <div className="space-y-3">
                {report.risk_analysis.shap_explanations.map((sh, idx) => (
                  <div key={idx} className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between gap-1.5 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-xs text-slate-900">Zone {sh.zone_id}</span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-amber-100 text-amber-800 border border-amber-300">
                          Susceptibility: {sh.predicted_risk_score}/100 ({sh.risk_level})
                        </span>
                        {sh.percentile_rank !== undefined && sh.percentile_rank !== null && (
                          <span
                            className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-blue-100 text-blue-800 border border-blue-300"
                            title={`Percentile rank within ${sh.district || 'district'} (${sh.percentile_rank}% of zones have equal or lower score)`}
                          >
                            {sh.percentile_rank}th percentile
                          </span>
                        )}
                        {sh.reliability_label && (
                          <span
                            className={`text-[10px] px-1.5 py-0.2 rounded font-bold border uppercase ${
                              sh.reliability_label === 'High'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : sh.reliability_label === 'Moderate'
                                ? 'bg-amber-100 text-amber-800 border-amber-300'
                                : 'bg-red-100 text-red-800 border-red-300'
                            }`}
                            title={`Reliability basis: ${sh.reliability_basis || 'district'}`}
                          >
                            Reliability: {sh.reliability_label} ({sh.reliability_basis || 'district'})
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-500 font-mono">Conf: {(sh.confidence * 100).toFixed(0)}%</span>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] font-semibold text-slate-500">Key Feature Attributions (SHAP Impact):</span>
                      <div className="grid grid-cols-1 gap-1">
                        {sh.top_contributing_factors?.slice(0, 3).map((f, fi) => (
                          <div key={fi} className="flex items-center justify-between text-[11px] bg-white p-1.5 rounded-lg border border-slate-200/80">
                            <span className="font-medium text-slate-700">
                              {f.feature}: <b className="text-slate-900 font-mono">{f.observed_value}</b>
                            </span>
                            <span className={`px-1 py-0.2 rounded text-[9px] font-bold ${
                              f.impact_direction === 'increases_risk'
                                ? 'bg-red-50 text-red-700 border border-red-200'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}>
                              {f.shap_attribution > 0 ? `+${f.shap_attribution}` : f.shap_attribution} ({f.impact_direction.replace('_', ' ')})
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
          {report.evacuation_plan?.shelter_audit?.verification_counts && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h4 className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Shelter Facility Verification Audit</span>
                </h4>
                <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                  DB Audit Status
                </span>
              </div>

              {/* Status Chips */}
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-xl">
                  <span className="text-[10px] font-bold text-emerald-700 block uppercase">Verified (Fresh)</span>
                  <span className="text-base font-extrabold text-emerald-900">
                    {report.evacuation_plan.shelter_audit.verification_counts.verified || 0}
                  </span>
                </div>
                <div className="p-2 bg-amber-50 border border-amber-200 rounded-xl">
                  <span className="text-[10px] font-bold text-amber-700 block uppercase">Stale (&gt;7d)</span>
                  <span className="text-base font-extrabold text-amber-900">
                    {report.evacuation_plan.shelter_audit.verification_counts.stale || 0}
                  </span>
                </div>
                <div className="p-2 bg-slate-100 border border-slate-300 rounded-xl">
                  <span className="text-[10px] font-bold text-slate-600 block uppercase">Unverified</span>
                  <span className="text-base font-extrabold text-slate-800">
                    {report.evacuation_plan.shelter_audit.verification_counts.unverified || 0}
                  </span>
                </div>
              </div>

              {/* Scope Disclaimer */}
              <div className="p-2 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-500 leading-snug">
                Verification confirms physical existence and location only. Capacity ({report.evacuation_plan.shelter_audit.total_capacity_beds} beds) and current occupancy are <b className="text-amber-800">DEMO DATA</b>.
              </div>
            </div>
          )}

          {/* Scenario / What-If Impact Card */}
          {report.scenario_analysis && (
            <div className="bg-white border border-purple-200 rounded-2xl p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between border-b border-purple-100 pb-2 gap-2">
                <div>
                  <h4 className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                    <CloudRain className="w-4 h-4 text-purple-600" />
                    <span>What-If Scenario Impact: {report.scenario_analysis.scenario_label || 'Demo Presets'}</span>
                  </h4>
                  <p className="text-[10px] text-slate-500">
                    Modelled risk-score shifts only (not flood probability, depth, or timing).
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-purple-100 text-purple-900 border border-purple-300 uppercase shrink-0">
                  SIMULATED
                </span>
              </div>

              {report.scenario_analysis.mode === 'list' ? (
                <div className="space-y-1.5">
                  {report.scenario_analysis.presets?.map((p) => (
                    <div key={p.id} className="p-2 rounded-lg bg-purple-50/60 border border-purple-200/80 text-[11px] flex items-center justify-between">
                      <span className="font-bold text-slate-800">{p.name}</span>
                      <span className="font-mono text-[10px] text-purple-900">
                        {p.rain_7d_mm} / {p.rain_15d_mm} / {p.rain_30d_mm} mm
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  {report.scenario_analysis.assumed_rainfall_mm && (
                    <div className="p-2.5 rounded-xl bg-purple-50 border border-purple-200 flex items-center justify-between flex-wrap gap-2 text-[11px]">
                      <span className="font-semibold text-purple-950">Assumed Rainfall Input:</span>
                      <span className="font-mono font-bold text-purple-900">
                        7d: {report.scenario_analysis.assumed_rainfall_mm.rain_7d_mm} mm | 15d: {report.scenario_analysis.assumed_rainfall_mm.rain_15d_mm} mm | 30d: {report.scenario_analysis.assumed_rainfall_mm.rain_30d_mm} mm
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2 bg-slate-50 border border-slate-200 rounded-xl">
                      <span className="text-[10px] font-bold text-slate-500 block uppercase">Zones Re-scored</span>
                      <span className="text-base font-extrabold text-slate-900">
                        {report.scenario_analysis.zones_rescored ?? 0}
                      </span>
                    </div>
                    <div className="p-2 bg-red-50 border border-red-200 rounded-xl">
                      <span className="text-[10px] font-bold text-red-700 block uppercase">High/Crit Change</span>
                      <span className="text-base font-extrabold text-red-900">
                        {(report.scenario_analysis.high_risk_zone_delta ?? 0) >= 0
                          ? `+${report.scenario_analysis.high_risk_zone_delta ?? 0}`
                          : report.scenario_analysis.high_risk_zone_delta}
                      </span>
                    </div>
                    <div className="p-2 bg-amber-50 border border-amber-200 rounded-xl">
                      <span className="text-[10px] font-bold text-amber-700 block uppercase">Mean Score Delta</span>
                      <span className="text-base font-extrabold text-amber-900">
                        {(report.scenario_analysis.mean_risk_score_change ?? 0) >= 0
                          ? `+${report.scenario_analysis.mean_risk_score_change ?? 0}`
                          : report.scenario_analysis.mean_risk_score_change}
                      </span>
                    </div>
                  </div>

                  {report.scenario_analysis.top_changed_zones?.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold uppercase text-slate-500">Top Zones by Score Shift:</span>
                      <div className="space-y-1">
                        {report.scenario_analysis.top_changed_zones.slice(0, 4).map((z, idx) => (
                          <div key={idx} className="flex items-center justify-between text-[11px] bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
                            <span className="font-bold text-slate-800">{z.zone_id}</span>
                            <span className="font-mono text-slate-600">
                              {z.baseline_score} -&gt; <b className="text-slate-900">{z.simulated_score}</b>{' '}
                              <span className="text-red-700 font-bold">({z.score_delta >= 0 ? `+${z.score_delta}` : z.score_delta})</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {report.scenario_analysis.shelters_in_newly_high_risk_zones?.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-950 space-y-1">
                      <span className="font-bold block">Shelters in Newly High-Risk Zones:</span>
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
                <p className="text-[10px] text-slate-500 italic leading-snug">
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
              <div className="bg-white border border-amber-300 rounded-2xl p-4 space-y-3 shadow-xs">
                <div className="flex items-center justify-between border-b border-amber-100 pb-2 gap-2">
                  <div>
                    <h4 className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                      <MessageSquareWarning className="w-4 h-4 text-amber-600" />
                      <span>Citizen Alert Drafts ({report.alert_drafts.zone_id})</span>
                    </h4>
                    <p className="text-[10px] text-slate-500">
                      Copy-only advisory drafts. No SMS/push send integration exists.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-300 uppercase">
                      {isSms ? 'SMS' : 'App Alert'}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 uppercase">
                      COPY ONLY
                    </span>
                  </div>
                </div>

                {/* Language Tabs */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                    {[
                      { id: 'en', label: 'English' },
                      { id: 'hi', label: 'Hindi' },
                      { id: 'as', label: 'Assamese' }
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setAlertLangTab(tab.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                          alertLangTab === tab.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {isSms && !isUnavailable && (
                    <span
                      className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                        overLimit
                          ? 'bg-red-50 text-red-800 border-red-300'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      }`}
                    >
                      {charCount} / 160 chars
                    </span>
                  )}
                </div>

                {/* Mandatory Warnings */}
                {report.alert_drafts.reviewer_warnings?.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1 text-[11px] text-amber-950">
                    {report.alert_drafts.reviewer_warnings.map((w, wi) => (
                      <p key={wi} className="leading-snug flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </p>
                    ))}
                  </div>
                )}

                {/* Draft Text Box */}
                <div className={`p-3 rounded-xl border text-xs space-y-2 ${
                  isRejected
                    ? 'bg-red-50 border-red-300 text-red-900'
                    : isUnavailable
                    ? 'bg-slate-50 border-slate-200 text-slate-500 italic'
                    : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}>
                  {activeDraft.scenario_label && !isUnavailable && (
                    <div className="text-[10px] font-bold uppercase text-purple-800 bg-purple-100 border border-purple-200 px-2 py-0.5 rounded inline-block">
                      {activeDraft.scenario_label}
                    </div>
                  )}

                  <p className="font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap select-all">
                    {activeDraft.message_text || 'No draft text available.'}
                  </p>

                  {!isUnavailable && (
                    <div className="pt-1.5 border-t border-slate-200 text-[10px] font-semibold text-slate-600 space-y-0.5">
                      <p>{activeDraft.review_label || 'MACHINE-DRAFTED - requires human review before sending'}</p>
                      {alertLangTab !== 'en' && (
                        <p>{activeDraft.translation_label || 'machine-translated, needs native-speaker review'}</p>
                      )}
                    </div>
                  )}
                </div>

                {/* Copy Button (Explicitly Copy-Only — NO Send button) */}
                {!isUnavailable && !isRejected && (
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyDraft(activeDraft.full_text || activeDraft.message_text, alertLangTab)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] transition"
                    >
                      {copiedLang === alertLangTab ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedLang === alertLangTab ? 'Copied Draft to Clipboard' : 'Copy Draft for Manual Review'}</span>
                    </button>
                    <span className="text-[10px] text-slate-500 italic">No automated send capability</span>
                  </div>
                )}

                {/* Reviewed-By Audit Log Form */}
                <form onSubmit={handleLogAlertReview} className="pt-2 border-t border-slate-200 space-y-2">
                  <label className="text-[10px] font-bold uppercase text-slate-600 block">
                    Human Review Audit Sign-Off (logs reviewer &amp; timestamp only):
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={reviewerName}
                      onChange={(e) => setReviewerName(e.target.value)}
                      placeholder="Reviewed by (Officer Name)"
                      className="flex-1 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                    <button
                      type="submit"
                      disabled={reviewLogging || reviewerName.trim().length < 2 || isUnavailable || isRejected}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-[11px] transition shrink-0"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>{reviewLogging ? 'Logging...' : 'Log Review'}</span>
                    </button>
                  </div>
                  {reviewError && <p className="text-[11px] text-red-700 font-medium">{reviewError}</p>}
                  {reviewReceipt && (
                    <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>
                        Audit #{reviewReceipt.audit_id} logged by <b>{reviewReceipt.reviewed_by}</b> at {reviewReceipt.reviewed_at} (copy-only).
                      </span>
                    </div>
                  )}
                </form>
              </div>
            );
          })()}

          {/* Tool Traces & Verified Data Sources Accordion */}
          {report.tool_traces && report.tool_traces.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
              <button
                type="button"
                onClick={() => setShowTraces(!showTraces)}
                className="w-full p-3.5 flex items-center justify-between text-xs font-bold text-slate-800 hover:bg-slate-100 transition"
              >
                <div className="flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-blue-600" />
                  <span>Tool Outputs & Verified Data Sources ({report.tool_traces.length})</span>
                </div>
                {showTraces ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
              </button>

              {showTraces && (
                <div className="p-3.5 pt-0 space-y-2 border-t border-slate-200/80">
                  {report.tool_traces.map((trace, i) => (
                    <div key={i} className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-1">
                      <div className="flex items-center justify-between text-[11px] gap-2">
                        <span className="font-bold text-blue-900 font-mono">{trace.tool_name}</span>
                        <div className="flex items-center gap-1.5">
                          {trace.data_status && (
                            <span className="text-[9px] uppercase font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200">
                              {trace.data_status}
                            </span>
                          )}
                          <span className="text-[10px] text-slate-500 font-mono">{trace.execution_time_ms} ms</span>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-700 font-medium">
                        {trace.output_summary}
                      </p>
                      <div className="flex items-center justify-between text-[10px] text-slate-400 pt-0.5 border-t border-slate-100">
                        <span>Agent: <b className="text-slate-600">{trace.agent}</b></span>
                        <span>Source: <b className="text-slate-600">{trace.data_source}</b></span>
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
