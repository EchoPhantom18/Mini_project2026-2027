/**
 * Shared semantic status tokens for Jaldhrishti UI.
 * Keeps risk, verification, and provenance colors + labels identical across maps and panels.
 */

export const PROVENANCE_BADGE = {
  demo: 'bg-[#FEF3C7] text-[#78350F] border border-[#F59E0B]',
  simulated: 'bg-[#F3E8FF] text-[#5B21B6] border border-[#C4B5FD]',
};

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
