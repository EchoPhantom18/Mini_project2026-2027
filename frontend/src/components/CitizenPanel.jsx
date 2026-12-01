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

const QUICK_PLACES = [
  { name: 'Paltan Bazaar', lat: 26.1812, lon: 91.7510 },
  { name: 'Jalukbari', lat: 26.1445, lon: 91.6631 },
  { name: 'Dispur', lat: 26.1420, lon: 91.7898 }
];

function getRiskDetails(riskScore) {
  if (riskScore >= 75) {
    return {
      badge: 'SEVERE RISK',
      sentence: 'Severe risk under current assumptions. Follow official alerts.',
      cardClass: 'bg-red-50 border-red-300 text-red-950',
      badgeClass: 'bg-red-600 text-white',
      Icon: AlertOctagon
    };
  }
  if (riskScore >= 50) {
    return {
      badge: 'HIGH RISK',
      sentence: 'High risk under current assumptions. Follow official alerts.',
      cardClass: 'bg-orange-50 border-orange-300 text-orange-950',
      badgeClass: 'bg-orange-600 text-white',
      Icon: AlertTriangle
    };
  }
  if (riskScore >= 25) {
    return {
      badge: 'MODERATE RISK',
      sentence: 'Moderate risk under current assumptions. Follow official alerts.',
      cardClass: 'bg-amber-50 border-amber-300 text-amber-950',
      badgeClass: 'bg-amber-500 text-slate-950',
      Icon: AlertTriangle
    };
  }
  return {
    badge: 'LOW RISK',
    sentence: 'Low risk under current assumptions. Follow official alerts.',
    cardClass: 'bg-emerald-50 border-emerald-300 text-emerald-950',
    badgeClass: 'bg-emerald-600 text-white',
    Icon: ShieldCheck
  };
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
  const riskInfo = getRiskDetails(userAreaRisk?.risk_score ?? 0);
  const RiskIcon = riskInfo.Icon;

  const activeRouteSummary =
    routeMode === 'shortest'
      ? routeData?.routes?.shortest
      : routeData?.routes?.safe || (topShelter?.route_to_shelter?.geojson ? topShelter.route_to_shelter : null);
  const routeSteps = activeRouteSummary?.steps || [];

  return (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 text-slate-900 overflow-y-auto text-base">
      {/* Progress Bar */}
      <div className="px-5 pt-4 pb-3 border-b border-slate-200 bg-slate-50/90 sticky top-0 z-10 backdrop-blur">
        <div className="flex items-center justify-between mb-2">
          <span className="text-base font-semibold text-blue-700">
            Step {step} of 3
          </span>
          {activeScenario?.isSimulated && (
            <span className="px-2 py-0.5 rounded text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300 uppercase">
              SIMULATED
            </span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[1, 2, 3].map((s) => (
            <div
              key={s}
              className={`h-2 rounded-full transition-all ${
                s <= step ? 'bg-blue-600' : 'bg-slate-200'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Main Step Content */}
      <div className="p-5 flex-1 flex flex-col justify-between gap-6">
        {/* ================= STEP 1: WHERE ARE YOU? ================= */}
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 mb-2">
                Where are you?
              </h2>
              <p className="text-base text-slate-600 leading-relaxed">
                Share your location so we can check if your area is safe from flooding.
              </p>
            </div>

            <button
              onClick={onUseCurrentLocation}
              disabled={locationLoading}
              className="w-full min-h-[52px] px-5 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-base font-semibold rounded-xl flex items-center justify-center gap-3 shadow-md hover:shadow-lg transition active:scale-[0.99]"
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

            <div className="text-center">
              <span className="text-sm text-slate-500">
                Prefer choosing manually?{' '}
                <span className="text-blue-600 hover:text-blue-700 font-medium underline cursor-pointer">
                  Tap anywhere on the map
                </span>
              </span>
            </div>

            {locationError && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-sm leading-relaxed space-y-1">
                <p className="font-semibold text-amber-950">Location access not available</p>
                <p>{locationError}</p>
              </div>
            )}

            <div className="pt-1">
              <p className="text-base text-slate-600 mb-3">
                Or pick a place in Guwahati:
              </p>
              <div className="flex flex-wrap gap-2.5">
                {QUICK_PLACES.map((place) => (
                  <button
                    key={place.name}
                    onClick={() => onSelectPlace(place.lat, place.lon, place.name)}
                    className="min-h-[48px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-base font-medium rounded-xl border border-slate-300 transition"
                  >
                    {place.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================= STEP 2: YOUR SAFETY ================= */}
        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 mb-1">
                Your safety
              </h2>
              {userLocation?.label && (
                <p className="text-base text-slate-600 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Location: {userLocation.label}</span>
                </p>
              )}
            </div>

            {/* Result Card: Risk level ONCE (badge + one short sentence) + small basis line */}
            <div className={`p-5 rounded-2xl border-2 space-y-3 ${riskInfo.cardClass}`}>
              <div className="flex items-center gap-2">
                <RiskIcon className="w-6 h-6 shrink-0" />
                <span className={`px-3 py-1 rounded-full text-sm font-bold tracking-wide uppercase ${riskInfo.badgeClass}`}>
                  {riskInfo.badge}
                </span>
              </div>

              <p className="text-lg font-semibold leading-snug">
                {riskInfo.sentence}
              </p>

              <p className="text-sm opacity-80">
                {activeScenario?.isSimulated
                  ? `Based on: ${activeScenario.name} (demo)`
                  : 'Based on: assumed moderate rainfall (demo)'}
              </p>
            </div>

            {/* One Primary Button */}
            <button
              onClick={onFindShelters}
              disabled={shelterLoading}
              className="w-full min-h-[52px] px-5 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white text-base font-semibold rounded-xl flex items-center justify-center gap-2.5 shadow-sm transition"
            >
              {shelterLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Finding nearest safe shelter...</span>
                </>
              ) : (
                <>
                  <span>Find nearest safe shelter</span>
                  <ArrowRight className="w-5 h-5" />
                </>
              )}
            </button>

            {shelterError && (
              <div className="p-4 rounded-xl bg-red-50 border border-red-300 text-red-900 text-base">
                {shelterError}
              </div>
            )}

            {/* Small text link for Change my location */}
            <div className="text-center">
              <button
                onClick={() => onSetStep(1)}
                className="text-base text-slate-600 hover:text-slate-900 underline underline-offset-4 py-1 transition"
              >
                Change my location
              </button>
            </div>
          </div>
        )}

        {/* ================= STEP 3: NEAREST RELIEF SHELTER ================= */}
        {step === 3 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mb-1">
                Recommended relief shelter
              </h2>
              <p className="text-sm sm:text-base text-slate-600">
                Showing {recommendedList.length === 1 ? 'the nearest' : '2 nearest'} mapped shelters.
              </p>
            </div>

            {shelterLoading ? (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-center gap-3 text-sm sm:text-base text-slate-700">
                <Loader2 className="w-6 h-6 animate-spin text-blue-600 shrink-0" />
                <span>Looking for nearby shelters...</span>
              </div>
            ) : topShelter ? (
              <div className="space-y-3.5">
                {/* Summary Card */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-blue-100 border border-blue-200 flex items-center justify-center shrink-0">
                      <Home className="w-5 h-5 text-blue-700" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {shelterIndex === 0 && (
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-bold uppercase">
                            Nearest
                          </span>
                        )}
                        {(topShelter.data_status || topShelter.verification_status) && (
                          <span
                            className={`px-2 py-0.5 rounded border text-[11px] font-bold uppercase inline-flex items-center gap-1 ${
                              (topShelter.data_status || topShelter.verification_status) === 'verified'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                : (topShelter.data_status || topShelter.verification_status) === 'stale'
                                ? 'bg-amber-50 text-amber-800 border-amber-300'
                                : 'bg-slate-100 text-slate-700 border-slate-300'
                            }`}
                          >
                            {(topShelter.data_status || topShelter.verification_status) === 'verified' ? (
                              <ShieldCheck className="w-3 h-3" />
                            ) : (topShelter.data_status || topShelter.verification_status) === 'stale' ? (
                              <Clock className="w-3 h-3" />
                            ) : (
                              <ShieldAlert className="w-3 h-3" />
                            )}
                            <span>{topShelter.data_status || topShelter.verification_status}</span>
                          </span>
                        )}
                      </div>
                      <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug mt-1 break-words">
                        {topShelter.name}
                      </h3>
                      <p className="text-sm text-slate-700 font-medium mt-1 flex items-center gap-1.5 flex-wrap">
                        <span className="text-emerald-700 font-semibold">
                          {topShelter.available_capacity} beds available · {topShelter.status}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-semibold">
                          capacity is demo data
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Distance & Estimated Time */}
                  <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-slate-200">
                    <div>
                      <div className="text-xs text-slate-500">Road distance</div>
                      <div className="text-base sm:text-lg font-bold text-slate-900">
                        {activeRouteSummary?.total_distance_km ??
                          activeRouteSummary?.distance_km ??
                          topShelter.distance_km}{' '}
                        km
                      </div>
                      {activeRouteSummary?.total_distance_m && (
                        <div className="text-[11px] text-slate-500">
                          ({Math.round(activeRouteSummary.total_distance_m)} m mapped roads)
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 flex items-center gap-1 flex-wrap">
                        <span>Estimated time</span>
                        <span className="px-1.5 py-0.2 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-bold uppercase">
                          Estimate
                        </span>
                      </div>
                      <div className="text-base sm:text-lg font-bold text-slate-900">
                        ~{Math.round(
                          activeRouteSummary?.estimated_time_min ??
                            (topShelter.distance_km / 15) * 60
                        )}{' '}
                        mins
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Assumed {activeRouteSummary?.assumed_speed_kmh ?? 15} km/h
                      </div>
                    </div>
                  </div>

                  {/* Safe route vs Shortest route Toggle */}
                  <div className="pt-2.5 border-t border-slate-200 space-y-2">
                    <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/80 rounded-xl">
                      <button
                        type="button"
                        onClick={() => onShowSafestRoute(topShelter)}
                        disabled={routingLoading}
                        title="Safe route (lower modelled risk along mapped roads)"
                        className={`min-h-[44px] px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition flex flex-col items-center justify-center leading-tight ${
                          routeMode === 'safe'
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'bg-transparent text-slate-700 hover:bg-white/70'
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
                        <span
                          className={`text-[10px] font-normal ${
                            routeMode === 'safe' ? 'text-emerald-50' : 'text-slate-500'
                          }`}
                        >
                          lower modelled risk
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onShowShortestRoute(topShelter)}
                        disabled={routingLoading}
                        title="Shortest road distance along mapped roads"
                        className={`min-h-[44px] px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition flex flex-col items-center justify-center leading-tight ${
                          routeMode === 'shortest'
                            ? 'bg-blue-600 text-white shadow-sm'
                            : 'bg-transparent text-slate-700 hover:bg-white/70'
                        }`}
                      >
                        <span className="flex items-center gap-1">
                          {routingLoading && routeMode === 'shortest' && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          )}
                          <span>Shortest route</span>
                        </span>
                        <span
                          className={`text-[10px] font-normal ${
                            routeMode === 'shortest' ? 'text-blue-50' : 'text-slate-500'
                          }`}
                        >
                          distance only
                        </span>
                      </button>
                    </div>

                    {routeMode === 'shortest' && (
                      <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs leading-snug">
                        Showing shortest road distance path. This path ignores modelled flood-risk zones.
                      </div>
                    )}
                  </div>

                  {/* Collapsible Turn-by-Turn Steps */}
                  {routeSteps.length > 0 && (
                    <div className="pt-2 border-t border-slate-200">
                      <button
                        type="button"
                        onClick={() => setStepsOpen(!stepsOpen)}
                        className="w-full min-h-[40px] px-3 py-2 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl text-xs sm:text-sm font-semibold text-slate-800 flex items-center justify-between transition"
                      >
                        <span>Directions ({routeSteps.length} steps)</span>
                        {stepsOpen ? (
                          <ChevronUp className="w-4 h-4 text-slate-500" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-500" />
                        )}
                      </button>

                      {stepsOpen && (
                        <div className="mt-2 bg-white border border-slate-200 rounded-xl p-2.5 space-y-2 max-h-56 overflow-y-auto text-xs text-slate-700">
                          {routeData?.start?.snap_distance_m > 10 && (
                            <div className="pb-1.5 border-b border-slate-100 text-slate-600">
                              • Proceed ~{Math.round(routeData.start.snap_distance_m)} m from your marked point to the nearest mapped road.
                            </div>
                          )}
                          <ol className="space-y-1.5 list-decimal list-inside">
                            {routeSteps.map((st) => (
                              <li key={st.step_number} className="leading-snug text-slate-800">
                                <span className="font-medium">{st.instruction}</span>
                              </li>
                            ))}
                          </ol>
                          {routeData?.destination?.snap_distance_m > 10 && (
                            <div className="pt-1.5 border-t border-slate-100 text-slate-600">
                              • Continue ~{Math.round(routeData.destination.snap_distance_m)} m from the mapped road to the shelter.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Fixed Caution Line */}
                  <div className="p-2.5 rounded-xl bg-amber-50/90 border border-amber-300 text-amber-950 text-xs leading-snug">
                    Route follows mapped OpenStreetMap roads. Road conditions and flooding are not verified. Follow instructions from local authorities.
                  </div>

                  <div className="pt-2 border-t border-slate-200 text-sm sm:text-base text-slate-700">
                    National Emergency Helpline:{' '}
                    <a
                      href="tel:112"
                      className="text-blue-700 underline font-semibold"
                    >
                      112
                    </a>
                  </div>
                </div>

                {routeError && (
                  <div className="p-3.5 rounded-xl bg-red-50 border border-red-300 text-red-900 text-sm">
                    {routeError}
                  </div>
                )}

                {/* Secondary actions */}
                <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                  {recommendedList.length > 1 && (
                    <button
                      onClick={onNextShelter}
                      className="min-h-[44px] px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm sm:text-base font-medium rounded-xl border border-slate-300 transition"
                    >
                      {shelterIndex === 0 ? 'See 2nd nearest' : 'Back to nearest'}
                    </button>
                  )}
                  <button
                    onClick={onStartOver}
                    className="min-h-[44px] px-3.5 py-2 text-slate-600 hover:text-slate-900 text-sm sm:text-base font-medium underline underline-offset-4 flex items-center gap-1.5 transition ml-auto"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Start over</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
                <p className="text-base text-slate-800">
                  We could not find an open shelter nearby right now. Please call 112 or press the SOS button.
                </p>
                <button
                  onClick={onStartOver}
                  className="w-full min-h-[48px] px-4 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-900 text-base font-medium rounded-xl transition"
                >
                  Start over
                </button>
              </div>
            )}
          </div>
        )}

        {/* ================= FOOTER: HOW CALCULATED + DISCLAIMER ================= */}
        <div className="pt-4 border-t border-slate-200 space-y-3">
          <button
            onClick={onOpenHowCalculated}
            className="w-full min-h-[48px] px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-base font-medium rounded-xl border border-slate-300 flex items-center justify-center gap-2 transition"
          >
            <HelpCircle className="w-5 h-5 text-blue-600" />
            <span>How is this calculated?</span>
          </button>

          <div className="flex items-center justify-center gap-2 text-sm text-slate-600 text-center">
            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-xs font-bold uppercase shrink-0">
              DEMO
            </span>
            <span>Model trained on Assam data; predictions are estimates.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
