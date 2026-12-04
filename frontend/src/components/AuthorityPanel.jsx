import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  LifeBuoy,
  CloudRain,
  AlertTriangle,
  CheckCircle,
  CheckCircle2,
  Truck,
  Users,
  Activity,
  Play,
  Home,
  MapPin,
  Clock,
  Phone,
  ShieldCheck,
  ShieldAlert,
  Check,
  Search,
  ArrowLeft,
  ChevronRight,
  Radio,
  ExternalLink,
  Sparkles,
  Bot,
  History,
  X,
  RotateCcw,
  Loader2
} from 'lucide-react';
import AIAssistantPanel from './AIAssistantPanel';
import {
  verifyEntity,
  unverifyEntity,
  reportShelterOccupancy,
  fetchVerificationHistory,
  fetchShelters,
  DEFAULT_AUTHORITY_KEY
} from '../api';
import { PROVENANCE_BADGE, getRiskToken, getVerificationToken, getSosDisplayLabel, getSosStageToken } from '../tokens/statusTokens';

function maskPhone(phone) {
  if (!phone) return '+91-98xxx-xxx00';
  if (phone.includes('xxx')) return phone;
  const digits = phone.replace(/\D/g, '');
  const last2 = digits.slice(-2) || '00';
  const prefix2 = digits.length >= 10 ? digits.slice(-10, -8) : '98';
  return `+91-${prefix2}xxx-xxx${last2}`;
}

function getSeverityMeta(priorityLevel, urgencyScore = 0) {
  const level = (priorityLevel || '').toLowerCase();
  const score = Number(urgencyScore) || 0;
  if (level === 'critical' || score >= 75) {
    return {
      label: 'Critical',
      barClass: 'border-l-4 border-l-[#B91C1C]',
      badgeClass: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FCA5A5]'
    };
  }
  if (level === 'high' || score >= 50) {
    return {
      label: 'High',
      barClass: 'border-l-4 border-l-[#C2410C]',
      badgeClass: 'bg-[#FFF7ED] text-[#9A3412] border border-[#FDBA74]'
    };
  }
  if (level === 'moderate' || score >= 25) {
    return {
      label: 'Moderate',
      barClass: 'border-l-4 border-l-[#B45309]',
      badgeClass: 'bg-[#FFFBEB] text-[#92400E] border border-[#FCD34D]'
    };
  }
  return {
    label: 'Low',
    barClass: 'border-l-4 border-l-[#15803D]',
    badgeClass: 'bg-[#ECFDF5] text-[#166534] border border-[#6EE7B7]'
  };
}

const DEMO_TEAMS = [
  {
    id: 'team-1',
    name: 'SDRF Boat Unit 1',
    type: 'Inflatable Motorboat',
    capacity: 8,
    status: 'Ready',
    base: 'Bharalumukh Riverfront',
    lat: 26.1760,
    lon: 91.7280,
    personnel: 5
  },
  {
    id: 'team-2',
    name: 'SDRF Boat Unit 2',
    type: 'High-Capacity Rescue Boat',
    capacity: 12,
    status: 'Ready',
    base: 'Pandu River Port',
    lat: 26.1680,
    lon: 91.7030,
    personnel: 6
  },
  {
    id: 'team-3',
    name: 'NDRF Quick Response Team 4',
    type: 'Amphibious Transport',
    capacity: 16,
    status: 'Ready',
    base: 'Khanapara Depot',
    lat: 26.1240,
    lon: 91.8260,
    personnel: 8
  },
  {
    id: 'team-4',
    name: 'Civil Defense Paramedic Unit',
    type: 'Mobile Trauma Ambulance',
    capacity: 4,
    status: 'On Standby',
    base: 'GMCH Bhangagarh',
    lat: 26.1610,
    lon: 91.7700,
    personnel: 4
  }
];

export default function AuthorityPanel({
  triageData,
  triageLoading,
  onUpdateSOSStatus,
  zonesGeoJSON,
  shelters = [],
  onSheltersUpdated,
  teams = [],
  presets = [],
  onRunSimulation,
  onResetScenario,
  activeScenario,
  simulationResult,
  simulationLoading,
  onPanToLocation,
  onHighlightFeatures,
  selectedSOSId,
  onSelectSOS
}) {
  const [activeTab, setActiveTab] = useState('queue'); // 'queue' | 'teams' | 'shelters' | 'whatif'

  const activeTeams = teams && teams.length > 0 ? teams : DEMO_TEAMS;

  // SOS Queue filters & search
  const [statusFilter, setStatusFilter] = useState('all'); // 'open' | 'active_team' | 'resolved' | 'all'
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const searchInputRef = useRef(null);

  // SOS lifecycle update state
  const [sosUpdatedBy, setSosUpdatedBy] = useState('Duty Officer');
  const [sosUpdateLoading, setSosUpdateLoading] = useState(false);
  const [sosUpdateError, setSosUpdateError] = useState('');

  useEffect(() => {
    setSosUpdateError('');
  }, [selectedSOSId]);

  useEffect(() => {
    if (isSearchOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [isSearchOpen]);

  // Dispatch modal state
  const [dispatchModalOpen, setDispatchModalOpen] = useState(false);
  const [targetSOS, setTargetSOS] = useState(null);
  const [selectedTeam, setSelectedTeam] = useState('SDRF Boat Unit 2');
  const [etaMinutes, setEtaMinutes] = useState(20);
  const [toastMessage, setToastMessage] = useState('');

  // Local shelter state with verification tracking
  const [localShelters, setLocalShelters] = useState(shelters);
  useEffect(() => {
    setLocalShelters(shelters);
  }, [shelters]);

  // Verification modal & form state
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [targetShelter, setTargetShelter] = useState(null);
  const [verifierName, setVerifierName] = useState('');
  const [verifierSource, setVerifierSource] = useState('');
  const [verifiedDate, setVerifiedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [verifierNote, setVerifierNote] = useState('');
  const [verifyIsDemo, setVerifyIsDemo] = useState(false);
  const [authorityKey, setAuthorityKey] = useState(DEFAULT_AUTHORITY_KEY);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyError, setVerifyError] = useState('');

  // Manual occupancy reporting modal state
  const [occupancyModalOpen, setOccupancyModalOpen] = useState(false);
  const [occTargetShelter, setOccTargetShelter] = useState(null);
  const [occCountInput, setOccCountInput] = useState('');
  const [occReporterInput, setOccReporterInput] = useState('');
  const [occLoading, setOccLoading] = useState(false);
  const [occError, setOccError] = useState('');

  // Verification audit history state
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historyShelter, setHistoryShelter] = useState(null);
  const [historyLogs, setHistoryLogs] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Verification counts for header
  const verificationCounts = useMemo(() => {
    const list = localShelters || [];
    const total = list.length;
    const verified = list.filter((s) => s.data_status === 'verified').length;
    const stale = list.filter((s) => s.data_status === 'stale').length;
    const unverified = list.filter((s) => !s.data_status || s.data_status === 'unverified').length;
    return { total, verified, stale, unverified };
  }, [localShelters]);

  const handleOpenVerify = (s, e) => {
    if (e) e.stopPropagation();
    setTargetShelter(s);
    setVerifyError('');
    setVerifiedDate(new Date().toISOString().slice(0, 10));
    setVerifyModalOpen(true);
  };

  const handleConfirmVerify = async (e) => {
    e.preventDefault();
    if (!targetShelter) return;
    setVerifyLoading(true);
    setVerifyError('');
    try {
      const res = await verifyEntity(
        'shelter',
        targetShelter.id,
        {
          verified_by: verifierName,
          source: verifierSource,
          verified_date: verifiedDate,
          note: verifierNote,
          is_demo: verifyIsDemo
        },
        authorityKey
      );
      setLocalShelters((prev) =>
        prev.map((item) => (item.id === targetShelter.id ? res.entity : item))
      );
      if (onSheltersUpdated) await onSheltersUpdated();
      setVerifyModalOpen(false);
      setToastMessage(`Verified shelter #${targetShelter.id} (${targetShelter.name})`);
      setTimeout(() => setToastMessage(''), 3500);
    } catch (err) {
      setVerifyError(err.message || 'Verification failed');
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleUnverify = async (s, e) => {
    if (e) e.stopPropagation();
    if (!window.confirm(`Revoke verification for ${s.name}?`)) return;
    try {
      const res = await unverifyEntity(
        'shelter',
        s.id,
        {
          by: verifierName.trim() || 'Authority Duty Officer',
          note: 'Verification revoked by authority'
        },
        authorityKey
      );
      setLocalShelters((prev) =>
        prev.map((item) => (item.id === s.id ? res.entity : item))
      );
      if (onSheltersUpdated) await onSheltersUpdated();
      setToastMessage(`Revoked verification for shelter #${s.id}`);
      setTimeout(() => setToastMessage(''), 3500);
    } catch (err) {
      alert(`Revocation failed: ${err.message}`);
    }
  };

  const handleOpenOccupancyModal = (s, e) => {
    if (e) e.stopPropagation();
    setOccTargetShelter(s);
    setOccCountInput(s.reported_occupancy != null ? String(s.reported_occupancy) : '');
    setOccReporterInput(s.occupancy_reported_by || verifierName || '');
    setOccError('');
    setOccupancyModalOpen(true);
  };

  const handleConfirmOccupancy = async (e) => {
    e.preventDefault();
    if (!occTargetShelter) return;
    setOccLoading(true);
    setOccError('');
    try {
      const parsedCount = occCountInput.trim() === '' ? null : parseInt(occCountInput, 10);
      const res = await reportShelterOccupancy(
        occTargetShelter.id,
        {
          reported_occupancy: Number.isNaN(parsedCount) ? null : parsedCount,
          reported_by: occReporterInput
        },
        authorityKey
      );
      setLocalShelters((prev) =>
        prev.map((item) => (item.id === occTargetShelter.id ? res.entity : item))
      );
      if (onSheltersUpdated) await onSheltersUpdated();
      setOccupancyModalOpen(false);
      setToastMessage(`Updated occupancy report for #${occTargetShelter.id}`);
      setTimeout(() => setToastMessage(''), 3500);
    } catch (err) {
      setOccError(err.message || 'Failed to update occupancy report');
    } finally {
      setOccLoading(false);
    }
  };

  const handleOpenHistory = async (s, e) => {
    if (e) e.stopPropagation();
    setHistoryShelter(s);
    setHistoryModalOpen(true);
    setHistoryLoading(true);
    try {
      const logs = await fetchVerificationHistory('shelter', s.id);
      setHistoryLogs(logs || []);
    } catch (err) {
      setHistoryLogs([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  // Simulation state
  const [selectedPreset, setSelectedPreset] = useState('heavy_monsoon_surge');
  const [rain7d, setRain7d] = useState(180);
  const [rain15d, setRain15d] = useState(320);
  const [rain30d, setRain30d] = useState(520);
  const [scenarioName, setScenarioName] = useState('Heavy monsoon downpour (demo)');

  // Clean preset display names
  const getCleanPresetName = (preset) => {
    const map = {
      monsoon_baseline: 'Moderate rainfall baseline (demo)',
      heavy_monsoon_surge: 'Heavy monsoon downpour (demo)',
      extreme_cloudburst: 'Severe localized storm (demo)',
      catastrophic_century_flood: 'Extreme rainfall scenario (demo)'
    };
    return map[preset?.id] || preset?.name || 'Custom rainfall scenario';
  };

  const isOutsideTrainingData = rain7d > 404.9 || rain15d > 639.6 || rain30d > 1069.5;

  const handleRain7dChange = (val) => {
    setRain7d(val);
    const next15 = Math.max(rain15d, val);
    if (next15 !== rain15d) setRain15d(next15);
    if (rain30d < next15) setRain30d(next15);
    setScenarioName('Custom rainfall scenario (demo)');
    setSelectedPreset('custom');
  };

  const handleRain15dChange = (val) => {
    setRain15d(val);
    if (rain7d > val) setRain7d(val);
    if (rain30d < val) setRain30d(val);
    setScenarioName('Custom rainfall scenario (demo)');
    setSelectedPreset('custom');
  };

  const handleRain30dChange = (val) => {
    setRain30d(val);
    const next15 = Math.min(rain15d, val);
    if (next15 !== rain15d) setRain15d(next15);
    if (rain7d > next15) setRain7d(next15);
    setScenarioName('Custom rainfall scenario (demo)');
    setSelectedPreset('custom');
  };

  const handleResetSlidersAndScenario = () => {
    setSelectedPreset('monsoon_baseline');
    setRain7d(65);
    setRain15d(145);
    setRain30d(280);
    setScenarioName('Moderate rainfall baseline (demo)');
    if (onResetScenario) onResetScenario();
  };

  const handleApplyPreset = (presetId) => {
    setSelectedPreset(presetId);
    const p = presets?.find((item) => item.id === presetId);
    if (p) {
      setRain7d(p.rain_7d_mm);
      setRain15d(p.rain_15d_mm);
      setRain30d(p.rain_30d_mm);
      setScenarioName(getCleanPresetName(p));
    }
  };

  const handleExecuteSimulation = (e) => {
    e.preventDefault();
    onRunSimulation(rain7d, rain15d, rain30d, scenarioName);
  };

  // Sort queue by urgency descending & apply status + search filters
  const sortedAndFilteredQueue = useMemo(() => {
    const rawQueue = triageData?.queue || [];

    // Always sort by urgency score descending
    const sorted = [...rawQueue].sort((a, b) => (b.urgency_score || 0) - (a.urgency_score || 0));

    return sorted.filter((item) => {
      // 1. Status Filter (grouped by lifecycle category)
      if (statusFilter !== 'all') {
        const cat = getSosStageToken(item.status).category;
        if (cat !== statusFilter) return false;
      }
      // 2. Search Query Filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const nameMatch = item.citizen_name?.toLowerCase().includes(q);
        const refMatch = item.reference_code?.toLowerCase().includes(q);
        const noteMatch = (item.notes || item.message || '')?.toLowerCase().includes(q);
        const phoneMatch = item.phone?.toLowerCase().includes(q);
        const waterMatch = item.water_depth_level?.toLowerCase().includes(q);
        const specialMatch =
          (item.has_medical_emergency && 'medical'.includes(q)) ||
          (item.has_elderly && 'elderly'.includes(q)) ||
          (item.has_infants && 'infant'.includes(q));
        if (!nameMatch && !refMatch && !noteMatch && !phoneMatch && !waterMatch && !specialMatch) {
          return false;
        }
      }
      return true;
    });
  }, [triageData?.queue, statusFilter, searchQuery]);

  // Counts for filter pills
  const statusCounts = useMemo(() => {
    const queue = triageData?.queue || [];
    return {
      all: queue.length,
      open: queue.filter((x) => getSosStageToken(x.status).category === 'open').length,
      active_team: queue.filter((x) => getSosStageToken(x.status).category === 'active_team').length,
      resolved: queue.filter((x) => getSosStageToken(x.status).category === 'resolved').length
    };
  }, [triageData?.queue]);

  // Active SOS item for detail view
  const activeSOS = useMemo(() => {
    if (!selectedSOSId) return null;
    return (triageData?.queue || []).find((x) => x.id === selectedSOSId) || null;
  }, [selectedSOSId, triageData?.queue]);

  // Handle clicking a compact row
  const handleRowClick = (item) => {
    if (onSelectSOS) onSelectSOS(item.id);
    if (onPanToLocation) onPanToLocation(item.lat, item.lon, 15);
  };

  // Run a validated SOS lifecycle transition against backend PATCH endpoint
  const runSosTransition = async (item, nextStatus, extra = {}) => {
    if (!item || !onUpdateSOSStatus) return false;
    setSosUpdateLoading(true);
    setSosUpdateError('');
    try {
      const actor = sosUpdatedBy.trim() || 'Duty Officer';
      await onUpdateSOSStatus(item.id, {
        status: nextStatus,
        updated_by: actor,
        ...extra
      });
      setToastMessage(`SOS #${item.id} updated to ${getSosDisplayLabel(nextStatus)}`);
      setTimeout(() => setToastMessage(''), 3500);
      return true;
    } catch (err) {
      setSosUpdateError(err?.message || 'Failed to update SOS status.');
      return false;
    } finally {
      setSosUpdateLoading(false);
    }
  };

  // Open dispatch modal for specific SOS
  const handleOpenDispatch = (item) => {
    setTargetSOS(item);
    setSosUpdateError('');
    const currTeam = activeTeams.find((t) => t.name === selectedTeam);
    if (!currTeam || currTeam.status !== 'Available') {
      const avail = activeTeams.find((t) => t.status === 'Available');
      if (avail) setSelectedTeam(avail.name);
    }
    setDispatchModalOpen(true);
  };

  // Submit dispatch action (Team assigned (demo))
  const handleDispatchConfirm = async (e) => {
    e.preventDefault();
    const itemToDispatch = targetSOS || activeSOS;
    if (!itemToDispatch) return;

    const ok = await runSosTransition(itemToDispatch, 'Team assigned (demo)', {
      assigned_team: selectedTeam,
      estimated_eta_min: etaMinutes,
      notes: 'Demo rescue unit assigned'
    });
    if (ok) {
      setDispatchModalOpen(false);
      setTargetSOS(null);
    }
  };

  return (
    <div className="flex flex-col h-full w-full min-w-0 max-w-full bg-surface border-r border-line text-ink overflow-hidden font-sans">
      {/* Merged Operations Header + Uniform Navigation Tabs */}
      <nav
        aria-label="Authority dashboard sections"
        className="flex items-center w-full min-w-0 max-w-full border-b border-line bg-subtle p-1 gap-0.5 sm:gap-1 text-[11px] sm:text-xs font-semibold shrink-0 overflow-x-auto"
      >
        {[
          { id: 'queue', label: 'Queue', count: statusCounts.open },
          { id: 'teams', label: 'Teams' },
          { id: 'shelters', label: 'Shelters' },
          { id: 'whatif', label: 'What-If' },
          { id: 'assistant', label: 'AI Assistant' }
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 min-w-fit px-1.5 sm:px-2 py-1.5 sm:py-2 rounded-control text-center transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
                isActive
                  ? 'bg-surface text-brand border border-line'
                  : 'text-ink-muted hover:text-ink hover:bg-surface/60 border border-transparent'
              }`}
            >
              <span>{tab.label}</span>
              {tab.id === 'queue' && tab.count > 0 && (
                <span className="px-1 sm:px-1.5 py-0.5 rounded-control bg-emergency text-white text-[10px] sm:text-[11px] font-bold leading-none shrink-0 tabular-nums">
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Confirmation Toast */}
      {toastMessage && (
        <div className="mx-3 mt-2 px-3 py-2 bg-[#ECFDF5] border border-[#6EE7B7] text-[#047857] rounded-control text-xs font-semibold flex items-center gap-2 shrink-0">
          <Check className="w-4 h-4 shrink-0" />
          <span className="truncate">{toastMessage}</span>
        </div>
      )}

      {/* Tab Content Container */}
      <div
        className={`flex-1 min-w-0 max-w-full min-h-0 ${
          activeTab === 'assistant'
            ? 'overflow-hidden p-2.5 flex flex-col'
            : 'overflow-y-auto overflow-x-hidden p-2 sm:p-3 space-y-2'
        }`}
      >
        {/* ================= TAB 1: SOS QUEUE ================= */}
        {activeTab === 'queue' && (
          <div className="space-y-2 min-w-0 max-w-full">
            {/* If a specific SOS is clicked -> Show Detail Drawer */}
            {activeSOS ? (
              <div className="space-y-3">
                {/* Back Link */}
                <button
                  type="button"
                  onClick={() => onSelectSOS && onSelectSOS(null)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-brand hover:text-brand-hover transition-colors py-0.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to SOS queue</span>
                </button>

                {/* Detail Card Header */}
                <div className="bg-canvas border border-line rounded-panel p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="font-bold text-base text-ink">
                          #{activeSOS.id} · {activeSOS.citizen_name}
                        </h3>
                        <span className={`text-xs px-2 py-0.5 rounded-control font-semibold ${getSeverityMeta(activeSOS.priority_level, activeSOS.urgency_score).badgeClass}`}>
                          {getSeverityMeta(activeSOS.priority_level, activeSOS.urgency_score).label}
                        </span>
                        <span className={`text-xs px-2 py-0.5 rounded-control font-semibold border ${getSosStageToken(activeSOS.status).badgeClass}`}>
                          {getSosDisplayLabel(activeSOS.status)}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted mt-1 flex items-center gap-2 flex-wrap">
                        <span>Phone: <span className="text-ink font-semibold tabular-nums">{maskPhone(activeSOS.phone)}</span></span>
                        {activeSOS.reference_code && (
                          <span className="font-mono bg-surface px-1.5 py-0.5 rounded-control border border-line text-[11px] text-ink">
                            {activeSOS.reference_code}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-2xl font-bold text-[#B91C1C] tabular-nums leading-none" title="Urgency score: hand-authored demo value">
                        {Math.round(activeSOS.urgency_score)}
                      </div>
                      <span className="text-xs text-ink-muted font-medium">
                        Urgency (demo)
                      </span>
                    </div>
                  </div>

                  {/* Physical Situation Chips */}
                  <div className="flex items-center gap-1.5 flex-wrap text-xs pt-2 border-t border-line">
                    <span className="px-2 py-0.5 rounded-control bg-brand-soft text-brand border border-brand-border font-medium">
                      Water: {activeSOS.water_depth_level}
                    </span>
                    <span className="px-2 py-0.5 rounded-control bg-subtle text-ink border border-line font-medium tabular-nums">
                      People: {activeSOS.people_count}
                    </span>
                    {activeSOS.has_medical_emergency && (
                      <span className="px-2 py-0.5 rounded-control bg-emergency-soft text-emergency-ink border border-emergency-border font-semibold">
                        Medical emergency
                      </span>
                    )}
                    {activeSOS.has_infants && (
                      <span className={`px-2 py-0.5 rounded-control font-semibold ${PROVENANCE_BADGE.simulated}`}>
                        Infant present
                      </span>
                    )}
                    {activeSOS.has_elderly && (
                      <span className={`px-2 py-0.5 rounded-control font-semibold ${PROVENANCE_BADGE.demo}`}>
                        Elderly present
                      </span>
                    )}
                  </div>

                  {/* Full Distress Note */}
                  <div className="space-y-1">
                    <span className="text-xs font-semibold text-ink">Citizen distress message</span>
                    <div className="p-3 bg-surface rounded-panel border border-line text-xs text-ink leading-relaxed">
                      &ldquo;{activeSOS.notes || activeSOS.message || 'No additional note provided.'}&rdquo;
                    </div>
                  </div>

                  {/* Nearest Designated Shelter */}
                  <div className="space-y-1.5 pt-2 border-t border-line">
                    <span className="text-xs font-semibold text-ink flex items-center gap-1.5">
                      <Home className="w-3.5 h-3.5 text-brand" />
                      <span>Nearest evacuation shelter</span>
                    </span>
                    <div className="bg-surface p-3 rounded-panel border border-line space-y-1 text-xs">
                      <div className="font-bold text-ink">
                        {activeSOS.nearest_shelter?.name || 'Nehru Stadium Sports Pavilion (Ulubari)'}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-ink-muted text-xs pt-1">
                        <div>
                          Distance: <b className="text-ink tabular-nums">{activeSOS.nearest_shelter?.distance_km ?? 1.4} km</b>
                        </div>
                        <div>
                          Capacity (demo): <b className="text-ink tabular-nums">{activeSOS.nearest_shelter?.capacity ?? 'n/a'} beds</b>
                        </div>
                        <div>
                          Occupancy: <span className="font-semibold text-ink-muted">Not tracked</span>
                        </div>
                        <div>
                          Emergency: <a href="tel:112" className="text-brand underline font-semibold">112</a>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Dispatch / Lifecycle Status Actions */}
                  <div className="pt-2 space-y-2.5 border-t border-line">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <label htmlFor="sos-updated-by" className="text-ink-muted font-medium shrink-0">
                        Updated by:
                      </label>
                      <input
                        id="sos-updated-by"
                        type="text"
                        value={sosUpdatedBy}
                        onChange={(e) => setSosUpdatedBy(e.target.value)}
                        placeholder="Officer name"
                        className="flex-1 min-w-0 bg-surface border border-line rounded-control px-2.5 py-1 text-xs text-ink focus:border-brand"
                      />
                    </div>

                    {sosUpdateError && (
                      <div className="p-2.5 rounded-control bg-emergency-soft border border-emergency-border text-emergency-ink text-xs font-medium">
                        {sosUpdateError}
                      </div>
                    )}

                    {activeSOS.assigned_team && (
                      <div className="p-2.5 bg-[#FFFBEB] rounded-panel border border-[#FCD34D] text-xs text-[#78350F] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Truck className="w-4 h-4 text-[#B45309] shrink-0" />
                          <div className="min-w-0">
                            <p className="font-bold truncate">{getSosDisplayLabel(activeSOS.status)}</p>
                            <p className="text-xs tabular-nums truncate">
                              {activeSOS.assigned_team}
                              {activeSOS.estimated_eta_min ? ` · ETA: ${activeSOS.estimated_eta_min} min (demo)` : ''}
                            </p>
                          </div>
                        </div>
                        {(activeSOS.allowed_next_statuses || []).includes('Team assigned (demo)') && (
                          <button
                            type="button"
                            disabled={sosUpdateLoading}
                            onClick={() => handleOpenDispatch(activeSOS)}
                            className="text-xs text-brand underline font-semibold shrink-0 disabled:opacity-50"
                          >
                            Reassign
                          </button>
                        )}
                      </div>
                    )}

                    {(() => {
                      const nextAllowed = activeSOS.allowed_next_statuses || [];
                      if (nextAllowed.length === 0) {
                        return (
                          <div className="p-2.5 rounded-control bg-[#ECFDF5] border border-[#6EE7B7] text-[#047857] text-xs font-medium flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>Resolved (demo lifecycle complete)</span>
                          </div>
                        );
                      }
                      return (
                        <div className="grid grid-cols-1 gap-1.5">
                          {nextAllowed.includes('Acknowledged') && (
                            <button
                              type="button"
                              disabled={sosUpdateLoading}
                              onClick={() => runSosTransition(activeSOS, 'Acknowledged')}
                              className="w-full min-h-[40px] bg-surface hover:bg-subtle disabled:opacity-60 text-ink border border-line rounded-control text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                            >
                              {sosUpdateLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5 text-brand" />}
                              <span>Acknowledge</span>
                            </button>
                          )}
                          {nextAllowed.includes('Team assigned (demo)') && !activeSOS.assigned_team && (
                            <button
                              type="button"
                              disabled={sosUpdateLoading}
                              onClick={() => handleOpenDispatch(activeSOS)}
                              className="w-full min-h-[40px] bg-brand hover:bg-brand-hover disabled:opacity-60 text-white rounded-control text-xs font-semibold transition-colors flex items-center justify-center gap-2"
                            >
                              <Truck className="w-4 h-4" />
                              <span>Assign team (demo)</span>
                            </button>
                          )}
                          {nextAllowed.includes('En route (demo)') && (
                            <button
                              type="button"
                              disabled={sosUpdateLoading}
                              onClick={() => runSosTransition(activeSOS, 'En route (demo)')}
                              className="w-full min-h-[40px] bg-brand hover:bg-brand-hover disabled:opacity-60 text-white rounded-control text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                            >
                              {sosUpdateLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Truck className="w-3.5 h-3.5" />}
                              <span>Mark On the way (demo)</span>
                            </button>
                          )}
                          {nextAllowed.includes('Resolved') && (
                            <button
                              type="button"
                              disabled={sosUpdateLoading}
                              onClick={() => runSosTransition(activeSOS, 'Resolved')}
                              className="w-full min-h-[40px] bg-[#047857] hover:bg-[#065F46] disabled:opacity-60 text-white rounded-control text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                            >
                              {sosUpdateLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                              <span>Mark Resolved</span>
                            </button>
                          )}
                        </div>
                      );
                    })()}

                    {(activeSOS.timeline || []).length > 0 && (
                      <div className="pt-2 border-t border-line space-y-1">
                        <span className="text-[11px] font-semibold text-ink-muted block">Status history</span>
                        <div className="space-y-1 max-h-28 overflow-y-auto">
                          {(activeSOS.timeline || []).map((ev) => (
                            <div key={ev.id} className="flex items-center justify-between gap-2 text-[11px] text-ink-muted bg-surface px-2 py-1 rounded-control border border-line">
                              <span className="truncate font-medium text-ink">{getSosDisplayLabel(ev.to_status)}</span>
                              <span className="truncate shrink-0">
                                {ev.updated_by} · {ev.changed_at ? new Date(ev.changed_at.endsWith('Z') ? ev.changed_at : `${ev.changed_at}Z`).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'n/a'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => onPanToLocation && onPanToLocation(activeSOS.lat, activeSOS.lon, 15)}
                      className="w-full min-h-[40px] bg-surface hover:bg-subtle text-ink border border-line rounded-control text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                    >
                      <MapPin className="w-3.5 h-3.5 text-brand" />
                      <span>Locate on map</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* ================= COMPACT QUEUE LIST ================= */
              <div className="space-y-2 min-w-0 max-w-full">
                {/* Single-row Segmented Filters + Collapsible Search Toggle */}
                <div className="flex items-center gap-1.5 w-full min-w-0 max-w-full">
                  <div
                    role="group"
                    aria-label="Filter SOS requests by status"
                    className="flex flex-1 min-w-0 items-center justify-between bg-subtle p-0.5 rounded-control border border-line overflow-x-auto"
                  >
                    {[
                      { id: 'all', label: 'All', count: statusCounts.all },
                      { id: 'open', label: 'Open', count: statusCounts.open },
                      { id: 'active_team', label: 'Team', count: statusCounts.active_team },
                      { id: 'resolved', label: 'Resolved', count: statusCounts.resolved }
                    ].map((opt) => {
                      const active = statusFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setStatusFilter(opt.id)}
                          aria-pressed={active}
                          className={`sm:flex-auto min-w-fit px-1.5 sm:px-2 py-1 rounded-[6px] text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap text-center tabular-nums ${
                            active
                              ? 'bg-surface text-ink shadow-sm'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {opt.label} ({opt.count})
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsSearchOpen((prev) => !prev)}
                    aria-label={isSearchOpen ? 'Hide search' : 'Search SOS requests'}
                    aria-expanded={isSearchOpen || Boolean(searchQuery)}
                    className={`w-8 h-8 rounded-control border flex items-center justify-center shrink-0 transition-colors ${
                      isSearchOpen || searchQuery
                        ? 'bg-brand-soft border-brand-border text-brand'
                        : 'bg-canvas border-line text-ink-muted hover:text-ink hover:bg-subtle'
                    }`}
                  >
                    <Search className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Expandable Search Bar */}
                {(isSearchOpen || searchQuery) && (
                  <div className="relative">
                    <label htmlFor="sos-queue-search" className="sr-only">Search SOS requests</label>
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-ink-muted" />
                    <input
                      ref={searchInputRef}
                      id="sos-queue-search"
                      name="sosQueueSearch"
                      type="text"
                      placeholder="Search name, phone, needs..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full text-xs pl-8 pr-12 py-2 rounded-control border border-line bg-canvas focus:bg-surface focus:border-brand transition-colors"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-2 text-xs text-ink-muted hover:text-ink font-medium"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}

                {/* List Header + Provenance Note */}
                <div className="flex items-baseline justify-between gap-2 px-0.5 min-w-0">
                  <h2 className="text-xs font-semibold text-ink shrink-0">
                    SOS calls ({sortedAndFilteredQueue.length})
                  </h2>
                  <span className="text-[11px] sm:text-xs text-ink-muted truncate">
                    demo scores, hand-authored
                  </span>
                </div>

                {/* Dense Two-Line Queue Rows */}
                <div className="divide-y divide-line border border-line rounded-panel bg-surface overflow-hidden w-full min-w-0 max-w-full">
                  {sortedAndFilteredQueue.length === 0 ? (
                    <div className="p-6 text-center text-ink-muted text-xs bg-canvas">
                      No calls matching &ldquo;{searchQuery || statusFilter}&rdquo;.
                    </div>
                  ) : (
                    sortedAndFilteredQueue.map((item) => {
                      const isSelected = selectedSOSId === item.id;
                      const noteText = item.notes || item.message || '';
                      const sev = getSeverityMeta(item.priority_level, item.urgency_score);

                      return (
                        <button
                          type="button"
                          key={`compact-row-${item.id}`}
                          onClick={() => handleRowClick(item)}
                          className={`block w-full min-w-0 max-w-full overflow-hidden text-left px-2.5 py-2 transition-colors cursor-pointer text-xs ${sev.barClass} ${
                            isSelected ? 'bg-brand-soft' : 'bg-surface hover:bg-canvas'
                          }`}
                        >
                          {/* Line 1: Name, people count, severity text label + urgency score */}
                          <div className="flex items-center justify-between gap-2 leading-tight min-w-0 max-w-full">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-semibold text-ink truncate">
                                #{item.id} · {item.citizen_name}
                              </span>
                              <span className="text-ink-muted shrink-0 tabular-nums">
                                · {item.people_count} {item.people_count === 1 ? 'person' : 'people'}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className={`text-[11px] px-1.5 py-0.5 rounded-control font-semibold leading-none ${sev.badgeClass}`}>
                                {sev.label}
                              </span>
                              <span
                                className="font-bold text-sm text-[#B91C1C] tabular-nums leading-none"
                                title="Urgency score: hand-authored demo value"
                              >
                                {Math.round(item.urgency_score)}
                              </span>
                            </div>
                          </div>

                          {/* Line 2: Need tags + truncated single-line quote fallback or status */}
                          <div className="flex items-center gap-1 flex-wrap mt-1 text-[11px] leading-tight min-w-0 max-w-full">
                            <span className="px-1.5 py-0.5 rounded-control bg-subtle text-ink font-medium">
                              {item.water_depth_level} water
                            </span>
                            {item.has_medical_emergency && (
                              <span className="px-1.5 py-0.5 rounded-control bg-emergency-soft text-emergency-ink border border-emergency-border font-semibold">
                                Medical
                              </span>
                            )}
                            {item.has_infants && (
                              <span className="px-1.5 py-0.5 rounded-control bg-[#F3E8FF] text-[#5B21B6] font-semibold">
                                Infant
                              </span>
                            )}
                            {item.has_elderly && (
                              <span className="px-1.5 py-0.5 rounded-control bg-[#FFFBEB] text-[#92400E] font-semibold">
                                Elderly
                              </span>
                            )}
                            {getSosStageToken(item.status).category !== 'open' && (
                              <span className={`ml-auto font-semibold ${getSosStageToken(item.status).textClass}`}>
                                {getSosDisplayLabel(item.status)}
                              </span>
                            )}
                          </div>

                          {noteText && (
                            <p className="text-xs text-ink-muted truncate max-w-full mt-1 leading-tight">
                              &ldquo;{noteText}&rdquo;
                            </p>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 2: TEAMS ================= */}
        {activeTab === 'teams' && (
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2 pb-1">
              <div>
                <h3 className="text-sm font-bold text-ink">Emergency response teams</h3>
                <p className="text-xs text-ink-muted">SDRF, NDRF, and medical units in Kamrup Metropolitan</p>
              </div>
              <span className="text-xs text-ink-muted shrink-0">demo units</span>
            </div>

            <div className="divide-y divide-line border border-line rounded-panel bg-surface overflow-hidden">
              {activeTeams.map((team) => {
                const isDispatched = team.status === 'Dispatched';
                return (
                  <div
                    key={team.id}
                    className={`p-3.5 space-y-2.5 transition-colors ${isDispatched ? 'bg-brand-soft/40' : 'bg-surface'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-control flex items-center justify-center shrink-0 ${
                            isDispatched ? 'bg-brand-soft text-brand border border-brand-border' : 'bg-[#ECFDF5] text-[#047857] border border-[#6EE7B7]'
                          }`}
                        >
                          {team.type.toLowerCase().includes('boat') ? (
                            <LifeBuoy className="w-4 h-4" />
                          ) : team.type.toLowerCase().includes('paramedic') || team.type.toLowerCase().includes('ambulance') ? (
                            <Activity className="w-4 h-4" />
                          ) : (
                            <Truck className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-bold text-xs text-ink truncate">{team.name}</h4>
                          <p className="text-xs text-ink-muted truncate">{team.type}</p>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-control text-xs font-semibold border shrink-0 ${
                          isDispatched
                            ? 'bg-brand-soft text-brand border-brand-border'
                            : 'bg-[#ECFDF5] text-[#047857] border-[#6EE7B7]'
                        }`}
                      >
                        {team.status}
                      </span>
                    </div>

                    {isDispatched ? (
                      <div className="p-2.5 bg-brand-soft border border-brand-border rounded-control text-xs flex items-center justify-between gap-2">
                        <div className="text-ink">
                          <span className="text-ink-muted">Assigned: </span>
                          <b>SOS #{team.assignedRequestId}</b>
                          {team.assignedCitizenName && <span> ({team.assignedCitizenName})</span>}
                        </div>
                        {team.assignedRequestId && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab('queue');
                              if (onSelectSOS) onSelectSOS(team.assignedRequestId);
                            }}
                            className="text-xs font-semibold text-brand hover:text-brand-hover underline shrink-0"
                          >
                            View
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="text-xs text-ink-muted">
                        Available · Staged at {team.base}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-1.5 text-xs pt-2 border-t border-line text-ink-muted">
                      <div>Base: <b className="text-ink">{team.base}</b></div>
                      <div>Capacity: <b className="text-ink tabular-nums">{team.capacity} persons</b></div>
                      <div>Crew: <b className="text-ink tabular-nums">{team.personnel} staff</b></div>
                      <div>Radio: <b className="text-ink tabular-nums">CH-07 (SDRF)</b></div>
                    </div>

                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => onPanToLocation && onPanToLocation(team.lat, team.lon, 15)}
                        className="text-xs font-semibold text-brand hover:text-brand-hover underline flex items-center gap-1 transition-colors"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>Locate on map</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= TAB 3: SHELTERS ================= */}
        {activeTab === 'shelters' && (
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2 pb-1">
              <div>
                <h3 className="text-sm font-bold text-ink">Designated relief shelters</h3>
                <p className="text-xs text-ink-muted">Verification audit &amp; listed bed capacity</p>
              </div>
              <span className="text-xs text-ink-muted shrink-0">capacity is demo data</span>
            </div>

            <div className="p-3 rounded-panel bg-canvas border border-line text-xs text-ink-muted flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-brand shrink-0 mt-0.5" />
              <div>
                <b className="text-ink">Verification scope:</b> Confirms physical existence, coordinates, and access only. Capacity and occupancy are <span className={`font-semibold px-1.5 py-0.5 rounded-control ${PROVENANCE_BADGE.demo}`}>demo data</span>.
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5 text-center text-xs">
              <div className="bg-canvas p-2 rounded-control border border-line">
                <span className="text-ink-muted block text-xs">Total</span>
                <span className="text-ink font-bold text-sm tabular-nums">{verificationCounts.total}</span>
              </div>
              <div className="p-2 rounded-control bg-[#ECFDF5] text-[#047857] border border-[#6EE7B7]">
                <span className="block text-xs">Verified</span>
                <span className="font-bold text-sm tabular-nums">{verificationCounts.verified}</span>
              </div>
              <div className="p-2 rounded-control bg-[#FFFBEB] text-[#92400E] border border-[#FCD34D]">
                <span className="block text-xs">Stale</span>
                <span className="font-bold text-sm tabular-nums">{verificationCounts.stale}</span>
              </div>
              <div className="p-2 rounded-control bg-[#F1F5F9] text-[#334155] border border-[#94A3B8]">
                <span className="block text-xs">Unverified</span>
                <span className="font-bold text-sm tabular-nums">{verificationCounts.unverified}</span>
              </div>
            </div>

            <div className="divide-y divide-line border border-line rounded-panel bg-surface overflow-hidden">
              {localShelters.length === 0 ? (
                <div className="p-6 text-center text-ink-muted text-xs bg-canvas">
                  Loading relief shelters...
                </div>
              ) : (
                localShelters.map((s) => {
                  const capacity = s.capacity || 0;
                  const hasFreshOccupancy = s.occupancy_status === 'reported' && s.reported_occupancy != null;
                  const occPct = hasFreshOccupancy && capacity > 0
                    ? Math.min(100, Math.round((s.reported_occupancy / capacity) * 100))
                    : 0;
                  const barColor = occPct >= 85 ? 'bg-critical' : occPct >= 60 ? 'bg-moderate' : 'bg-safe';
                  const occTimeLabel = s.occupancy_reported_at
                    ? new Date(s.occupancy_reported_at.endsWith('Z') ? s.occupancy_reported_at : `${s.occupancy_reported_at}Z`).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
                    : '';
                  const isVerified = s.data_status === 'verified';
                  const vTok = getVerificationToken(s.data_status);

                  return (
                    <div
                      key={`shelter-list-${s.id}`}
                      onClick={() => onPanToLocation && onPanToLocation(s.lat, s.lon, 15)}
                      className="bg-surface hover:bg-canvas p-3.5 space-y-2.5 cursor-pointer transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className={`w-8 h-8 rounded-control flex items-center justify-center shrink-0 ${vTok.iconBgClass}`}>
                            <Home className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-bold text-xs text-ink truncate">
                              #{s.id} · {s.name}
                            </h4>
                            <p className="text-xs text-ink-muted truncate">{s.district} · {s.status}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {s.verification_is_demo && (
                            <span className={`px-1.5 py-0.5 rounded-control text-[11px] font-semibold ${PROVENANCE_BADGE.demo}`}>
                              Demo
                            </span>
                          )}
                          <span className={`px-2 py-0.5 rounded-control text-xs font-semibold inline-flex items-center gap-1 ${vTok.badgeClass}`}>
                            {vTok.key === 'verified' ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : vTok.key === 'stale' ? (
                              <Clock className="w-3.5 h-3.5" />
                            ) : (
                              <ShieldAlert className="w-3.5 h-3.5" />
                            )}
                            <span>{vTok.label}</span>
                          </span>
                        </div>
                      </div>

                      <div className="p-2 rounded-control bg-canvas border border-line text-xs text-ink-muted">
                        {s.verification_reason ||
                          (isVerified
                            ? `Verified by ${s.verified_by || 'n/a'} on ${s.verified_date || 'n/a'}, source ${s.verification_source || 'n/a'}`
                            : 'No verification record yet')}
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="text-ink-muted font-medium">Occupancy</span>
                          {hasFreshOccupancy ? (
                            <span className="font-semibold text-ink tabular-nums text-right">
                              {s.reported_occupancy} / {capacity} · Manually reported, as of {occTimeLabel}
                            </span>
                          ) : (
                            <span className="font-semibold text-ink-muted">Not reported</span>
                          )}
                        </div>
                        {hasFreshOccupancy && (
                          <div className="w-full h-1.5 bg-subtle rounded-control overflow-hidden">
                            <div className={`h-full ${barColor}`} style={{ width: `${occPct}%` }} />
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-xs pt-2 border-t border-line text-ink-muted">
                        <div>
                          Capacity (demo): <b className="text-ink tabular-nums">{capacity || 'n/a'}</b>
                        </div>
                        <div>Elevation: <b className="text-ink tabular-nums">{s.elevation_m} m</b></div>
                        <div>
                          Reporter: <b className="text-ink">{hasFreshOccupancy ? (s.occupancy_reported_by || 'n/a') : 'Not reported'}</b>
                        </div>
                        <div>Emergency: <a href="tel:112" onClick={(e) => e.stopPropagation()} className="text-brand underline font-semibold">112</a></div>
                      </div>

                      <div className="pt-1 flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={(e) => handleOpenVerify(s, e)}
                            className="px-2.5 py-1 rounded-control bg-brand hover:bg-brand-hover text-white font-semibold text-xs transition-colors flex items-center gap-1"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>{isVerified ? 'Re-verify' : 'Verify'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleOpenOccupancyModal(s, e)}
                            className="px-2.5 py-1 rounded-control bg-surface hover:bg-subtle border border-line text-ink font-semibold text-xs transition-colors"
                          >
                            Report occupancy
                          </button>
                          {isVerified && (
                            <button
                              type="button"
                              onClick={(e) => handleUnverify(s, e)}
                              className="px-2.5 py-1 rounded-control bg-surface hover:bg-emergency-soft border border-line text-emergency-ink font-semibold text-xs transition-colors flex items-center gap-1"
                              title="Revoke verification"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Unverify</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => handleOpenHistory(s, e)}
                            className="px-2.5 py-1 rounded-control bg-surface hover:bg-subtle border border-line text-ink font-semibold text-xs transition-colors flex items-center gap-1"
                            title="View audit logs"
                          >
                            <History className="w-3.5 h-3.5 text-ink-muted" />
                            <span>Logs</span>
                          </button>
                        </div>

                        <span className="text-xs font-semibold text-brand flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          <span>Locate</span>
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 4: WHAT-IF SIMULATOR ================= */}
        {activeTab === 'whatif' && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
                <CloudRain className="w-4 h-4 text-brand" />
                <span>What-if flood simulator</span>
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Re-scores the 904 demo-area zones using the trained model.
              </p>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-ink">Predefined rainfall scenarios</span>
              <div className="grid grid-cols-1 gap-1.5">
                {(presets.length > 0 ? presets : [
                  { id: 'monsoon_baseline', rain_7d_mm: 65, rain_15d_mm: 145, rain_30d_mm: 280 },
                  { id: 'heavy_monsoon_surge', rain_7d_mm: 180, rain_15d_mm: 320, rain_30d_mm: 520 },
                  { id: 'extreme_cloudburst', rain_7d_mm: 260, rain_15d_mm: 390, rain_30d_mm: 580 },
                  { id: 'catastrophic_century_flood', rain_7d_mm: 380, rain_15d_mm: 550, rain_30d_mm: 820 }
                ]).map((p) => {
                  const title = getCleanPresetName(p);
                  const isSelected = selectedPreset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleApplyPreset(p.id)}
                      className={`p-2.5 rounded-control border text-left text-xs transition-colors flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'bg-brand-soft border-brand text-ink font-semibold'
                          : 'bg-canvas border-line text-ink hover:bg-subtle'
                      }`}
                    >
                      <span className="leading-snug">{title}</span>
                      <span className="text-xs text-ink-muted shrink-0 tabular-nums">
                        7d {p.rain_7d_mm} mm
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <form onSubmit={handleExecuteSimulation} className="space-y-3.5 pt-1">
              <div className="space-y-3 bg-canvas p-3.5 rounded-panel border border-line">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">Assumed rainfall sliders</span>
                  <button
                    type="button"
                    onClick={handleResetSlidersAndScenario}
                    className="text-xs text-brand hover:text-brand-hover underline font-semibold"
                  >
                    Reset to baseline
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="sim-rain-7d" className="text-ink-muted">Rainfall in last 7 days</label>
                    <span className="font-semibold text-ink tabular-nums">{rain7d} mm</span>
                  </div>
                  <input
                    id="sim-rain-7d"
                    name="rain7d"
                    type="range"
                    min="10"
                    max="500"
                    step="5"
                    value={rain7d}
                    onChange={(e) => handleRain7dChange(Number(e.target.value))}
                    className="w-full accent-brand"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="sim-rain-15d" className="text-ink-muted">Rainfall in last 15 days</label>
                    <span className="font-semibold text-ink tabular-nums">{rain15d} mm</span>
                  </div>
                  <input
                    id="sim-rain-15d"
                    name="rain15d"
                    type="range"
                    min="20"
                    max="800"
                    step="5"
                    value={rain15d}
                    onChange={(e) => handleRain15dChange(Number(e.target.value))}
                    className="w-full accent-brand"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="sim-rain-30d" className="text-ink-muted">Rainfall in last 30 days</label>
                    <span className="font-semibold text-ink tabular-nums">{rain30d} mm</span>
                  </div>
                  <input
                    id="sim-rain-30d"
                    name="rain30d"
                    type="range"
                    min="50"
                    max="1200"
                    step="10"
                    value={rain30d}
                    onChange={(e) => handleRain30dChange(Number(e.target.value))}
                    className="w-full accent-brand"
                  />
                </div>

                {isOutsideTrainingData && (
                  <div className="p-2.5 rounded-control bg-[#FFFBEB] border border-[#FCD34D] text-[#78350F] text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                    <span>Exceeds historical training range. Interpret score shifts with extra caution.</span>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={simulationLoading}
                className="w-full min-h-[44px] bg-brand hover:bg-brand-hover disabled:opacity-60 text-white font-semibold text-sm rounded-control flex items-center justify-center gap-2 transition-colors"
              >
                {simulationLoading ? (
                  <span>Re-scoring 904 zones...</span>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    <span>Run simulation</span>
                  </>
                )}
              </button>
            </form>

            {activeScenario?.isSimulated && simulationResult && (
              <div className="p-3.5 bg-[#F3E8FF]/60 border border-[#C4B5FD] rounded-panel text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink">Simulation outcome</span>
                  <span className={`px-2 py-0.5 rounded-control text-xs font-semibold ${PROVENANCE_BADGE.simulated}`}>
                    Simulated
                  </span>
                </div>
                <div className="text-ink space-y-1">
                  <div>• <b>{(simulationResult.zone_impact?.newly_high_risk_zones_count || 0) + (simulationResult.zone_impact?.newly_critical_zones_count || 0)}</b> zones moved to High or Critical risk score</div>
                  <div>• <b>{simulationResult.shelter_impact?.compromised_shelters_count || 0}</b> shelters in elevated-risk zones</div>
                  <div>• <b>{simulationResult.sos_impact?.sos_in_elevated_risk_zones || 0}</b> demo SOS requests in High/Critical zones</div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 5: AI DECISION-SUPPORT ASSISTANT ================= */}
        {activeTab === 'assistant' && (
          <AIAssistantPanel
            activeScenario={activeScenario}
            zonesGeoJSON={zonesGeoJSON}
            triageData={triageData}
            shelters={localShelters}
            onPanToLocation={onPanToLocation}
            onHighlightFeatures={onHighlightFeatures}
          />
        )}
      </div>

      {/* Dispatch Modal (Select Team & ETA) */}
      {dispatchModalOpen && (
        <div className="fixed inset-0 z-[2000] bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface rounded-panel max-w-sm w-full p-5 space-y-4 shadow-surface border border-line text-ink">
            <div>
              <h3 className="font-bold text-base text-ink">
                Dispatch emergency team
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Assign unit to SOS #{(targetSOS || activeSOS)?.id} ({(targetSOS || activeSOS)?.citizen_name})
              </p>
            </div>

            <form onSubmit={handleDispatchConfirm} className="space-y-3.5">
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-ink block">Assign demo unit</span>
                <div className="space-y-1.5">
                  {activeTeams.map((t) => {
                    const isAvail = t.status === 'Available';
                    return (
                      <label
                        key={t.id}
                        className={`flex items-center justify-between p-2.5 rounded-control border cursor-pointer text-xs transition-colors ${
                          selectedTeam === t.name
                            ? 'border-brand bg-brand-soft text-ink font-semibold'
                            : 'border-line bg-canvas text-ink hover:bg-subtle'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="assignedTeam"
                            value={t.name}
                            checked={selectedTeam === t.name}
                            onChange={(e) => setSelectedTeam(e.target.value)}
                            className="accent-brand"
                          />
                          <div>
                            <p className="font-semibold">{t.name}</p>
                            <p className="text-xs text-ink-muted">{t.base} · {t.capacity} cap</p>
                          </div>
                        </div>
                        <span
                          className={`text-xs font-semibold px-2 py-0.5 rounded-control border ${
                            isAvail
                              ? 'text-[#047857] bg-[#ECFDF5] border-[#6EE7B7]'
                              : 'text-brand bg-brand-soft border-brand-border'
                          }`}
                        >
                          {t.status}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <label htmlFor="dispatch-eta" className="text-ink-muted font-semibold">Estimated arrival time</label>
                  <span className="font-bold text-ink tabular-nums">{etaMinutes} mins</span>
                </div>
                <input
                  id="dispatch-eta"
                  name="etaMinutes"
                  type="range"
                  min="5"
                  max="60"
                  step="5"
                  value={etaMinutes}
                  onChange={(e) => setEtaMinutes(Number(e.target.value))}
                  className="w-full accent-brand"
                />
              </div>

              {sosUpdateError && (
                <div className="p-2.5 rounded-control bg-emergency-soft border border-emergency-border text-emergency-ink text-xs font-medium">
                  {sosUpdateError}
                </div>
              )}

              <div className="p-2.5 bg-canvas rounded-panel border border-line text-xs text-ink-muted">
                Demo notice: Updates operational triage status without notifying real emergency services.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  disabled={sosUpdateLoading}
                  onClick={() => {
                    setDispatchModalOpen(false);
                    setTargetSOS(null);
                  }}
                  className="px-3.5 py-2 rounded-control border border-line text-xs font-semibold text-ink hover:bg-subtle transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sosUpdateLoading}
                  className="px-4 py-2 rounded-control bg-brand hover:bg-brand-hover disabled:opacity-60 text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
                >
                  {sosUpdateLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Confirm assignment (demo)</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Shelter Verification Modal */}
      {verifyModalOpen && targetShelter && (
        <div className="fixed inset-0 z-[2000] bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface rounded-panel max-w-md w-full p-5 space-y-4 shadow-surface border border-line text-ink">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold text-base text-ink flex items-center gap-1.5">
                  <ShieldCheck className="w-5 h-5 text-brand" />
                  <span>Verify shelter facility</span>
                </h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  #{targetShelter.id} · {targetShelter.name} ({targetShelter.district})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVerifyModalOpen(false)}
                aria-label="Close verify modal"
                className="text-ink-muted hover:text-ink p-1 rounded-control"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-panel bg-brand-soft border border-brand-border text-xs text-ink space-y-1">
              <span className="font-semibold block">Physical existence &amp; location verification</span>
              <p className="text-ink-muted">
                Logs an audit record confirming physical shelter location, road access, and elevation.
              </p>
              <p className="text-[#78350F] font-semibold pt-1 border-t border-brand-border">
                Notice: Bed capacity ({targetShelter.capacity}) and occupancy remain demo data.
              </p>
            </div>

            <form onSubmit={handleConfirmVerify} className="space-y-3 text-xs">
              <div>
                <label htmlFor="verify-officer" className="font-semibold text-ink block mb-1">Verifier name / officer ID *</label>
                <input
                  id="verify-officer"
                  name="verifierName"
                  type="text"
                  required
                  value={verifierName}
                  onChange={(e) => setVerifierName(e.target.value)}
                  placeholder="e.g., District Disaster Mgmt Officer"
                  className="w-full bg-surface border border-line rounded-control p-2 text-xs text-ink"
                />
              </div>

              <div>
                <label htmlFor="verify-source" className="font-semibold text-ink block mb-1">Verification source *</label>
                <input
                  id="verify-source"
                  name="verifierSource"
                  type="text"
                  required
                  value={verifierSource}
                  onChange={(e) => setVerifierSource(e.target.value)}
                  placeholder="e.g., DC Office Kamrup / SDRF spotter"
                  className="w-full bg-surface border border-line rounded-control p-2 text-xs text-ink"
                />
              </div>

              <div>
                <label htmlFor="verify-date" className="font-semibold text-ink block mb-1">Verification date *</label>
                <input
                  id="verify-date"
                  name="verifiedDate"
                  type="date"
                  required
                  value={verifiedDate}
                  onChange={(e) => setVerifiedDate(e.target.value)}
                  className="w-full bg-surface border border-line rounded-control p-2 text-xs text-ink"
                />
              </div>

              <div>
                <label htmlFor="verify-notes" className="font-semibold text-ink block mb-1">Inspection remarks (optional)</label>
                <textarea
                  id="verify-notes"
                  name="verifierNote"
                  rows={2}
                  value={verifierNote}
                  onChange={(e) => setVerifierNote(e.target.value)}
                  placeholder="e.g., High-ground access confirmed"
                  className="w-full bg-surface border border-line rounded-control p-2 text-xs text-ink resize-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifyIsDemo}
                  onChange={(e) => setVerifyIsDemo(e.target.checked)}
                  className="accent-brand"
                />
                <span>Tag record as <span className={`px-1 py-0.5 rounded-control font-semibold ${PROVENANCE_BADGE.demo}`}>Demo</span> (test/drill click)</span>
              </label>

              {verifyError && (
                <div className="p-2.5 rounded-control bg-emergency-soft border border-emergency-border text-emergency-ink text-xs font-medium">
                  {verifyError}
                </div>
              )}

              <div>
                <label htmlFor="verify-auth-key" className="font-semibold text-ink block mb-1">Authority shared-secret key *</label>
                <input
                  id="verify-auth-key"
                  name="authorityKey"
                  type="password"
                  required
                  value={authorityKey}
                  onChange={(e) => setAuthorityKey(e.target.value)}
                  className="w-full bg-surface border border-line rounded-control p-2 text-xs font-mono text-ink"
                />
                <span className="text-xs text-ink-muted block mt-0.5">
                  Demo key: jaldhrishti-authority-dev-secret
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => setVerifyModalOpen(false)}
                  className="px-3.5 py-2 rounded-control border border-line text-xs font-semibold text-ink hover:bg-subtle transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={verifyLoading}
                  className="px-4 py-2 rounded-control bg-brand hover:bg-brand-hover text-white text-xs font-semibold transition-colors disabled:opacity-60"
                >
                  {verifyLoading ? 'Logging verification...' : 'Confirm & log verification'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Occupancy Report Modal */}
      {occupancyModalOpen && occTargetShelter && (
        <div className="fixed inset-0 z-[2000] bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface rounded-panel max-w-sm w-full p-5 space-y-4 shadow-surface border border-line text-ink">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold text-base text-ink">Report shelter occupancy</h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  #{occTargetShelter.id} · {occTargetShelter.name} (Capacity (demo): {occTargetShelter.capacity})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOccupancyModalOpen(false)}
                aria-label="Close occupancy modal"
                className="text-ink-muted hover:text-ink p-1 rounded-control"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmOccupancy} className="space-y-3 text-xs">
              <div>
                <label htmlFor="occ-count" className="font-semibold text-ink block mb-1">
                  Manually reported headcount (blank clears to Not reported)
                </label>
                <input
                  id="occ-count"
                  type="number"
                  min={0}
                  max={occTargetShelter.capacity}
                  value={occCountInput}
                  onChange={(e) => setOccCountInput(e.target.value)}
                  placeholder="Leave blank if untracked"
                  className="w-full bg-surface border border-line rounded-control p-2 text-xs text-ink tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="occ-reporter" className="font-semibold text-ink block mb-1">Reported by *</label>
                <input
                  id="occ-reporter"
                  type="text"
                  required
                  value={occReporterInput}
                  onChange={(e) => setOccReporterInput(e.target.value)}
                  placeholder="e.g., Camp Officer Bora"
                  className="w-full bg-surface border border-line rounded-control p-2 text-xs text-ink"
                />
              </div>

              <div>
                <label htmlFor="occ-auth-key" className="font-semibold text-ink block mb-1">Authority shared-secret key *</label>
                <input
                  id="occ-auth-key"
                  type="password"
                  required
                  value={authorityKey}
                  onChange={(e) => setAuthorityKey(e.target.value)}
                  className="w-full bg-surface border border-line rounded-control p-2 text-xs font-mono text-ink"
                />
              </div>

              {occError && (
                <div className="p-2.5 rounded-control bg-emergency-soft border border-emergency-border text-emergency-ink text-xs font-medium">
                  {occError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => setOccupancyModalOpen(false)}
                  className="px-3.5 py-2 rounded-control border border-line text-xs font-semibold text-ink hover:bg-subtle transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={occLoading}
                  className="px-4 py-2 rounded-control bg-brand hover:bg-brand-hover text-white text-xs font-semibold transition-colors disabled:opacity-60"
                >
                  {occLoading ? 'Saving...' : 'Save occupancy report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Audit History Modal */}
      {historyModalOpen && historyShelter && (
        <div className="fixed inset-0 z-[2000] bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface rounded-panel max-w-md w-full p-5 space-y-4 shadow-surface border border-line max-h-[85vh] flex flex-col text-ink">
            <div className="flex items-start justify-between shrink-0">
              <div>
                <h3 className="font-bold text-base text-ink flex items-center gap-1.5">
                  <History className="w-5 h-5 text-brand" />
                  <span>Shelter verification audit log</span>
                </h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  #{historyShelter.id} · {historyShelter.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModalOpen(false)}
                aria-label="Close audit history"
                className="text-ink-muted hover:text-ink p-1 rounded-control"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 space-y-2 pr-1">
              {historyLoading ? (
                <div className="p-6 text-center text-xs text-ink-muted">Loading audit history...</div>
              ) : historyLogs.length === 0 ? (
                <div className="p-6 text-center text-xs text-ink-muted bg-canvas rounded-panel border border-line">
                  No verification actions recorded yet for this facility.
                </div>
              ) : (
                historyLogs.map((log) => (
                  <div key={log.id} className="p-3 bg-canvas rounded-panel border border-line text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`px-2 py-0.5 rounded-control text-xs font-semibold ${
                        log.action === 'verify' ? 'bg-[#ECFDF5] text-[#047857]' : 'bg-emergency-soft text-emergency-ink'
                      }`}>
                        {log.action}
                      </span>
                      <span className="text-xs text-ink-muted tabular-nums">
                        {log.at ? new Date(log.at).toLocaleString() : ''}
                      </span>
                    </div>
                    <div className="text-ink font-medium">
                      By: <b>{log.by}</b> {log.source ? `(${log.source})` : ''}
                    </div>
                    {log.note && (
                      <p className="text-xs text-ink-muted bg-surface p-2 rounded-control border border-line">
                        &ldquo;{log.note}&rdquo;
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="shrink-0 pt-2 border-t border-line flex justify-end">
              <button
                type="button"
                onClick={() => setHistoryModalOpen(false)}
                className="px-4 py-2 rounded-control bg-subtle hover:bg-line/70 text-xs font-semibold text-ink transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
