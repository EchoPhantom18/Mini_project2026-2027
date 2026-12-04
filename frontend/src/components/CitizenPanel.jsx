import React, { useState } from 'react';
import {
  MapPin,
  ShieldCheck,
  ShieldAlert,
  Clock,
  AlertTriangle,
  AlertOctagon,
  Home,
  Navigation,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Loader2,
  ChevronDown,
  ChevronUp,
  Phone
} from 'lucide-react';
import { CITIZEN_LANDMARKS, getRiskToken, getVerificationToken, getReliabilityToken, PROVENANCE_BADGE, formatReliabilityBasis, formatPercentileSummary } from '../tokens/statusTokens';
import CitizenStep1Overview from './CitizenStep1Overview';
import CitizenTrackRequest from './CitizenTrackRequest';

function getRiskIcon(riskScore) {
  if (riskScore >= 75) return AlertOctagon;
  if (riskScore >= 25) return AlertTriangle;
  return ShieldCheck;
}

export default function CitizenPanel({
  step,
  onSetStep,
  userLocation,
  locationLoading,
  locationError,
  onUseCurrentLocation,
  onSelectPlace,
  userAreaRisk,
  zonesSummary,
  zonesGeoJSON = null,
  verificationSummary = null,
  shelters = [],
  onFindShelters,
  shelterRecommendations,
  shelterIndex = 0,
  onNextShelter,
  shelterLoading,
  shelterError,
  routeData,
  routeMode,
  routingLoading,
  routeError,
  onShowSafestRoute,
  onShowShortestRoute,
  onOpenHowCalculated,
  activeScenario,
  onStartOver,
  isTrackingSOS = false,
  trackedReferenceCode = '',
  onOpenTracker,
  onCloseTracker,
  highlightedLandmark = null,
  onHighlightLandmark = null
}) {
  const [stepsOpen, setStepsOpen] = useState(false);

  const recommendedList = (shelterRecommendations?.recommended_shelters || []).slice(0, 2);
  const topShelter = recommendedList[shelterIndex] || recommendedList[0] || null;
  const matchedFullShelter = topShelter
    ? (shelters || []).find((s) => s.id === topShelter.id)
    : null;
  const nearestRecommendedId =
    recommendedList.reduce((best, s) => {
      if (!best || Number(s.distance_km) < Number(best.distance_km)) return s;
      return best;
    }, null)?.id ?? null;

  const riskScore = userAreaRisk?.risk_score ?? 0;
  const roundedScore = Math.round(riskScore);
  const riskTok = getRiskToken(riskScore);
  const RiskIcon = getRiskIcon(riskScore);

  const activeRouteSummary =
    routeMode === 'shortest'
      ? routeData?.routes?.shortest
      : routeData?.routes?.safe ||
        (topShelter?.route_to_shelter?.geojson ? topShelter.route_to_shelter : null);
  const routeSteps = activeRouteSummary?.steps || [];

  const shelterVerStatus = topShelter?.data_status || topShelter?.verification_status || 'unverified';
  const verifyTok = getVerificationToken(shelterVerStatus);
  const verificationSource =
    topShelter?.verification_source || matchedFullShelter?.verification_source || null;
  const verifiedBy =
    topShelter?.verified_by || matchedFullShelter?.verified_by || null;
  const verifiedDate =
    topShelter?.verified_date || matchedFullShelter?.verified_date || null;
  const verificationIsDemo = Boolean(
    topShelter?.verification_is_demo || matchedFullShelter?.verification_is_demo
  );
  const verificationReason =
    topShelter?.verification_reason ||
    matchedFullShelter?.verification_reason ||
    ((shelterVerStatus || '').toLowerCase() === 'verified'
      ? `Verified by ${verifiedBy || 'n/a'} on ${verifiedDate || 'n/a'}, source ${verificationSource || 'n/a'}`
      : (shelterVerStatus || '').toLowerCase() === 'stale'
      ? `Verified by ${verifiedBy || 'n/a'} on ${verifiedDate || 'n/a'}, source ${verificationSource || 'n/a'} (Stale)`
      : 'No verification record yet');
  const hasVerifiedSource =
    (shelterVerStatus || '').toLowerCase() === 'verified' && Boolean(verificationSource);

  const rainBasis = zonesSummary?.rain_inputs_mm;
  const rel = zonesSummary?.reliability;
  const shapDrivers = Array.isArray(userAreaRisk?.shap_drivers)
    ? userAreaRisk.shap_drivers.slice(0, 2)
    : [];

  const distKm =
    activeRouteSummary?.total_distance_km ??
    activeRouteSummary?.distance_km ??
    topShelter?.distance_km;
  const speedKmh = activeRouteSummary?.assumed_speed_kmh ?? 15;
  const estMins = topShelter
    ? Math.round(
        activeRouteSummary?.estimated_time_min ??
          (Number(topShelter.distance_km) / speedKmh) * 60
      )
    : null;

  return (
    <div className="flex flex-col h-full min-h-0 w-full max-w-full bg-surface border-r border-line text-ink overflow-hidden font-sans text-sm sm:text-base">
      {/* Compact Step Progress Header */}
      <div className="px-4 pt-2 sm:pt-2.5 pb-2 border-b border-line bg-canvas shrink-0">
        <div className="sm:hidden w-10 h-1 rounded-full bg-line mx-auto mb-1.5" aria-hidden="true" />
        <div className="flex items-center justify-between gap-2 mb-1.5 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-semibold text-brand tabular-nums shrink-0">
              {isTrackingSOS ? 'SOS tracker' : `${step}/3`}
            </span>
            <span className="text-xs font-semibold text-navy truncate">
              · {zonesSummary?.district || 'Kamrup Metropolitan'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {activeScenario?.isSimulated && (
              <span className={`px-1.5 py-0.5 rounded-control text-[11px] font-semibold ${PROVENANCE_BADGE.simulated}`}>
                Simulated
              </span>
            )}
            {!isTrackingSOS && onOpenTracker && (
              <button
                type="button"
                onClick={onOpenTracker}
                className="text-xs font-medium text-brand hover:text-brand-hover underline underline-offset-2 whitespace-nowrap"
              >
                Track my request
              </button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {[1, 2, 3].map((s) => (
            <div
              key={s}
              className={`h-1 rounded-control transition-colors ${
                s <= step ? 'bg-brand' : 'bg-line'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Main Step Content */}
      <div
        data-citizen-scroll-area="true"
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 py-2.5 flex flex-col gap-2.5"
      >
        {isTrackingSOS ? (
          <CitizenTrackRequest
            initialCode={trackedReferenceCode}
            onBack={onCloseTracker}
          />
        ) : (
        <>
        {/* ================= STEP 1: WHERE ARE YOU? ================= */}
        {step === 1 && (
          <div className="space-y-2.5">
            <h2 className="text-lg sm:text-xl font-bold text-navy leading-tight">
              Where are you?
            </h2>

            <button
              type="button"
              onClick={onUseCurrentLocation}
              disabled={locationLoading}
              className={`w-full min-h-[44px] px-4 py-2 bg-brand hover:bg-brand-hover disabled:opacity-60 text-white text-sm sm:text-base font-semibold rounded-control flex items-center justify-center gap-2 transition-colors ${
                !locationLoading && !userLocation ? 'cta-once-pulse' : ''
              }`}
            >
              {locationLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Locating...</span>
                </>
              ) : (
                <>
                  <MapPin className="w-4 h-4 shrink-0" />
                  <span>Use my location</span>
                </>
              )}
            </button>

            {locationError && (
              <div className="p-2.5 rounded-panel bg-[#FFFBEB] border border-[#FCD34D] text-[#78350F] text-xs leading-snug space-y-0.5">
                <p className="font-semibold">Location unavailable</p>
                <p>{locationError}</p>
              </div>
            )}

            <CitizenStep1Overview
              places={CITIZEN_LANDMARKS}
              zonesGeoJSON={zonesGeoJSON}
              shelters={shelters}
              verificationSummary={verificationSummary}
              highlightedLandmark={highlightedLandmark}
              onHighlightLandmark={onHighlightLandmark}
              onSelectPlace={onSelectPlace}
            />
          </div>
        )}

        {/* ================= STEP 2: FLOOD RISK SCORE ================= */}
        {step === 2 && (
          <div className="space-y-3">
            <div className="space-y-1">
              <h2 className="text-lg sm:text-xl font-bold text-ink leading-tight">
                Flood risk score
              </h2>
              <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                <span className="text-ink-muted flex items-center gap-1 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-brand shrink-0" />
                  <span className="truncate">{userLocation?.label || 'Selected point'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => onSetStep(1)}
                  className="text-brand hover:text-brand-hover underline underline-offset-2 font-medium shrink-0"
                >
                  Change
                </button>
              </div>
              {locationError && (
                <p className="text-[11px] text-ink-muted leading-snug">
                  {locationError}
                </p>
              )}
            </div>

            {/* Score Card */}
            <div className={`p-3.5 rounded-panel border space-y-2.5 ${riskTok.cardClass}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-bold tabular-nums leading-none">
                    {roundedScore}
                  </span>
                  <span className="text-xs font-medium opacity-80 tabular-nums">/ 100</span>
                </div>
                <span className={`px-2 py-0.5 rounded-control text-xs font-semibold inline-flex items-center gap-1 ${riskTok.badgeClass}`}>
                  <RiskIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{riskTok.authorityLabel || riskTok.label}</span>
                </span>
              </div>

              {/* Thin Score Bar */}
              <div className="w-full h-1.5 rounded-control bg-surface/70 overflow-hidden border border-line/50">
                <div
                  className="h-full rounded-control"
                  style={{
                    width: `${Math.min(100, Math.max(0, roundedScore))}%`,
                    backgroundColor: riskTok.hex
                  }}
                />
              </div>

              {/* Main Factors Row (ONLY shown if API returns SHAP drivers) */}
              {shapDrivers.length > 0 && (
                <div className="pt-1 border-t border-line/40 flex items-center justify-between gap-2 flex-wrap text-xs">
                  <span className="font-semibold">Main factors</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {shapDrivers.map((d, i) => (
                      <span key={i} className="inline-flex items-center gap-0.5 font-medium">
                        {d.impact_direction === 'increases_risk' ? (
                          <ArrowUp className="w-3 h-3 shrink-0" />
                        ) : (
                          <ArrowDown className="w-3 h-3 shrink-0" />
                        )}
                        <span>{d.feature}</span>
                      </span>
                    ))}
                    <span className="px-1.5 py-0.5 rounded-control bg-surface border border-line text-[11px] font-medium text-ink-muted">
                      model
                    </span>
                  </div>
                </div>
              )}

              <div className="space-y-1 text-xs leading-snug pt-0.5">
                {(activeScenario?.isSimulated || rainBasis) && (
                  <p className="truncate">
                    {activeScenario?.isSimulated
                      ? `Simulated: ${activeScenario.name}`
                      : `Rainfall: ${Math.round(rainBasis['7d'])} / ${Math.round(rainBasis['15d'])} / ${Math.round(rainBasis['30d'])} mm (assumed)`}
                  </p>
                )}

                {rel?.reliability_label && (
                  <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <span>Reliability:</span>
                      <span className={`px-1.5 py-0.5 rounded-control text-[11px] font-semibold ${getReliabilityToken(rel.reliability_label).badgeClass}`}>
                        {rel.reliability_label}
                      </span>
                      <span className="text-[11px] opacity-90 truncate">
                        {rel.fold_context?.fold_auc != null
                          ? `(${formatReliabilityBasis(rel.reliability_basis, { compact: true })} · Fold ${rel.fold_context.fold} AUC ${Number(rel.fold_context.fold_auc).toFixed(3)})`
                          : rel.metric_value != null
                          ? `(AUC ${Number(rel.metric_value).toFixed(3)})`
                          : ''}
                      </span>
                    </div>
                    {userAreaRisk?.percentile_rank != null && (
                      <span className="text-[11px] font-medium tabular-nums shrink-0">
                        {formatPercentileSummary(userAreaRisk.percentile_rank)}
                      </span>
                    )}
                  </div>
                )}

                <p className="font-medium">
                  Susceptibility, not flood probability.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onFindShelters}
              disabled={shelterLoading}
              className="w-full min-h-[44px] px-4 py-2.5 bg-brand hover:bg-brand-hover disabled:opacity-60 text-white text-sm sm:text-base font-semibold rounded-control flex items-center justify-center gap-2 transition-colors"
            >
              {shelterLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Finding shelters...</span>
                </>
              ) : (
                <>
                  <span>Find shelters</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </>
              )}
            </button>

            {shelterError && (
              <div className="p-2.5 rounded-panel bg-emergency-soft border border-emergency-border text-emergency-ink text-xs">
                {shelterError}
              </div>
            )}
          </div>
        )}

        {/* ================= STEP 3: NEAREST SHELTER ================= */}
        {step === 3 && (
          <div className="space-y-2.5">
            <h2 className="text-lg sm:text-xl font-bold text-ink leading-tight">
              Nearest shelter
            </h2>

            {shelterLoading ? (
              <div className="p-3.5 rounded-panel bg-canvas border border-line flex items-center gap-2.5 text-xs sm:text-sm text-ink">
                <Loader2 className="w-4 h-4 animate-spin text-brand shrink-0" />
                <span>Loading shelters &amp; routes...</span>
              </div>
            ) : topShelter ? (
              <div className="space-y-2.5">
                <div className="p-3 rounded-panel bg-canvas border border-line space-y-2.5">
                  <div className="flex items-start gap-2">
                    <div className="w-8 h-8 rounded-control bg-brand-soft border border-brand-border flex items-center justify-center shrink-0">
                      <Home className="w-4 h-4 text-brand" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {(topShelter.id === nearestRecommendedId || shelterIndex === 0) && (
                          <span className="px-1.5 py-0.5 rounded-control bg-brand-soft text-brand border border-brand-border text-[11px] font-semibold">
                            Recommended
                          </span>
                        )}
                        {shelterVerStatus && (
                          <span className={`px-1.5 py-0.5 rounded-control text-[11px] font-semibold inline-flex items-center gap-1 ${verifyTok.badgeClass}`}>
                            {verifyTok.key === 'verified' ? (
                              <ShieldCheck className="w-3 h-3" />
                            ) : verifyTok.key === 'stale' ? (
                              <Clock className="w-3 h-3" />
                            ) : (
                              <ShieldAlert className="w-3 h-3" />
                            )}
                            <span>{verifyTok.label}</span>
                          </span>
                        )}
                        {hasVerifiedSource && (
                          <span className="px-1.5 py-0.5 rounded-control bg-[#ECFDF5] text-[#047857] border border-[#6EE7B7] text-[11px] font-semibold">
                            {topShelter.status}
                          </span>
                        )}
                        {verificationIsDemo && (
                          <span className={`px-1.5 py-0.5 rounded-control text-[11px] font-semibold ${PROVENANCE_BADGE.demo}`}>
                            Demo
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm sm:text-base font-bold text-ink leading-snug mt-1 break-words">
                        {topShelter.name}
                      </h3>
                      <p className="text-[11px] text-ink-muted leading-snug mt-0.5">
                        {verificationReason}
                      </p>
                    </div>
                  </div>

                  {topShelter.safety_warning && (
                    <div className="p-2 rounded-control bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E] text-xs flex items-start gap-1.5 leading-snug">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{topShelter.safety_warning}</span>
                    </div>
                  )}

                  {/* 3-Column Stats Row: km, min*, beds† */}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-line text-center">
                    <div className="bg-surface rounded-control border border-line px-1.5 py-1.5">
                      <div className="text-sm sm:text-base font-bold text-ink tabular-nums leading-tight">
                        {distKm} km
                      </div>
                      <div className="text-[11px] text-ink-muted">Road</div>
                    </div>
                    <div className="bg-surface rounded-control border border-line px-1.5 py-1.5">
                      <div className="text-sm sm:text-base font-bold text-ink tabular-nums leading-tight">
                        {estMins} min*
                      </div>
                      <div className="text-[11px] text-ink-muted">Travel</div>
                    </div>
                    <div className="bg-surface rounded-control border border-line px-1.5 py-1.5">
                      <div className="text-sm sm:text-base font-bold text-ink tabular-nums leading-tight">
                        {topShelter.capacity ?? 'n/a'} beds†
                      </div>
                      <div className="text-[11px] text-ink-muted">Capacity (demo)</div>
                    </div>
                  </div>

                  {/* Occupancy line (never inferred from capacity) */}
                  <div className="text-[11px] text-ink-muted bg-surface rounded-control border border-line px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="font-medium text-ink">Occupancy:</span>
                    {topShelter.occupancy_status === 'reported' && topShelter.reported_occupancy != null ? (
                      <span className="tabular-nums text-right">
                        {topShelter.reported_occupancy} · Manually reported, as of{' '}
                        {topShelter.occupancy_reported_at
                          ? new Date(
                              topShelter.occupancy_reported_at.endsWith('Z')
                                ? topShelter.occupancy_reported_at
                                : `${topShelter.occupancy_reported_at}Z`
                            ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
                          : 'n/a'}
                      </span>
                    ) : (
                      <span>Not tracked</span>
                    )}
                  </div>

                  {/* Route Mode Toggle */}
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-2 gap-1 p-1 bg-subtle rounded-control">
                      <button
                        type="button"
                        onClick={() => onShowSafestRoute(topShelter)}
                        disabled={routingLoading}
                        className={`min-h-[38px] px-2 py-1 rounded-control text-xs font-semibold transition-colors flex items-center justify-center gap-1 ${
                          routeMode === 'safe'
                            ? 'bg-safe text-white'
                            : 'bg-transparent text-ink hover:bg-surface'
                        }`}
                      >
                        {routingLoading && routeMode === 'safe' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          <Navigation className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>Lower-risk route</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onShowShortestRoute(topShelter)}
                        disabled={routingLoading}
                        className={`min-h-[38px] px-2 py-1 rounded-control text-xs font-semibold transition-colors flex items-center justify-center gap-1 ${
                          routeMode === 'shortest'
                            ? 'bg-brand text-white'
                            : 'bg-transparent text-ink hover:bg-surface'
                        }`}
                      >
                        {routingLoading && routeMode === 'shortest' && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        )}
                        <span>Shortest</span>
                      </button>
                    </div>

                    {routeMode === 'shortest' && (
                      <p className="text-[11px] text-[#78350F] bg-[#FFFBEB] border border-[#FCD34D] rounded-control px-2 py-1 leading-snug">
                        Ignores modelled flood-risk zones.
                      </p>
                    )}
                  </div>

                  {/* Collapsed Directions */}
                  {routeSteps.length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setStepsOpen(!stepsOpen)}
                        className="w-full min-h-[38px] px-3 py-1.5 bg-surface hover:bg-subtle border border-line rounded-control text-xs font-semibold text-ink flex items-center justify-between transition-colors"
                      >
                        <span>Directions ({routeSteps.length})</span>
                        {stepsOpen ? (
                          <ChevronUp className="w-4 h-4 text-ink-muted" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-ink-muted" />
                        )}
                      </button>

                      {stepsOpen && (
                        <div className="mt-1.5 bg-surface border border-line rounded-control p-2.5 space-y-1.5 max-h-44 overflow-y-auto text-xs text-ink">
                          {routeData?.start?.snap_distance_m > 10 && (
                            <div className="pb-1 border-b border-line text-ink-muted tabular-nums">
                              To road: ~{Math.round(routeData.start.snap_distance_m)} m
                            </div>
                          )}
                          <ol className="space-y-1 list-decimal list-inside">
                            {routeSteps.map((st) => (
                              <li key={st.step_number} className="leading-snug text-ink">
                                <span>{st.instruction}</span>
                              </li>
                            ))}
                          </ol>
                          {routeData?.destination?.snap_distance_m > 10 && (
                            <div className="pt-1 border-t border-line text-ink-muted tabular-nums">
                              From road: ~{Math.round(routeData.destination.snap_distance_m)} m
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* One-Line Caution & Footnotes */}
                  <div className="text-[11px] text-ink-muted space-y-0.5 leading-snug">
                    <p className="text-[#78350F] font-medium">
                      Mapped roads only; conditions unverified.
                    </p>
                    <p className="tabular-nums">
                      * estimate at {speedKmh} km/h · † demo data
                    </p>
                  </div>
                </div>

                {routeError && (
                  <div className="p-2.5 rounded-panel bg-emergency-soft border border-emergency-border text-emergency-ink text-xs">
                    {routeError}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  {recommendedList.length > 1 && (
                    <button
                      type="button"
                      onClick={onNextShelter}
                      className="min-h-[38px] px-3 py-1.5 bg-canvas hover:bg-subtle text-ink text-xs font-semibold rounded-control border border-line transition-colors"
                    >
                      {shelterIndex === 0 ? 'Next shelter' : 'First shelter'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onStartOver}
                    className="min-h-[38px] px-2.5 py-1.5 text-ink-muted hover:text-ink text-xs font-medium underline underline-offset-4 flex items-center gap-1 transition-colors ml-auto"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Start over</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-panel bg-canvas border border-line space-y-2.5">
                <p className="text-xs sm:text-sm text-ink">
                  No nearby shelters found. Call 112 in an emergency.
                </p>
                <button
                  type="button"
                  onClick={onStartOver}
                  className="w-full min-h-[40px] px-3 py-1.5 bg-subtle hover:bg-line/70 text-ink text-xs font-semibold rounded-control border border-line transition-colors"
                >
                  Start over
                </button>
              </div>
            )}
          </div>
        )}
        </>
        )}
      </div>

      {/* Pinned Panel Footer Links + Shared Footer Across All Steps */}
      <div className="px-4 py-2 border-t border-line bg-canvas shrink-0 space-y-1 text-xs text-ink-muted">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenHowCalculated}
            className="font-medium text-brand hover:text-brand-hover underline underline-offset-4 transition-colors truncate"
          >
            How is this calculated?
          </button>
          <a
            href="tel:112"
            className="inline-flex items-center gap-1 font-semibold text-brand hover:text-brand-hover underline shrink-0"
          >
            <Phone className="w-3 h-3" />
            <span>Emergency: 112</span>
          </a>
        </div>
        <div className="text-[11px] text-ink-muted truncate">
          Demo · Susceptibility estimate
        </div>
      </div>
    </div>
  );
}
