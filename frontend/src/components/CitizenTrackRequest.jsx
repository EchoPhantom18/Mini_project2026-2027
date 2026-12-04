import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  Phone,
  RefreshCw,
  Search,
  ShieldAlert,
  Truck
} from 'lucide-react';
import { trackSOSRequest } from '../api';
import { SOS_LIFECYCLE_STEPS, getSosDisplayLabel, getSosStageToken } from '../tokens/statusTokens';

function formatClockTime(isoString) {
  if (!isoString) return 'n/a';
  const normalized = isoString.endsWith('Z') ? isoString : `${isoString}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return 'n/a';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

export default function CitizenTrackRequest({ initialCode = '', onBack }) {
  const [inputCode, setInputCode] = useState(initialCode);
  const [activeCode, setActiveCode] = useState(initialCode);
  const [trackData, setTrackData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastCheckedAt, setLastCheckedAt] = useState(null);

  useEffect(() => {
    if (initialCode) {
      setInputCode(initialCode);
      setActiveCode(initialCode);
    }
  }, [initialCode]);

  const fetchStatus = useCallback(async (codeToLoad, { silent = false } = {}) => {
    const clean = (codeToLoad || '').trim().toUpperCase();
    if (!clean) {
      setErrorMsg('Enter your reference code (for example JLD-XXXX-XXXX).');
      setTrackData(null);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const data = await trackSOSRequest(clean);
      setTrackData(data);
      setErrorMsg('');
      setLastCheckedAt(new Date());
    } catch (err) {
      setTrackData(null);
      setErrorMsg(err?.message || 'Reference code not found. Check your code or submit a new demo SOS.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!activeCode) return undefined;
    fetchStatus(activeCode);
    const intervalId = window.setInterval(() => {
      fetchStatus(activeCode, { silent: true });
    }, 5000);
    return () => window.clearInterval(intervalId);
  }, [activeCode, fetchStatus]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const clean = inputCode.trim().toUpperCase();
    if (!clean) {
      setActiveCode('');
      setTrackData(null);
      setErrorMsg('Enter your reference code (for example JLD-XXXX-XXXX).');
      return;
    }
    setActiveCode(clean);
    fetchStatus(clean);
  };

  const timelineMap = new Map(
    (trackData?.timeline || []).map((item) => [item.status, item])
  );
  const currentStepIdx = trackData
    ? SOS_LIFECYCLE_STEPS.indexOf(trackData.status)
    : -1;
  const stageTok = trackData ? getSosStageToken(trackData.status) : null;

  const updatedLabelTime = trackData?.updated_at
    ? formatClockTime(trackData.updated_at)
    : lastCheckedAt
    ? lastCheckedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
    : 'n/a';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:text-brand-hover"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back</span>
        </button>
        <span className="text-xs text-ink-muted font-medium">Demo tracker</span>
      </div>

      <div>
        <h2 className="text-lg font-bold text-ink leading-tight">
          Track my request
        </h2>
        <p className="text-xs text-ink-muted mt-0.5">
          Check status using your SOS reference code.
        </p>
      </div>

      {/* Lookup Form */}
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <label htmlFor="sos-track-code" className="sr-only">
          SOS reference code
        </label>
        <input
          id="sos-track-code"
          type="text"
          value={inputCode}
          onChange={(e) => setInputCode(e.target.value.toUpperCase())}
          placeholder="JLD-XXXX-XXXX"
          className="flex-1 min-w-0 bg-surface border border-line rounded-control px-2.5 py-2 text-xs sm:text-sm font-mono text-ink placeholder:text-ink-muted/70 focus:border-brand"
        />
        <button
          type="submit"
          disabled={loading}
          className="min-h-[38px] px-3 py-2 bg-brand hover:bg-brand-hover disabled:opacity-60 text-white rounded-control text-xs font-semibold inline-flex items-center gap-1 shrink-0"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
          <span>Check</span>
        </button>
      </form>

      {/* Empty / Invalid Code State */}
      {errorMsg && (
        <div className="p-3 rounded-panel bg-[#FFFBEB] border border-[#FCD34D] text-[#78350F] text-xs leading-snug">
          {errorMsg}
        </div>
      )}

      {/* Initial Empty Helper */}
      {!trackData && !errorMsg && !loading && (
        <div className="p-3 rounded-panel bg-canvas border border-line text-xs text-ink-muted">
          No reference code selected yet. Submit a demo SOS request or enter your <span className="font-mono text-ink">JLD-...</span> code above.
        </div>
      )}

      {/* Active Tracked Status Card */}
      {trackData && (
        <div className="p-3.5 rounded-panel bg-canvas border border-line space-y-3">
          <div className="flex items-start justify-between gap-2 border-b border-line pb-2.5">
            <div className="min-w-0">
              <div className="text-[11px] text-ink-muted">Reference code</div>
              <div className="font-mono text-sm font-bold text-ink truncate">
                {trackData.reference_code}
              </div>
            </div>
            {stageTok && (
              <span className={`px-2 py-0.5 rounded-control text-xs font-semibold shrink-0 ${stageTok.badgeClass}`}>
                {trackData.status}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Last updated {updatedLabelTime}</span>
            </span>
            <button
              type="button"
              onClick={() => fetchStatus(trackData.reference_code)}
              disabled={loading}
              className="inline-flex items-center gap-1 font-semibold text-brand hover:text-brand-hover disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {trackData.assigned_team && (
            <div className="p-2.5 rounded-control bg-surface border border-line text-xs flex items-center gap-2">
              <Truck className="w-4 h-4 text-brand shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold text-ink truncate">{trackData.assigned_team}</div>
                <div className="text-ink-muted tabular-nums">
                  ETA (demo): {trackData.estimated_eta_min ? `${trackData.estimated_eta_min} min` : 'Not reported'}
                </div>
              </div>
            </div>
          )}

          {/* 5-Step Lifecycle Timeline */}
          <ol className="space-y-2 pt-1">
            {SOS_LIFECYCLE_STEPS.map((stepName, idx) => {
              const entry = timelineMap.get(stepName);
              const isReached = Boolean(entry) || (currentStepIdx >= 0 && idx <= currentStepIdx);
              const isCurrent = trackData.status === stepName;
              return (
                <li key={stepName} className="flex items-start gap-2.5 text-xs">
                  <span
                    className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center border shrink-0 ${
                      isCurrent
                        ? 'bg-brand border-brand text-white'
                        : isReached
                        ? 'bg-[#ECFDF5] border-[#6EE7B7] text-[#047857]'
                        : 'bg-surface border-line text-ink-muted'
                    }`}
                  >
                    {isReached ? <CheckCircle2 className="w-3 h-3" /> : <span className="w-1.5 h-1.5 rounded-full bg-line" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className={`font-medium ${isReached ? 'text-ink' : 'text-ink-muted'}`}>
                      {getSosDisplayLabel(stepName)}
                    </div>
                    {entry && (
                      <div className="text-[11px] text-ink-muted tabular-nums">
                        {formatClockTime(entry.changed_at)} · {entry.updated_by}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {/* Mandatory Demo & 112 Notice */}
      <div className="p-2.5 rounded-panel bg-[#FFFBEB] border border-[#FCD34D] text-[#78350F] text-xs leading-snug flex items-start gap-2">
        <ShieldAlert className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p>{trackData?.demo_notice || 'Demo status. No team is dispatched. In a real emergency, call 112.'}</p>
          <a href="tel:112" className="inline-flex items-center gap-1 font-bold underline text-[#78350F]">
            <Phone className="w-3 h-3" />
            <span>Call 112</span>
          </a>
        </div>
      </div>
    </div>
  );
}
