/**
 * Shared semantic status tokens for Jaldhrishti UI.
 * Keeps risk, verification, and provenance colors + labels identical across maps and panels.
 */

export const PROVENANCE_BADGE = {
  demo: 'bg-[#FEF3C7] text-[#78350F] border border-[#F59E0B]',
  simulated: 'bg-[#F3E8FF] text-[#5B21B6] border border-[#C4B5FD]',
  model: 'bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1]',
};

export const CITIZEN_LANDMARKS = [
  { name: 'Paltan Bazaar', lat: 26.1812, lon: 91.7510 },
  { name: 'Jalukbari', lat: 26.1445, lon: 91.6631 },
  { name: 'Dispur', lat: 26.1420, lon: 91.7898 },
];

export function getRiskToken(scoreOrLevel) {
  const level =
    typeof scoreOrLevel === 'string'
      ? scoreOrLevel.toLowerCase()
      : scoreOrLevel >= 75
      ? 'critical'
      : scoreOrLevel >= 50
      ? 'high'
      : scoreOrLevel >= 25
      ? 'moderate'
      : 'low';

  if (level === 'critical' || level === 'severe') {
    return {
      key: 'critical',
      label: 'Severe risk',
      authorityLabel: 'Critical',
      hex: '#B91C1C',
      badgeClass: 'bg-[#FEE2E2] text-[#7F1D1D] border border-[#FCA5A5]',
      cardClass: 'bg-[#FEF2F2] text-[#7F1D1D] border-[#FCA5A5]',
    };
  }
  if (level === 'high') {
    return {
      key: 'high',
      label: 'High risk',
      authorityLabel: 'High',
      hex: '#C2410C',
      badgeClass: 'bg-[#FFEDD5] text-[#7C2D12] border border-[#FDBA74]',
      cardClass: 'bg-[#FFF7ED] text-[#7C2D12] border-[#FDBA74]',
    };
  }
  if (level === 'moderate') {
    return {
      key: 'moderate',
      label: 'Moderate risk',
      authorityLabel: 'Moderate',
      hex: '#B45309',
      badgeClass: 'bg-[#FEF3C7] text-[#78350F] border border-[#FCD34D]',
      cardClass: 'bg-[#FFFBEB] text-[#78350F] border-[#FCD34D]',
    };
  }
  return {
    key: 'low',
    label: 'Low risk',
    authorityLabel: 'Low',
    hex: '#15803D',
    badgeClass: 'bg-[#DCFCE7] text-[#14532D] border border-[#86EFAC]',
    cardClass: 'bg-[#F0FDF4] text-[#14532D] border-[#86EFAC]',
  };
}

export function getVerificationToken(status) {
  const key = (status || 'unverified').toLowerCase();
  if (key === 'verified') {
    return {
      key: 'verified',
      label: 'Verified',
      badgeClass: 'bg-[#ECFDF5] text-[#047857] border border-[#6EE7B7]',
      iconBgClass: 'bg-[#ECFDF5] text-[#047857]',
    };
  }
  if (key === 'stale') {
    return {
      key: 'stale',
      label: 'Stale (>7d)',
      badgeClass: 'bg-[#FFFBEB] text-[#92400E] border border-[#FCD34D]',
      iconBgClass: 'bg-[#FFFBEB] text-[#92400E]',
    };
  }
  return {
    key: 'unverified',
    label: 'Unverified',
    badgeClass: 'bg-[#F1F5F9] text-[#334155] border border-[#94A3B8]',
    iconBgClass: 'bg-[#E9EEF3] text-[#334155]',
  };
}

/**
 * ColorBrewer 4-class YlOrBr sequential ramp (color-blind safe, non-Tailwind default)
 * used for the Citizen modelled susceptibility map layer and landmark band dots.
 */
export const CITIZEN_RISK_RAMP = [
  {
    key: 'low',
    label: 'Low',
    fillHex: '#FFF7BC',
    dotHex: '#FFF7BC',
    dotBorderHex: '#CA8A04',
    fillOpacity: 0.24,
  },
  {
    key: 'moderate',
    label: 'Moderate',
    fillHex: '#FEC44F',
    dotHex: '#FEC44F',
    dotBorderHex: '#B45309',
    fillOpacity: 0.32,
  },
  {
    key: 'high',
    label: 'High',
    fillHex: '#D95F0E',
    dotHex: '#D95F0E',
    dotBorderHex: '#9A3412',
    fillOpacity: 0.40,
  },
  {
    key: 'severe',
    label: 'Severe',
    fillHex: '#993404',
    dotHex: '#993404',
    dotBorderHex: '#7C2D12',
    fillOpacity: 0.48,
  },
];

export function clampScorePercent(score) {
  const num = Number(score);
  if (Number.isNaN(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export function findNearestZoneProps(lat, lon, zonesGeoJSON) {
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
  return best;
}

export function getCitizenRampToken(scoreOrLevel) {
  if (typeof scoreOrLevel === 'string') {
    const k = scoreOrLevel.toLowerCase();
    if (k === 'critical' || k === 'severe') return CITIZEN_RISK_RAMP[3];
    if (k === 'high') return CITIZEN_RISK_RAMP[2];
    if (k === 'moderate') return CITIZEN_RISK_RAMP[1];
    return CITIZEN_RISK_RAMP[0];
  }
  const score = Number(scoreOrLevel) || 0;
  if (score >= 75) return CITIZEN_RISK_RAMP[3];
  if (score >= 50) return CITIZEN_RISK_RAMP[2];
  if (score >= 25) return CITIZEN_RISK_RAMP[1];
  return CITIZEN_RISK_RAMP[0];
}

export const SOS_LIFECYCLE_STEPS = [
  'Received',
  'Acknowledged',
  'Team assigned (demo)',
  'En route (demo)',
  'Resolved',
];

export function getSosDisplayLabel(status) {
  const raw = (status || 'Received').trim();
  if (raw.toLowerCase() === 'en route (demo)') {
    return 'On the way (demo)';
  }
  return raw || 'Received';
}

export function getSosStageToken(status) {
  const norm = (status || 'Received').trim().toLowerCase();
  const displayLabel = getSosDisplayLabel(status);
  if (norm === 'resolved' || norm === 'rescued' || norm === 'cancelled') {
    return {
      category: 'resolved',
      label: displayLabel,
      badgeClass: 'bg-[#ECFDF5] text-[#047857] border border-[#6EE7B7]',
      textClass: 'text-[#047857]',
    };
  }
  if (norm === 'team assigned (demo)' || norm === 'en route (demo)' || norm === 'dispatched') {
    return {
      category: 'active_team',
      label: displayLabel,
      badgeClass: 'bg-[#FFFBEB] text-[#92400E] border border-[#FCD34D]',
      textClass: 'text-brand',
    };
  }
  return {
    category: 'open',
    label: displayLabel,
    badgeClass: 'bg-emergency-soft text-emergency-ink border border-emergency-border',
    textClass: 'text-emergency-ink',
  };
}

export function getReliabilityToken(label) {
  const k = (label || 'Not available').trim().toLowerCase();
  if (k === 'high') {
    return {
      label: 'High',
      badgeClass: 'bg-[#ECFDF5] text-[#047857] border border-[#6EE7B7]',
    };
  }
  if (k === 'moderate') {
    return {
      label: 'Moderate',
      badgeClass: 'bg-[#FFFBEB] text-[#92400E] border border-[#FCD34D]',
    };
  }
  if (k === 'low') {
    return {
      label: 'Low',
      badgeClass: 'bg-emergency-soft text-emergency-ink border border-emergency-border',
    };
  }
  return {
    label: 'Not available',
    badgeClass: 'bg-[#F1F5F9] text-[#334155] border border-[#94A3B8]',
  };
}

/**
 * Format backend reliability_basis into concise human-readable text without nested parentheses.
 * When `compact` is true (e.g. hover tooltips), omits cross-district fold-mate names.
 */
export function formatReliabilityBasis(basis, { compact = false } = {}) {
  const raw = (basis || '').trim();
  if (!raw || raw.toLowerCase() === 'none') {
    return 'metrics unavailable';
  }
  const sharedMatch = raw.match(/^fold-level\s*\(\s*shared with:\s*(.+?)\s*\)$/i);
  if (sharedMatch) {
    return compact ? 'fold-level validation' : `fold-level, shared with ${sharedMatch[1].trim()}`;
  }
  if (raw.toLowerCase() === 'fold-level') {
    return compact ? 'fold-level validation' : 'fold-level';
  }
  if (raw.toLowerCase() === 'district') {
    return 'district metrics';
  }
  return raw;
}

/**
 * Format percentile_rank as plain comparison copy (avoids robotic decimals like "68.3th").
 */
export function formatPercentileSummary(percentileRank) {
  if (percentileRank === undefined || percentileRank === null || Number.isNaN(Number(percentileRank))) {
    return '';
  }
  return `Higher than ${Math.round(Number(percentileRank))}% of district zones`;
}
