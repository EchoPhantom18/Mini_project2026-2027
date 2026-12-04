import React, { useMemo } from 'react';
import { clampScorePercent, findNearestZoneProps, getCitizenRampToken } from '../tokens/statusTokens';

function findLandmarkRisk(lat, lon, zonesGeoJSON) {
  const best = findNearestZoneProps(lat, lon, zonesGeoJSON);
  if (!best) return null;

  const ramp = getCitizenRampToken(best.risk_score);
  return {
    score: Math.round(best.risk_score),
    barPct: clampScorePercent(best.risk_score),
    band: ramp.label,
    dotHex: ramp.dotHex,
    dotBorderHex: ramp.dotBorderHex,
    barHex: ramp.key === 'low' ? ramp.dotBorderHex : ramp.fillHex
  };
}

export default function CitizenStep1Overview({
  places,
  zonesGeoJSON,
  shelters,
  verificationSummary,
  highlightedLandmark,
  onHighlightLandmark,
  onSelectPlace
}) {
  const landmarkCards = useMemo(
    () =>
      (places || []).map((place) => ({
        ...place,
        risk: findLandmarkRisk(place.lat, place.lon, zonesGeoJSON)
      })),
    [places, zonesGeoJSON]
  );

  const bandDistribution = useMemo(() => {
    const breakdown = zonesGeoJSON?.summary?.risk_breakdown;
    if (!breakdown) return null;

    const entries = [
      { key: 'low', label: 'Low', count: Number(breakdown.Safe ?? 0) },
      { key: 'moderate', label: 'Moderate', count: Number(breakdown.Moderate ?? 0) },
      { key: 'high', label: 'High', count: Number(breakdown.High ?? 0) },
      { key: 'severe', label: 'Severe', count: Number(breakdown.Critical ?? 0) }
    ];
    const total = entries.reduce((sum, item) => sum + item.count, 0);
    if (!total) return null;

    return {
      total,
      segments: entries.map((item) => {
        const ramp = getCitizenRampToken(item.key);
        return {
          ...item,
          pct: (item.count / total) * 100,
          fillHex: ramp.fillHex,
          dotBorderHex: ramp.dotBorderHex
        };
      })
    };
  }, [zonesGeoJSON]);

  const shelterSummaryItems = useMemo(() => {
    const items = [];
    const totalShelters =
      verificationSummary?.total != null
        ? verificationSummary.total
        : Array.isArray(shelters) && shelters.length
        ? shelters.length
        : null;
    if (totalShelters != null) {
      items.push(`${totalShelters} shelters`);
    }
    if (verificationSummary?.verified != null) {
      items.push(`${verificationSummary.verified} verified`);
    }
    if (verificationSummary?.unverified != null) {
      items.push(`${verificationSummary.unverified} unverified`);
    }
    return items;
  }, [shelters, verificationSummary]);

  return (
    <div className="space-y-2">
      {/* Landmark Quick-Select Cards with Thin Score Bar */}
      <div className="space-y-1.5">
        {landmarkCards.map((place) => {
          const isHighlighted = highlightedLandmark?.name === place.name;
          return (
            <button
              key={place.name}
              type="button"
              onClick={() => onSelectPlace(place.lat, place.lon, place.name)}
              onMouseEnter={() =>
                onHighlightLandmark?.({
                  kind: 'landmark',
                  name: place.name,
                  lat: place.lat,
                  lon: place.lon
                })
              }
              onMouseLeave={() => onHighlightLandmark?.(null)}
              onFocus={() =>
                onHighlightLandmark?.({
                  kind: 'landmark',
                  name: place.name,
                  lat: place.lat,
                  lon: place.lon
                })
              }
              onBlur={() => onHighlightLandmark?.(null)}
              className={`w-full min-h-[44px] px-3 py-1.5 rounded-panel border text-left transition-colors ${
                isHighlighted
                  ? 'border-brand bg-brand-soft'
                  : 'border-line bg-surface hover:bg-canvas'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-xs sm:text-sm text-navy truncate">
                  {place.name}
                </span>
                {place.risk && (
                  <span className="flex items-center gap-1.5 shrink-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: place.risk.dotHex,
                        border: `1px solid ${place.risk.dotBorderHex}`
                      }}
                      aria-hidden="true"
                    />
                    <span className="text-xs text-ink-muted font-medium">
                      {place.risk.band}
                    </span>
                    <span className="text-sm font-bold text-navy tabular-nums">
                      {place.risk.score}
                    </span>
                  </span>
                )}
              </div>
              {place.risk && (
                <div
                  className="w-full h-1 rounded-full bg-subtle overflow-hidden mt-1"
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${place.risk.barPct}%`,
                      backgroundColor: place.risk.barHex
                    }}
                  />
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* District at a Glance: Real Stacked Band Bar (hidden when unavailable) */}
      {bandDistribution && (
        <section
          aria-label="District at a glance"
          className="p-2.5 rounded-panel border border-line bg-surface space-y-1.5"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold text-navy">District at a glance</h3>
            <span className="text-[11px] font-medium text-ink-muted tabular-nums">
              {bandDistribution.total} zones
            </span>
          </div>
          <p className="text-[11px] text-ink-muted leading-tight">
            Share of zones by modelled band
          </p>
          <div
            className="flex w-full h-2 rounded-full overflow-hidden border border-line bg-subtle"
            role="img"
            aria-label={bandDistribution.segments
              .map((seg) => `${seg.label}: ${seg.count} zones`)
              .join(', ')}
          >
            {bandDistribution.segments.map((seg) =>
              seg.count > 0 ? (
                <div
                  key={seg.key}
                  style={{
                    width: `${seg.pct}%`,
                    backgroundColor: seg.fillHex
                  }}
                  title={`${seg.label}: ${seg.count} zones`}
                />
              ) : null
            )}
          </div>
          <div className="flex items-center justify-between flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-ink-muted tabular-nums">
            {bandDistribution.segments.map((seg) => (
              <span key={seg.key} className="inline-flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor: seg.fillHex,
                    border: `1px solid ${seg.dotBorderHex}`
                  }}
                  aria-hidden="true"
                />
                <span>{seg.label}</span>
                <strong className="text-ink font-semibold">{seg.count}</strong>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Shelter Counts Strip (hidden when unavailable) */}
      {Boolean(shelterSummaryItems.length) && (
        <div className="px-2.5 py-1.5 rounded-control bg-canvas border border-line text-xs text-ink-muted tabular-nums flex items-center justify-between gap-2 flex-wrap">
          <span className="font-semibold text-navy">Relief shelters</span>
          <span>{shelterSummaryItems.join(' · ')}</span>
        </div>
      )}
    </div>
  );
}
