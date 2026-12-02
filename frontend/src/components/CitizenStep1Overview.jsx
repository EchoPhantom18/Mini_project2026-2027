import React, { useMemo } from 'react';
import { getCitizenRampToken } from '../tokens/statusTokens';

function findLandmarkRisk(lat, lon, zonesGeoJSON) {
  const features = zonesGeoJSON?.features;
  if (!Array.isArray(features) || !features.length) return null;

  let best = null;
  let bestDist = Infinity;
  for (const feat of features) {
    const props = feat?.properties;
    if (props?.centroid_lat == null || props?.centroid_lon == null || props?.risk_score == null) {
      continue;
    }
    const distSq = (props.centroid_lat - lat) ** 2 + (props.centroid_lon - lon) ** 2;
    if (distSq < bestDist) {
      bestDist = distSq;
      best = props;
    }
  }
  if (!best) return null;

  const ramp = getCitizenRampToken(best.risk_score);
  return {
    score: Math.round(best.risk_score),
    band: ramp.label,
    dotHex: ramp.dotHex,
    dotBorderHex: ramp.dotBorderHex
  };
}

export default function CitizenStep1Overview({
  places,
  zonesGeoJSON,
  shelters,
  verificationSummary,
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

  const districtSegments = useMemo(() => {
    const segs = [];
    const shelterCount =
      verificationSummary?.total != null
        ? verificationSummary.total
        : Array.isArray(shelters) && shelters.length
        ? shelters.length
        : null;
    if (shelterCount != null) {
      segs.push(`${shelterCount} shelters`);
    }
    if (verificationSummary?.verified != null) {
      segs.push(`${verificationSummary.verified} verified`);
    }
    const zonesCount = zonesGeoJSON?.summary?.total_zones ?? null;
    if (zonesCount != null) {
      segs.push(`${zonesCount} zones scored`);
    }
    return segs;
  }, [shelters, verificationSummary, zonesGeoJSON]);

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        {landmarkCards.map((place) => (
          <button
            key={place.name}
            type="button"
            onClick={() => onSelectPlace(place.lat, place.lon, place.name)}
            className="w-full min-h-[44px] px-3 py-2 rounded-panel border border-line bg-surface hover:bg-canvas text-left transition-colors flex items-center justify-between gap-2"
          >
            <span className="font-semibold text-xs sm:text-sm text-ink truncate">
              {place.name}
            </span>
            {place.risk && (
              <span className="flex items-center gap-2 shrink-0">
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
                <span className="text-sm font-bold text-ink tabular-nums">
                  {place.risk.score}
                </span>
              </span>
            )}
          </button>
        ))}
      </div>

      {Boolean(districtSegments.length) && (
        <div className="px-3 py-2 rounded-control bg-canvas border border-line text-xs text-ink-muted tabular-nums text-center truncate">
          {districtSegments.join(' | ')}
        </div>
      )}
    </div>
  );
}
