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
  RotateCcw,
  HelpCircle,
  Loader2,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { getRiskToken, getVerificationToken, PROVENANCE_BADGE } from '../tokens/statusTokens';

const QUICK_PLACES = [
  { name: 'Paltan Bazaar', lat: 26.1812, lon: 91.7510 },
  { name: 'Jalukbari', lat: 26.1445, lon: 91.6631 },
  { name: 'Dispur', lat: 26.1420, lon: 91.7898 }
];

function getRiskIcon(riskScore) {
  if (riskScore >= 75) return AlertOctagon;
  if (riskScore >= 25) return AlertTriangle;
  return ShieldCheck;
}

function getRiskSentence(riskScore) {
  if (riskScore >= 75) return 'Severe flood susceptibility under current conditions. Follow official alerts.';
  if (riskScore >= 50) return 'High flood susceptibility under current conditions. Follow official alerts.';
  if (riskScore >= 25) return 'Moderate flood susceptibility under current conditions. Follow official alerts.';
  return 'Lower modelled flood susceptibility under current conditions. Follow official alerts.';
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
  onStartOver
}) {
  const [stepsOpen, setStepsOpen] = useState(false);

  const recommendedList = (shelterRecommendations?.recommended_shelters || []).slice(0, 2);
  const topShelter = recommendedList[shelterIndex] || recommendedList[0] || null;
  const nearestRecommendedId = recommendedList.reduce((best, s) => {
    if (!best || Number(s.distance_km) < Number(best.distance_km)) return s;
    return best;
  }, null)?.id ?? null;
  const riskScore = userAreaRisk?.risk_score ?? 0;
  const riskTok = getRiskToken(riskScore);
  const RiskIcon = getRiskIcon(riskScore);

  const activeRouteSummary =
    routeMode === 'shortest'
      ? routeData?.routes?.shortest
      : routeData?.routes?.safe || (topShelter?.route_to_shelter?.geojson ? topShelter.route_to_shelter : null);
  const routeSteps = activeRouteSummary?.steps || [];

  const shelterVerStatus = topShelter?.data_status || topShelter?.verification_status;
  const verifyTok = getVerificationToken(shelterVerStatus);

  return (
    <div className="flex flex-col h-full w-full max-w-full bg-surface border-r border-line text-ink overflow-y-auto overflow-x-hidden text-base">
      {/* Step Progress Header */}
      <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-line bg-canvas sticky top-0 z-10">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-sm font-semibold text-brand">
            Step {step} of 3
          </span>
          {activeScenario?.isSimulated && (
            <span className={`px-2 py-0.5 rounded-control text-xs font-semibold ${PROVENANCE_BADGE.simulated}`}>
              Simulated
            </span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[1, 2, 3].map((s) => (
            <div
              key={s}
              className={`h-1.5 rounded-control transition-colors ${
                s <= step ? 'bg-brand' : 'bg-line'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Main Step Content */}
      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-6">
        {/* ================= STEP 1: WHERE ARE YOU? ================= */}
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-xl font-bold text-ink mb-1.5">
                Where are you?
              </h2>
              <p className="text-base text-ink-muted leading-relaxed">
                See your area&apos;s flood risk score and the nearest shelters.
              </p>
            </div>

            <button
              type="button"
              onClick={onUseCurrentLocation}
              disabled={locationLoading}
              className="w-full min-h-[48px] px-4 py-3 bg-brand hover:bg-brand-hover disabled:opacity-60 text-white text-base font-semibold rounded-control flex items-center justify-center gap-2.5 transition-colors"
            >
              {locationLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Finding your location...</span>
                </>
              ) : (
                <>
                  <MapPin className="w-5 h-5" />
                  <span>Use my current location</span>
                </>
              )}
            </button>

            {locationError && (
              <div className="p-3.5 rounded-panel bg-[#FFFBEB] border border-[#FCD34D] text-[#78350F] text-sm leading-relaxed space-y-1">
                <p className="font-semibold">Location could not be detected</p>
                <p>{locationError}</p>
              </div>
            )}

            <div>
              <p className="text-sm font-medium text-ink-muted mb-2.5">
                Or choose a Guwahati landmark:
              </p>
              <div className="flex flex-wrap gap-2">
                {QUICK_PLACES.map((place) => (
                  <button
                    key={place.name}
                    type="button"
                    onClick={() => onSelectPlace(place.lat, place.lon, place.name)}
                    className="min-h-[44px] px-3.5 py-2 bg-canvas hover:bg-subtle text-ink text-sm font-medium rounded-control border border-line transition-colors"
                  >
                    {place.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Plain-language orientation for steps 2 & 3 */}
            <div className="p-4 rounded-panel bg-canvas border border-line space-y-3">
              <h3 className="text-sm font-semibold text-ink">What happens next</h3>
              <ol className="space-y-2.5 text-sm text-ink-muted leading-snug">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-control bg-brand-soft text-brand border border-brand-border text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    <strong className="font-semibold text-ink">Check your risk score:</strong> See the 0–100 flood susceptibility score for your 1 km zone and its rainfall basis.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-control bg-brand-soft text-brand border border-brand-border text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    <strong className="font-semibold text-ink">Compare shelters and routes:</strong> View nearby relief shelters, verification status, and mapped road directions.
                  </span>
                </li>
              </ol>
            </div>
          </div>
        )}

        {/* ================= STEP 2: AREA FLOOD RISK SCORE ================= */}
        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-xl font-bold text-ink mb-1">
                Area flood risk score
              </h2>
              {userLocation?.label && (
                <p className="text-sm text-ink-muted flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-brand shrink-0" />
                  <span>Location: {userLocation.label}</span>
                </p>
              )}
            </div>

            {/* Result Card */}
            <div className={`p-4 sm:p-5 rounded-panel border space-y-3 ${riskTok.cardClass}`}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <RiskIcon className="w-5 h-5 shrink-0" />
                  <span className={`px-2.5 py-1 rounded-control text-xs font-semibold ${riskTok.badgeClass}`}>
                    {riskTok.label}
                  </span>
                </div>
                {userAreaRisk?.risk_score !== undefined && (
                  <span className="font-mono tabular-nums text-base font-bold">
                    {Math.round(userAreaRisk.risk_score)} / 100
                  </span>
                )}
              </div>

              <p className="text-base font-semibold leading-snug">
                {getRiskSentence(riskScore)}
              </p>

              <p className="text-xs leading-snug opacity-90">
                Risk score shows relative susceptibility, not flood probability or water depth.{' '}
                {activeScenario?.isSimulated
                  ? `Based on simulated scenario: ${activeScenario.name}.`
                  : 'Based on assumed moderate rainfall (demo data).'}
              </p>
            </div>

            <button
              type="button"
              onClick={onFindShelters}
              disabled={shelterLoading}
              className="w-full min-h-[48px] px-4 py-3 bg-brand hover:bg-brand-hover disabled:opacity-60 text-white text-base font-semibold rounded-control flex items-center justify-center gap-2 transition-colors"
            >
              {shelterLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Finding nearest shelters...</span>
                </>
              ) : (
                <>
                  <span>Find nearest shelters</span>
                  <ArrowRight className="w-5 h-5" />
                </>
              )}
            </button>

            {shelterError && (
              <div className="p-3.5 rounded-panel bg-emergency-soft border border-emergency-border text-emergency-ink text-sm">
                {shelterError}
              </div>
            )}

            <div className="text-center">
              <button
                type="button"
                onClick={() => onSetStep(1)}
                className="text-sm font-medium text-ink-muted hover:text-ink underline underline-offset-4 py-1.5 transition-colors"
              >
                Change location
              </button>
            </div>
          </div>
        )}

        {/* ================= STEP 3: NEARBY RELIEF SHELTERS ================= */}
        {step === 3 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-ink mb-1">
                Nearby relief shelters
              </h2>
              <p className="text-sm text-ink-muted">
                Showing {recommendedList.length === 1 ? '1 shelter' : `${recommendedList.length} shelters`} near your location.
              </p>
            </div>

            {shelterLoading ? (
              <div className="p-4 rounded-panel bg-canvas border border-line flex items-center gap-3 text-sm text-ink">
                <Loader2 className="w-5 h-5 animate-spin text-brand shrink-0" />
                <span>Looking up nearby shelters and road routes...</span>
              </div>
            ) : topShelter ? (
              <div className="space-y-3.5">
                <div className="p-4 rounded-panel bg-canvas border border-line space-y-3">
                  <div className="flex items-start gap-2.5">
                    <div className="w-9 h-9 rounded-control bg-brand-soft border border-brand-border flex items-center justify-center shrink-0">
                      <Home className="w-4 h-4 text-brand" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {topShelter.id === nearestRecommendedId ? (
                          <span className="px-2 py-0.5 rounded-control bg-[#ECFDF5] text-[#047857] border border-[#6EE7B7] text-xs font-semibold">
                            Nearest
                          </span>
                        ) : shelterIndex === 0 ? (
                          <span className="px-2 py-0.5 rounded-control bg-brand-soft text-brand border border-brand-border text-xs font-semibold">
                            Recommended
                          </span>
                        ) : null}
                        {shelterVerStatus && (
                          <span className={`px-2 py-0.5 rounded-control text-xs font-semibold inline-flex items-center gap-1 ${verifyTok.badgeClass}`}>
                            {verifyTok.key === 'verified' ? (
                              <ShieldCheck className="w-3.5 h-3.5" />
                            ) : verifyTok.key === 'stale' ? (
                              <Clock className="w-3.5 h-3.5" />
                            ) : (
                              <ShieldAlert className="w-3.5 h-3.5" />
                            )}
                            <span>{verifyTok.label}</span>
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-bold text-ink leading-snug mt-1.5 break-words">
                        {topShelter.name}
                      </h3>
                      <div className="text-sm text-ink-muted mt-1 flex items-center gap-1.5 flex-wrap">
                        <span className="text-[#047857] font-semibold">
                          {topShelter.available_capacity} beds listed · {topShelter.status}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded-control text-xs font-medium ${PROVENANCE_BADGE.demo}`}>
                          Capacity is demo data
                        </span>
                      </div>
                      {topShelter.safety_warning && (
                        <div className="mt-2 p-2 rounded-control bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E] text-xs flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{topShelter.safety_warning}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Distance & Estimated Time */}
                  <div className="grid grid-cols-2 gap-3 pt-3 border-t border-line">
                    <div>
                      <div className="text-xs text-ink-muted">Road distance</div>
                      <div className="text-base font-bold text-ink font-mono tabular-nums">
                        {activeRouteSummary?.total_distance_km ??
                          activeRouteSummary?.distance_km ??
                          topShelter.distance_km}{' '}
                        km
                      </div>
                      {activeRouteSummary?.total_distance_m && (
                        <div className="text-xs text-ink-muted">
                          ({Math.round(activeRouteSummary.total_distance_m)} m mapped roads)
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="text-xs text-ink-muted flex items-center gap-1.5 flex-wrap">
                        <span>Travel time</span>
                        <span className="px-1.5 py-0.5 rounded-control bg-brand-soft text-brand border border-brand-border text-xs font-medium">
                          Estimate
                        </span>
                      </div>
                      <div className="text-base font-bold text-ink font-mono tabular-nums">
                        ~{Math.round(
                          activeRouteSummary?.estimated_time_min ??
                            (topShelter.distance_km / 15) * 60
                        )}{' '}
                        mins
                      </div>
                      <div className="text-xs text-ink-muted">
                        Assumed {activeRouteSummary?.assumed_speed_kmh ?? 15} km/h
                      </div>
                    </div>
                  </div>

                  {/* Safe route vs Shortest route Toggle */}
                  <div className="pt-3 border-t border-line space-y-2">
                    <div className="grid grid-cols-2 gap-1.5 p-1 bg-subtle rounded-panel">
                      <button
                        type="button"
                        onClick={() => onShowSafestRoute(topShelter)}
                        disabled={routingLoading}
                        title="Safe route (lower modelled risk along mapped roads)"
                        className={`min-h-[44px] px-2.5 py-1.5 rounded-control text-xs sm:text-sm font-semibold transition-colors flex flex-col items-center justify-center leading-tight ${
                          routeMode === 'safe'
                            ? 'bg-safe text-white'
                            : 'bg-transparent text-ink hover:bg-surface'
                        }`}
                      >
                        <span className="flex items-center gap-1">
                          {routingLoading && routeMode === 'safe' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Navigation className="w-3.5 h-3.5" />
                          )}
                          <span>Safe route</span>
                        </span>
                        <span className={`text-xs font-normal ${routeMode === 'safe' ? 'text-white/90' : 'text-ink-muted'}`}>
                          Lower modelled risk
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onShowShortestRoute(topShelter)}
                        disabled={routingLoading}
                        title="Shortest road distance along mapped roads"
                        className={`min-h-[44px] px-2.5 py-1.5 rounded-control text-xs sm:text-sm font-semibold transition-colors flex flex-col items-center justify-center leading-tight ${
                          routeMode === 'shortest'
                            ? 'bg-brand text-white'
                            : 'bg-transparent text-ink hover:bg-surface'
                        }`}
                      >
                        <span className="flex items-center gap-1">
                          {routingLoading && routeMode === 'shortest' && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          )}
                          <span>Shortest route</span>
                        </span>
                        <span className={`text-xs font-normal ${routeMode === 'shortest' ? 'text-white/90' : 'text-ink-muted'}`}>
                          Distance only
                        </span>
                      </button>
                    </div>

                    {routeMode === 'shortest' && (
                      <div className="p-2.5 rounded-panel bg-[#FFFBEB] border border-[#FCD34D] text-[#78350F] text-xs leading-snug">
                        Showing shortest road distance path. This ignores modelled flood-risk zones.
                      </div>
                    )}
                  </div>

                  {/* Collapsible Turn-by-Turn Steps */}
                  {routeSteps.length > 0 && (
                    <div className="pt-2.5 border-t border-line">
                      <button
                        type="button"
                        onClick={() => setStepsOpen(!stepsOpen)}
                        className="w-full min-h-[42px] px-3 py-2 bg-surface hover:bg-subtle border border-line rounded-control text-sm font-semibold text-ink flex items-center justify-between transition-colors"
                      >
                        <span>Directions ({routeSteps.length} steps)</span>
                        {stepsOpen ? (
                          <ChevronUp className="w-4 h-4 text-ink-muted" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-ink-muted" />
                        )}
                      </button>

                      {stepsOpen && (
                        <div className="mt-2 bg-surface border border-line rounded-panel p-3 space-y-2 max-h-56 overflow-y-auto text-xs text-ink">
                          {routeData?.start?.snap_distance_m > 10 && (
                            <div className="pb-1.5 border-b border-line text-ink-muted">
                              • Proceed ~{Math.round(routeData.start.snap_distance_m)} m from your marked point to the nearest mapped road.
                            </div>
                          )}
                          <ol className="space-y-1.5 list-decimal list-inside">
                            {routeSteps.map((st) => (
                              <li key={st.step_number} className="leading-snug text-ink">
                                <span className="font-medium">{st.instruction}</span>
                              </li>
                            ))}
                          </ol>
                          {routeData?.destination?.snap_distance_m > 10 && (
                            <div className="pt-1.5 border-t border-line text-ink-muted">
                              • Continue ~{Math.round(routeData.destination.snap_distance_m)} m from the mapped road to the shelter.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Fixed Caution Line */}
                  <div className="p-3 rounded-panel bg-[#FFFBEB] border border-[#FCD34D] text-[#78350F] text-xs leading-snug">
                    Route follows mapped OpenStreetMap roads. Road conditions and flooding are not verified. Follow instructions from local authorities.
                  </div>

                  <div className="pt-2 border-t border-line text-sm text-ink">
                    National emergency helpline:{' '}
                    <a href="tel:112" className="text-brand underline font-semibold">
                      112
                    </a>
                  </div>
                </div>

                {routeError && (
                  <div className="p-3.5 rounded-panel bg-emergency-soft border border-emergency-border text-emergency-ink text-sm">
                    {routeError}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                  {recommendedList.length > 1 && (
                    <button
                      type="button"
                      onClick={onNextShelter}
                      className="min-h-[44px] px-3.5 py-2 bg-canvas hover:bg-subtle text-ink text-sm font-medium rounded-control border border-line transition-colors"
                    >
                      {shelterIndex === 0 ? 'See 2nd shelter' : 'Back to 1st shelter'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onStartOver}
                    className="min-h-[44px] px-3.5 py-2 text-ink-muted hover:text-ink text-sm font-medium underline underline-offset-4 flex items-center gap-1.5 transition-colors ml-auto"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Start over</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-panel bg-canvas border border-line space-y-3">
                <p className="text-sm sm:text-base text-ink">
                  No open shelters were found nearby right now. Call 112 in an emergency or use the SOS form to log a demo request.
                </p>
                <button
                  type="button"
                  onClick={onStartOver}
                  className="w-full min-h-[44px] px-4 py-2 bg-subtle hover:bg-line/70 text-ink text-sm font-semibold rounded-control border border-line transition-colors"
                >
                  Start over
                </button>
              </div>
            )}
          </div>
        )}

        {/* Footer: How calculated + Demo Notice */}
        <div className="pt-4 border-t border-line space-y-2.5">
          <button
            type="button"
            onClick={onOpenHowCalculated}
            className="w-full min-h-[44px] px-4 py-2 bg-canvas hover:bg-subtle text-ink text-sm font-semibold rounded-control border border-line flex items-center justify-center gap-2 transition-colors"
          >
            <HelpCircle className="w-4 h-4 text-brand shrink-0" />
            <span>How is this calculated?</span>
          </button>

          <div className="flex items-center justify-center gap-2 text-xs text-ink-muted text-center flex-wrap">
            <span className={`px-1.5 py-0.5 rounded-control text-xs font-semibold shrink-0 ${PROVENANCE_BADGE.demo}`}>
              Demo data
            </span>
            <span>Model trained on Assam data; scores are susceptibility estimates.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
