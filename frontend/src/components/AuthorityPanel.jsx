import React, { useState, useMemo, useEffect } from 'react';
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
  RotateCcw
} from 'lucide-react';
import AIAssistantPanel from './AIAssistantPanel';
import {
  verifyEntity,
  unverifyEntity,
  fetchVerificationHistory,
  fetchShelters,
  DEFAULT_AUTHORITY_KEY
} from '../api';
import { PROVENANCE_BADGE, getRiskToken, getVerificationToken } from '../tokens/statusTokens';

function maskPhone(phone) {
  if (!phone) return '+91-98xxx-xxx00';
  if (phone.includes('xxx')) return phone;
  const digits = phone.replace(/\D/g, '');
  const last2 = digits.slice(-2) || '00';
  const prefix2 = digits.length >= 10 ? digits.slice(-10, -8) : '98';
  return `+91-${prefix2}xxx-xxx${last2}`;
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
  shelters = [],
  teams = [],
  presets = [],
  onRunSimulation,
  onResetScenario,
  activeScenario,
  simulationResult,
  simulationLoading,
  onPanToLocation,
  selectedSOSId,
  onSelectSOS
}) {
  const [activeTab, setActiveTab] = useState('queue'); // 'queue' | 'teams' | 'shelters' | 'whatif'

  const activeTeams = teams && teams.length > 0 ? teams : DEMO_TEAMS;

  // SOS Queue filters & search
  const [statusFilter, setStatusFilter] = useState('Pending'); // 'Pending' | 'Dispatched' | 'Rescued' | 'all'
  const [searchQuery, setSearchQuery] = useState('');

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
  const [verifierName, setVerifierName] = useState('District Disaster Mgmt Officer');
  const [verifierSource, setVerifierSource] = useState('Field Inspection (DDMA/SDRF)');
  const [verifierNote, setVerifierNote] = useState('Location & elevation confirmed. Shelter operational.');
  const [authorityKey, setAuthorityKey] = useState(DEFAULT_AUTHORITY_KEY);
  const [verifyLoading, setVerifyLoading] = useState(false);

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
    setVerifyModalOpen(true);
  };

  const handleConfirmVerify = async (e) => {
    e.preventDefault();
    if (!targetShelter) return;
    setVerifyLoading(true);
    try {
      const res = await verifyEntity(
        'shelter',
        targetShelter.id,
        {
          verified_by: verifierName,
          source: verifierSource,
          note: verifierNote
        },
        authorityKey
      );
      setLocalShelters((prev) =>
        prev.map((item) => (item.id === targetShelter.id ? res.entity : item))
      );
      setVerifyModalOpen(false);
      setToastMessage(`Verified shelter #${targetShelter.id} (${targetShelter.name})`);
      setTimeout(() => setToastMessage(''), 3500);
    } catch (err) {
      alert(`Verification failed: ${err.message}`);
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
          by: verifierName || 'DDMA Lead',
          note: 'Verification revoked by authority'
        },
        authorityKey
      );
      setLocalShelters((prev) =>
        prev.map((item) => (item.id === s.id ? res.entity : item))
      );
      setToastMessage(`Revoked verification for shelter #${s.id}`);
      setTimeout(() => setToastMessage(''), 3500);
    } catch (err) {
      alert(`Revocation failed: ${err.message}`);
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
      // 1. Status Filter
      if (statusFilter !== 'all' && item.status.toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
      // 2. Search Query Filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const nameMatch = item.citizen_name?.toLowerCase().includes(q);
        const noteMatch = (item.notes || item.message || '')?.toLowerCase().includes(q);
        const phoneMatch = item.phone?.toLowerCase().includes(q);
        const waterMatch = item.water_depth_level?.toLowerCase().includes(q);
        const specialMatch =
          (item.has_medical_emergency && 'medical'.includes(q)) ||
          (item.has_elderly && 'elderly'.includes(q)) ||
          (item.has_infants && 'infant'.includes(q));
        if (!nameMatch && !noteMatch && !phoneMatch && !waterMatch && !specialMatch) {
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
      pending: queue.filter((x) => x.status?.toLowerCase() === 'pending').length,
      dispatched: queue.filter((x) => x.status?.toLowerCase() === 'dispatched').length,
      rescued: queue.filter((x) => x.status?.toLowerCase() === 'rescued').length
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

  // Open dispatch modal for specific SOS
  const handleOpenDispatch = (item) => {
    setTargetSOS(item);
    const currTeam = activeTeams.find((t) => t.name === selectedTeam);
    if (!currTeam || currTeam.status !== 'Available') {
      const avail = activeTeams.find((t) => t.status === 'Available');
      if (avail) setSelectedTeam(avail.name);
    }
    setDispatchModalOpen(true);
  };

  // Submit dispatch action
  const handleDispatchConfirm = async (e) => {
    e.preventDefault();
    const itemToDispatch = targetSOS || activeSOS;
    if (!itemToDispatch) return;

    await onUpdateSOSStatus(
      itemToDispatch.id,
      'Dispatched',
      selectedTeam,
      etaMinutes,
      'Emergency response unit dispatched'
    );

    setDispatchModalOpen(false);
    setTargetSOS(null);
    setToastMessage(`Dispatched ${selectedTeam} to #${itemToDispatch.id}`);
    setTimeout(() => setToastMessage(''), 3500);
  };

  return (
    <div className="flex flex-col h-full w-full max-w-full bg-surface border-r border-line text-ink overflow-hidden font-sans">
      {/* Panel Header */}
      <div className="px-3.5 sm:px-4 py-3 border-b border-line bg-canvas flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-ink truncate">Rescue control operations</h2>
          <p className="text-xs text-ink-muted truncate">Kamrup Metropolitan coordination</p>
        </div>
        <span className={`px-2 py-0.5 rounded-control text-xs font-semibold shrink-0 ${PROVENANCE_BADGE.demo}`}>
          Demo data
        </span>
      </div>

      {/* Confirmation Toast */}
      {toastMessage && (
        <div className="mx-3 mt-2 px-3 py-2 bg-[#ECFDF5] border border-[#6EE7B7] text-[#047857] rounded-control text-xs font-semibold flex items-center gap-2 shrink-0">
          <Check className="w-4 h-4 shrink-0" />
          <span className="truncate">{toastMessage}</span>
        </div>
      )}

      {/* 5 Unified Tabs: Queue | Teams | Shelters | What-If | AI Agent */}
      <div className="flex items-center w-full min-w-0 max-w-full border-b border-line bg-subtle p-1 gap-1 text-xs font-semibold shrink-0 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('queue')}
          className={`flex-1 min-w-fit px-2 py-2 rounded-control text-center transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
            activeTab === 'queue'
              ? 'bg-surface text-brand border border-line'
              : 'text-ink-muted hover:text-ink hover:bg-surface/60'
          }`}
        >
          <span>Queue</span>
          {statusCounts.pending > 0 && (
            <span className="px-1.5 py-0.5 rounded-control bg-emergency text-white text-xs font-bold leading-none shrink-0 font-mono tabular-nums">
              {statusCounts.pending}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('teams')}
          className={`flex-1 min-w-fit px-2 py-2 rounded-control text-center transition-colors whitespace-nowrap ${
            activeTab === 'teams'
              ? 'bg-surface text-brand border border-line'
              : 'text-ink-muted hover:text-ink hover:bg-surface/60'
          }`}
        >
          <span>Teams</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('shelters')}
          className={`flex-1 min-w-fit px-2 py-2 rounded-control text-center transition-colors whitespace-nowrap ${
            activeTab === 'shelters'
              ? 'bg-surface text-brand border border-line'
              : 'text-ink-muted hover:text-ink hover:bg-surface/60'
          }`}
        >
          <span>Shelters</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('whatif')}
          className={`flex-1 min-w-fit px-2 py-2 rounded-control text-center transition-colors whitespace-nowrap ${
            activeTab === 'whatif'
              ? 'bg-surface text-brand border border-line'
              : 'text-ink-muted hover:text-ink hover:bg-surface/60'
          }`}
        >
          <span>What-If</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('assistant')}
          className={`flex-1 min-w-fit px-2 py-2 rounded-control text-center transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
            activeTab === 'assistant'
              ? 'bg-brand text-white'
              : 'text-brand hover:bg-brand-soft'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>AI Agent</span>
        </button>
      </div>

      {/* Tab Content Container */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {/* ================= TAB 1: SOS QUEUE ================= */}
        {activeTab === 'queue' && (
          <div className="space-y-3">
            {/* If a specific SOS is clicked -> Show Detail Panel */}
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
                        <span className={`text-xs px-2 py-0.5 rounded-control font-semibold ${getRiskToken(activeSOS.priority_level).badgeClass}`}>
                          {activeSOS.priority_level}
                        </span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-control font-semibold border ${
                            activeSOS.status === 'Pending'
                              ? 'bg-emergency-soft text-emergency-ink border-emergency-border'
                              : activeSOS.status === 'Dispatched'
                              ? 'bg-brand-soft text-brand border-brand-border'
                              : 'bg-[#ECFDF5] text-[#047857] border-[#6EE7B7]'
                          }`}
                        >
                          {activeSOS.status}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted mt-1">
                        Phone: <span className="font-mono text-ink font-semibold">{maskPhone(activeSOS.phone)}</span>
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-2xl font-bold text-emergency font-mono tabular-nums leading-none" title="Urgency score: hand-authored demo value">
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
                    <span className="px-2 py-0.5 rounded-control bg-subtle text-ink border border-line font-medium">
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
                          Distance: <b className="text-ink font-mono">{activeSOS.nearest_shelter?.distance_km ?? 1.4} km</b>
                        </div>
                        <div>
                          Space: <b className="text-ink">{activeSOS.nearest_shelter?.available_capacity ?? 400} beds (demo data)</b>
                        </div>
                        <div>
                          Status: <span className="font-semibold text-[#047857]">Active</span>
                        </div>
                        <div>
                          Emergency: <a href="tel:112" className="text-brand underline font-semibold">112</a>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Dispatch / Status Actions */}
                  <div className="pt-2 space-y-2">
                    {activeSOS.status === 'Pending' && (
                      <button
                        type="button"
                        onClick={() => handleOpenDispatch(activeSOS)}
                        className="w-full min-h-[44px] bg-brand hover:bg-brand-hover text-white rounded-control text-xs font-semibold transition-colors flex items-center justify-center gap-2"
                      >
                        <Truck className="w-4 h-4" />
                        <span>Dispatch team (demo)</span>
                      </button>
                    )}

                    {activeSOS.status === 'Dispatched' && (
                      <div className="p-3 bg-[#FFFBEB] rounded-panel border border-[#FCD34D] text-xs text-[#78350F] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Truck className="w-4 h-4 text-[#B45309] shrink-0" />
                          <div>
                            <p className="font-bold">Team dispatched</p>
                            <p className="text-xs">
                              {activeSOS.assigned_team || 'SDRF Boat Unit 2'} · ETA: {activeSOS.estimated_eta_min || 20} min
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenDispatch(activeSOS)}
                          className="text-xs text-brand underline font-semibold shrink-0"
                        >
                          Reassign
                        </button>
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
              <div className="space-y-2.5">
                {/* Search Bar */}
                <div className="relative">
                  <label htmlFor="sos-queue-search" className="sr-only">Search SOS requests</label>
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-ink-muted" />
                  <input
                    id="sos-queue-search"
                    name="sosQueueSearch"
                    type="text"
                    placeholder="Search by name, phone, needs..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full text-xs pl-8 pr-12 py-2 rounded-control border border-line bg-canvas focus:bg-surface focus:border-brand transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-2 text-xs text-ink-muted hover:text-ink"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {/* Filters: Pending / Dispatched / Rescued / All */}
                <div className="flex items-center flex-wrap gap-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setStatusFilter('Pending')}
                    className={`px-2 py-1.5 rounded-control font-semibold transition-colors shrink-0 flex items-center gap-1 ${
                      statusFilter === 'Pending'
                        ? 'bg-brand text-white'
                        : 'bg-canvas border border-line text-ink-muted hover:text-ink hover:bg-subtle'
                    }`}
                  >
                    <span>Pending</span>
                    <span className="font-mono tabular-nums">({statusCounts.pending})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setStatusFilter('Dispatched')}
                    className={`px-2.5 py-1.5 rounded-control font-semibold transition-colors shrink-0 flex items-center gap-1 ${
                      statusFilter === 'Dispatched'
                        ? 'bg-brand text-white'
                        : 'bg-canvas border border-line text-ink-muted hover:text-ink hover:bg-subtle'
                    }`}
                  >
                    <span>Dispatched</span>
                    <span className="font-mono tabular-nums">({statusCounts.dispatched})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setStatusFilter('Rescued')}
                    className={`px-2.5 py-1.5 rounded-control font-semibold transition-colors shrink-0 flex items-center gap-1 ${
                      statusFilter === 'Rescued'
                        ? 'bg-brand text-white'
                        : 'bg-canvas border border-line text-ink-muted hover:text-ink hover:bg-subtle'
                    }`}
                  >
                    <span>Rescued</span>
                    <span className="font-mono tabular-nums">({statusCounts.rescued})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setStatusFilter('all')}
                    className={`px-2.5 py-1.5 rounded-control font-semibold transition-colors shrink-0 flex items-center gap-1 ${
                      statusFilter === 'all'
                        ? 'bg-brand text-white'
                        : 'bg-canvas border border-line text-ink-muted hover:text-ink hover:bg-subtle'
                    }`}
                  >
                    <span>All</span>
                    <span className="font-mono tabular-nums">({statusCounts.all})</span>
                  </button>
                </div>

                {/* Dense Queue Table/Rows */}
                <div className="divide-y divide-line border border-line rounded-panel bg-surface overflow-hidden">
                  {sortedAndFilteredQueue.length === 0 ? (
                    <div className="p-6 text-center text-ink-muted text-xs bg-canvas">
                      No calls matching &ldquo;{searchQuery || statusFilter}&rdquo;.
                    </div>
                  ) : (
                    sortedAndFilteredQueue.map((item) => {
                      const isSelected = selectedSOSId === item.id;
                      const noteText = item.notes || item.message || 'Distress call registered';
                      const pTok = getRiskToken(item.priority_level);

                      return (
                        <div
                          key={`compact-row-${item.id}`}
                          onClick={() => handleRowClick(item)}
                          className={`px-3 py-2.5 transition-colors cursor-pointer text-xs ${
                            isSelected ? 'bg-brand-soft' : 'bg-surface hover:bg-canvas'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 leading-snug">
                            <span className="font-bold text-ink truncate">
                              #{item.id} · {item.citizen_name}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className={`text-xs px-1.5 py-0.5 rounded-control font-semibold ${pTok.badgeClass}`}>
                                {item.priority_level}
                              </span>
                              <span className="font-bold text-sm text-emergency font-mono tabular-nums" title="Urgency score: hand-authored demo value">
                                {Math.round(item.urgency_score)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 text-xs text-ink-muted mt-0.5 truncate">
                            <span>{item.people_count} {item.people_count === 1 ? 'person' : 'people'}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-ink">{item.water_depth_level} water</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">
                              {item.has_medical_emergency
                                ? 'Medical'
                                : item.has_infants
                                ? 'Infant'
                                : item.has_elderly
                                ? 'Elderly'
                                : 'Standard'}
                            </span>
                            {item.status === 'Dispatched' && (
                              <span className="text-xs text-brand font-semibold shrink-0 ml-auto">
                                Dispatched
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-ink-muted truncate mt-0.5">
                            &ldquo;{noteText}&rdquo;
                          </p>
                        </div>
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
            <div className="flex items-center justify-between gap-2 pb-1">
              <div>
                <h3 className="text-sm font-bold text-ink">Emergency response teams</h3>
                <p className="text-xs text-ink-muted">SDRF, NDRF, and medical units in Kamrup Metropolitan</p>
              </div>
              <span className={`px-2 py-0.5 rounded-control text-xs font-semibold shrink-0 ${PROVENANCE_BADGE.demo}`}>
                Demo data
              </span>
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
                      <div>Capacity: <b className="text-ink font-mono">{team.capacity} persons</b></div>
                      <div>Crew: <b className="text-ink font-mono">{team.personnel} staff</b></div>
                      <div>Radio: <b className="text-ink font-mono">CH-07 (SDRF)</b></div>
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
            <div className="flex items-center justify-between gap-2 pb-1">
              <div>
                <h3 className="text-sm font-bold text-ink">Designated relief shelters</h3>
                <p className="text-xs text-ink-muted">Verification audit &amp; listed bed capacity</p>
              </div>
              <span className={`px-2 py-0.5 rounded-control text-xs font-semibold shrink-0 ${PROVENANCE_BADGE.demo}`}>
                Demo data
              </span>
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
                <span className="text-ink font-bold text-sm font-mono tabular-nums">{verificationCounts.total}</span>
              </div>
              <div className="p-2 rounded-control bg-[#ECFDF5] text-[#047857] border border-[#6EE7B7]">
                <span className="block text-xs">Verified</span>
                <span className="font-bold text-sm font-mono tabular-nums">{verificationCounts.verified}</span>
              </div>
              <div className="p-2 rounded-control bg-[#FFFBEB] text-[#92400E] border border-[#FCD34D]">
                <span className="block text-xs">Stale</span>
                <span className="font-bold text-sm font-mono tabular-nums">{verificationCounts.stale}</span>
              </div>
              <div className="p-2 rounded-control bg-[#F1F5F9] text-[#334155] border border-[#94A3B8]">
                <span className="block text-xs">Unverified</span>
                <span className="font-bold text-sm font-mono tabular-nums">{verificationCounts.unverified}</span>
              </div>
            </div>

            <div className="divide-y divide-line border border-line rounded-panel bg-surface overflow-hidden">
              {localShelters.length === 0 ? (
                <div className="p-6 text-center text-ink-muted text-xs bg-canvas">
                  Loading relief shelters...
                </div>
              ) : (
                localShelters.map((s) => {
                  const capacity = s.capacity || 100;
                  const occupancy = s.current_occupancy || 0;
                  const occPct = Math.min(100, Math.round((occupancy / capacity) * 100));
                  const barColor = occPct >= 85 ? 'bg-critical' : occPct >= 60 ? 'bg-moderate' : 'bg-safe';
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

                        <span className={`px-2 py-0.5 rounded-control text-xs font-semibold inline-flex items-center gap-1 shrink-0 ${vTok.badgeClass}`}>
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

                      <div className="p-2 rounded-control bg-canvas border border-line text-xs space-y-1">
                        <div className="flex items-center justify-between text-ink-muted flex-wrap gap-1">
                          <span>
                            Verified by: <b className="text-ink">{s.verified_by || 'Unrecorded'}</b>
                          </span>
                          {s.verified_at && (
                            <span className="font-mono">{new Date(s.verified_at).toLocaleDateString()}</span>
                          )}
                        </div>
                        {s.verification_source && (
                          <div className="text-ink-muted">
                            Source: <b className="text-ink">{s.verification_source}</b>
                          </div>
                        )}
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-ink-muted font-medium">Occupancy (demo)</span>
                          <span className="font-semibold text-ink font-mono tabular-nums">
                            {occupancy} / {capacity} ({occPct}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-subtle rounded-control overflow-hidden">
                          <div className={`h-full ${barColor}`} style={{ width: `${occPct}%` }} />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-xs pt-2 border-t border-line text-ink-muted">
                        <div>
                          Capacity: <b className="text-ink font-mono">{capacity} beds</b>{' '}
                          <span className={`px-1 py-0.5 rounded-control text-xs ${PROVENANCE_BADGE.demo}`}>Demo</span>
                        </div>
                        <div>Elevation: <b className="text-ink font-mono">{s.elevation_m} m</b></div>
                        <div>Available: <b className="text-[#047857] font-mono">{s.available_capacity ?? (capacity - occupancy)} beds</b></div>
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
                      <span className="text-xs text-ink-muted shrink-0 font-mono tabular-nums">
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
                    <span className="font-semibold font-mono text-ink tabular-nums">{rain7d} mm</span>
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
                    <span className="font-semibold font-mono text-ink tabular-nums">{rain15d} mm</span>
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
                    <span className="font-semibold font-mono text-ink tabular-nums">{rain30d} mm</span>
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
            onPanToLocation={onPanToLocation}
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
                  <span className="font-bold text-ink font-mono tabular-nums">{etaMinutes} mins</span>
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

              <div className="p-2.5 bg-canvas rounded-panel border border-line text-xs text-ink-muted">
                Demo notice: Updates operational triage status without notifying real emergency services.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => {
                    setDispatchModalOpen(false);
                    setTargetSOS(null);
                  }}
                  className="px-3.5 py-2 rounded-control border border-line text-xs font-semibold text-ink hover:bg-subtle transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-control bg-brand hover:bg-brand-hover text-white text-xs font-semibold transition-colors"
                >
                  Confirm dispatch (demo)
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
                <label htmlFor="verify-notes" className="font-semibold text-ink block mb-1">Inspection remarks</label>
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
                      <span className="text-xs text-ink-muted font-mono tabular-nums">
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
