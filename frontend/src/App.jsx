import React, { useState, useEffect, useCallback } from 'react';
import Navbar from './components/Navbar';
import MapViewer from './components/MapViewer';
import CitizenPanel from './components/CitizenPanel';
import AuthorityPanel from './components/AuthorityPanel';
import SOSModal from './components/SOSModal';
import ZoneInspectorModal from './components/ZoneInspectorModal';
import WelcomeModal from './components/WelcomeModal';
import HowCalculatedModal from './components/HowCalculatedModal';
import { getSosStageToken } from './tokens/statusTokens';

import {
  fetchHealth,
  fetchZones,
  fetchShelters,
  calculateRoute,
  recommendShelters,
  submitSOS,
  fetchSOSTriage,
  updateSOSStatus,
  fetchSimulationPresets,
  runSimulation,
  fetchVerificationSummary
} from './api';

// Haversine distance in km
function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Find nearest area risk properties from loaded GeoJSON
function findNearestAreaRisk(lat, lon, zonesGeoJSON) {
  if (!zonesGeoJSON?.features?.length) {
    return { risk_score: 0, risk_level: 'Low' };
  }
  let best = null;
  let bestDist = Infinity;
  for (const f of zonesGeoJSON.features) {
    const p = f.properties;
    if (p?.centroid_lat == null || p?.centroid_lon == null) continue;
    const d = (p.centroid_lat - lat) ** 2 + (p.centroid_lon - lon) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best || { risk_score: 0, risk_level: 'Low' };
}

// Demo Emergency Response Teams stationed in Kamrup Metropolitan
export const INITIAL_DEMO_TEAMS = [
  {
    id: 'team-1',
    name: 'SDRF Boat Unit 1',
    type: 'Inflatable Motorboat',
    base: 'Bharalumukh Riverfront',
    capacity: 8,
    personnel: 5,
    status: 'Available',
    assignedRequestId: null,
    assignedCitizenName: null,
    lat: 26.1760,
    lon: 91.7280
  },
  {
    id: 'team-2',
    name: 'SDRF Boat Unit 2',
    type: 'High-Capacity Rescue Boat',
    base: 'Pandu River Port',
    capacity: 12,
    personnel: 6,
    status: 'Available',
    assignedRequestId: null,
    assignedCitizenName: null,
    lat: 26.1680,
    lon: 91.7030
  },
  {
    id: 'team-3',
    name: 'NDRF Quick Response Team 4',
    type: 'Amphibious Transport',
    base: 'Khanapara Depot',
    capacity: 16,
    personnel: 8,
    status: 'Available',
    assignedRequestId: null,
    assignedCitizenName: null,
    lat: 26.1240,
    lon: 91.8260
  },
  {
    id: 'team-4',
    name: 'Civil Defense Paramedic Unit',
    type: 'Mobile Trauma Ambulance',
    base: 'GMCH Bhangagarh',
    capacity: 4,
    personnel: 4,
    status: 'Available',
    assignedRequestId: null,
    assignedCitizenName: null,
    lat: 26.1610,
    lon: 91.7700
  }
];

export default function App() {
  const [activeTab, setActiveTab] = useState('citizen'); // 'citizen' | 'authority'
  const [health, setHealth] = useState(null);

  // Teams State (reads dynamically into summary row and Teams tab)
  const [teams, setTeams] = useState(INITIAL_DEMO_TEAMS);

  // Map spatial layers
  const [zonesGeoJSON, setZonesGeoJSON] = useState(null);
  const [baselineZonesGeoJSON, setBaselineZonesGeoJSON] = useState(null);
  const [mapCompareMode, setMapCompareMode] = useState('after'); // 'after' | 'before'
  const [shelters, setShelters] = useState([]);
  const [sosRequests, setSosRequests] = useState([]);
  const [routeData, setRouteData] = useState(null);
  const [selectedZone, setSelectedZone] = useState(null);
  const [recenterCoords, setRecenterCoords] = useState(null);

  // Citizen 3-step guided flow state
  const [citizenStep, setCitizenStep] = useState(1);
  const [isTrackingSOS, setIsTrackingSOS] = useState(false);
  const [trackedReferenceCode, setTrackedReferenceCode] = useState(() => {
    try {
      return localStorage.getItem('jaldhrishti_last_sos_code') || '';
    } catch {
      return '';
    }
  });
  const [userLocation, setUserLocation] = useState(null);
  const [userAreaRisk, setUserAreaRisk] = useState(null);
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [shelterIndex, setShelterIndex] = useState(0);
  const [shelterError, setShelterError] = useState('');
  const [routeMode, setRouteMode] = useState('safe'); // 'safe' | 'shortest'
  const [routeError, setRouteError] = useState('');

  // Loading flags
  const [routingLoading, setRoutingLoading] = useState(false);
  const [shelterLoading, setShelterLoading] = useState(false);
  const [shelterRecommendations, setShelterRecommendations] = useState(null);

  // Authority & verification summary state
  const [triageData, setTriageData] = useState(null);
  const [verificationSummary, setVerificationSummary] = useState(null);
  const [triageLoading, setTriageLoading] = useState(false);
  const [simulationPresets, setSimulationPresets] = useState([]);
  const [simulationResult, setSimulationResult] = useState(null);
  const [simulationLoading, setSimulationLoading] = useState(false);
  const [activeScenario, setActiveScenario] = useState({
    name: 'Demo scenario: moderate rainfall (assumed)',
    description: '65mm (7d) · 145mm (15d) · 280mm (30d)',
    isSimulated: false,
    rain7d: 65,
    rain15d: 145,
    rain30d: 280
  });

  // Modals
  const [isSOSModalOpen, setIsSOSModalOpen] = useState(false);
  const [isWelcomeOpen, setIsWelcomeOpen] = useState(() => {
    try {
      return !localStorage.getItem('jaldhrishti_welcome_seen');
    } catch {
      return true;
    }
  });
  const [isHowCalculatedOpen, setIsHowCalculatedOpen] = useState(false);

  const handleCloseWelcome = () => {
    setIsWelcomeOpen(false);
    try {
      localStorage.setItem('jaldhrishti_welcome_seen', 'true');
    } catch {
      // Ignore storage errors
    }
  };

  // Keep teams state in sync with triageData queue status
  useEffect(() => {
    if (!triageData?.queue) return;
    const assigned = triageData.queue.filter(
      (x) => getSosStageToken(x.status).category === 'active_team' && x.assigned_team
    );
    setTeams((prevTeams) =>
      prevTeams.map((team) => {
        const match = assigned.find((d) => d.assigned_team === team.name);
        if (match) {
          return {
            ...team,
            status: 'Dispatched',
            assignedRequestId: match.id,
            assignedCitizenName: match.citizen_name || `Citizen #${match.id}`
          };
        }
        return {
          ...team,
          status: 'Available',
          assignedRequestId: null,
          assignedCitizenName: null
        };
      })
    );
  }, [triageData?.queue]);

  // Poll SOS triage queue every 10s while Authority view is active so updates appear reliably
  useEffect(() => {
    if (activeTab !== 'authority') return undefined;
    let cancelled = false;
    const refreshQueue = async () => {
      try {
        const fresh = await fetchSOSTriage();
        if (!cancelled && fresh) {
          setTriageData(fresh);
          setSosRequests(fresh.queue || []);
        }
      } catch {
        // Silent background poll miss; manual actions surface explicit error
      }
    };
    refreshQueue();
    const timerId = window.setInterval(refreshQueue, 10000);
    return () => {
      cancelled = true;
      window.clearInterval(timerId);
    };
  }, [activeTab]);

  // 1. Initial Data Loading on Mount
  useEffect(() => {
    async function initPlatform() {
      try {
        const h = await fetchHealth().catch(() => null);
        setHealth(h);

        const [zones, sList, triage, presets, verSummary] = await Promise.all([
          fetchZones('Kamrup Metropolitan').catch(() => null),
          fetchShelters('Kamrup Metropolitan').catch(() => []),
          fetchSOSTriage().catch(() => null),
          fetchSimulationPresets().catch(() => []),
          fetchVerificationSummary('shelter', 'Kamrup Metropolitan').catch(() => null)
        ]);

        if (zones) {
          setZonesGeoJSON(zones);
          setBaselineZonesGeoJSON(zones);
        }
        setShelters(sList || []);
        if (triage) {
          setTriageData(triage);
          setSosRequests(triage.queue || []);
        }
        setSimulationPresets(presets || []);
        setVerificationSummary(verSummary);
      } catch (err) {
        console.error('Initial platform load error:', err);
      }
    }
    initPlatform();
  }, []);

  // Recompute user's area risk if scenario changes while userLocation is set
  useEffect(() => {
    if (userLocation && zonesGeoJSON) {
      setUserAreaRisk(findNearestAreaRisk(userLocation.lat, userLocation.lon, zonesGeoJSON));
    }
  }, [zonesGeoJSON, userLocation]);

  // Demo fallback point (Ulubari, Central Guwahati) when device GPS is unavailable or outside Kamrup coverage
  const DEMO_GPS_POINT = {
    lat: 26.1740,
    lon: 91.7580,
    label: 'Ulubari, Guwahati (demo GPS)'
  };

  // Select location (from GPS, map tap, or quick place) and move to Step 2
  const handleSelectCitizenLocation = useCallback(
    (lat, lon, label = 'Selected location on map', notice = '') => {
      setLocationError(notice);
      setShelterError('');
      setRouteError('');
      setRouteData(null);
      setShelterRecommendations(null);
      setShelterIndex(0);

      setUserLocation({ lat, lon, label });
      setUserAreaRisk(findNearestAreaRisk(lat, lon, zonesGeoJSON));
      setHighlightedLandmark(null);
      setRecenterCoords([lat, lon]);
      setCitizenStep(2);
    },
    [zonesGeoJSON]
  );

  // Use browser GPS (high-accuracy -> low-accuracy retry -> transparent Guwahati demo fallback)
  const handleUseCurrentLocation = () => {
    setLocationError('');
    if (!navigator.geolocation) {
      handleSelectCitizenLocation(
        DEMO_GPS_POINT.lat,
        DEMO_GPS_POINT.lon,
        DEMO_GPS_POINT.label,
        'Browser GPS unavailable — using demo point.'
      );
      return;
    }

    const handleCoordsSuccess = (pos) => {
      setLocationLoading(false);
      const { latitude, longitude, accuracy } = pos.coords;
      const distFromGuwahati = distanceKm(latitude, longitude, 26.15, 91.75);
      if (distFromGuwahati > 80) {
        handleSelectCitizenLocation(
          DEMO_GPS_POINT.lat,
          DEMO_GPS_POINT.lon,
          DEMO_GPS_POINT.label,
          `Detected ${latitude.toFixed(4)}, ${longitude.toFixed(4)} (outside Guwahati demo area) — using demo point.`
        );
        return;
      }
      const coarseNotice =
        typeof accuracy === 'number' && accuracy > 1000
          ? `Approximate browser location (±${(accuracy / 1000).toFixed(1)} km) — tap map to refine.`
          : '';
      handleSelectCitizenLocation(latitude, longitude, 'Your current location', coarseNotice);
    };

    const handleCoordsFallback = (err) => {
      setLocationLoading(false);
      const msg =
        err?.code === 1
          ? 'Location permission blocked — using demo point.'
          : 'Device GPS unavailable — using demo point.';
      handleSelectCitizenLocation(
        DEMO_GPS_POINT.lat,
        DEMO_GPS_POINT.lon,
        DEMO_GPS_POINT.label,
        msg
      );
    };

    setLocationLoading(true);
    navigator.geolocation.getCurrentPosition(
      handleCoordsSuccess,
      (err) => {
        if (err?.code === 1) {
          handleCoordsFallback(err);
          return;
        }
        navigator.geolocation.getCurrentPosition(
          handleCoordsSuccess,
          handleCoordsFallback,
          { enableHighAccuracy: false, timeout: 5000, maximumAge: 60000 }
        );
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 0 }
    );
  };

  // Step 2 -> Step 3: Find nearest shelters
  const handleFindCitizenShelters = async () => {
    if (!userLocation) return;
    setShelterLoading(true);
    setShelterError('');
    setRouteError('');
    setRouteData(null);
    setRouteMode('safe');
    setShelterIndex(0);

    try {
      const res = await recommendShelters(
        userLocation.lat,
        userLocation.lon,
        3,
        true,
        activeScenario.isSimulated ? activeScenario.rain7d : null,
        activeScenario.isSimulated ? activeScenario.rain15d : null,
        activeScenario.isSimulated ? activeScenario.rain30d : null,
        activeScenario.isSimulated
      );
      setShelterRecommendations(res);

      // Automatically show lower-risk route for top shelter if available
      const top = res.recommended_shelters?.[0];
      if (top) {
        try {
          const r = await calculateRoute(
            userLocation.lat,
            userLocation.lon,
            top.lat,
            top.lon,
            15.0,
            activeScenario.isSimulated ? activeScenario.rain7d : null,
            activeScenario.isSimulated ? activeScenario.rain15d : null,
            activeScenario.isSimulated ? activeScenario.rain30d : null,
            activeScenario.isSimulated
          );
          setRouteData(r);
          setRecenterCoords(null);
        } catch (routeErr) {
          setRouteData(null);
          setRouteError(
            routeErr?.message || 'No road route found to this shelter.'
          );
        }
      }
      setCitizenStep(3);
    } catch {
      setShelterError(
        'Could not load shelters. Try again.'
      );
    } finally {
      setShelterLoading(false);
    }
  };

  // Step 3: Show lower-risk or shortest route for chosen shelter
  const handleShowCitizenRoute = async (shelter, mode) => {
    if (!userLocation || !shelter) return;
    setRouteError('');

    // Fast low-bandwidth toggle when both paths are already loaded for this shelter
    const sameOrigin =
      routeData?.start &&
      Math.abs(routeData.start.lat - userLocation.lat) < 1e-5 &&
      Math.abs(routeData.start.lon - userLocation.lon) < 1e-5;
    const sameDest =
      routeData?.destination &&
      Math.abs(routeData.destination.lat - shelter.lat) < 1e-5 &&
      Math.abs(routeData.destination.lon - shelter.lon) < 1e-5;

    if (sameOrigin && sameDest && routeData?.routes?.safe && routeData?.routes?.shortest) {
      setRouteMode(mode);
      return;
    }

    setRoutingLoading(true);
    setRouteMode(mode);
    try {
      const res = await calculateRoute(
        userLocation.lat,
        userLocation.lon,
        shelter.lat,
        shelter.lon,
        15.0,
        activeScenario.isSimulated ? activeScenario.rain7d : null,
        activeScenario.isSimulated ? activeScenario.rain15d : null,
        activeScenario.isSimulated ? activeScenario.rain30d : null,
        activeScenario.isSimulated
      );
      setRouteData(res);
      setRecenterCoords(null);
    } catch (err) {
      setRouteData(null);
      setRouteError(
        err?.message || 'No road route found. Try the next shelter.'
      );
    } finally {
      setRoutingLoading(false);
    }
  };

  const handleNextShelter = () => {
    const list = (shelterRecommendations?.recommended_shelters || []).slice(0, 2);
    if (!list.length) return;
    const nextIdx = (shelterIndex + 1) % list.length;
    setShelterIndex(nextIdx);
    handleShowCitizenRoute(list[nextIdx], 'safe');
  };

  const handleStartOver = () => {
    setCitizenStep(1);
    setUserLocation(null);
    setUserAreaRisk(null);
    setShelterRecommendations(null);
    setRouteData(null);
    setLocationError('');
    setShelterError('');
    setRouteError('');
    setShelterIndex(0);
    setRouteMode('safe');
    setHighlightedLandmark(null);
  };

  // Authority: Safe Evacuation Route Calculation
  const handleCalculateRoute = useCallback(async (startLat, startLon, endLat, endLon, alpha = 15.0) => {
    setRoutingLoading(true);
    try {
      const res = await calculateRoute(startLat, startLon, endLat, endLon, alpha);
      setRouteData(res);
      setRecenterCoords([(startLat + endLat) / 2, (startLon + endLon) / 2]);
    } catch (err) {
      alert(err.message || 'Failed to calculate route');
    } finally {
      setRoutingLoading(false);
    }
  }, []);

  const handleMapSelectLocation = useCallback(
    (lat, lon) => handleSelectCitizenLocation(lat, lon, 'Selected point on map'),
    [handleSelectCitizenLocation]
  );

  const handleSetRouteEnd = useCallback(
    (lat, lon) => handleCalculateRoute(26.1812, 91.7510, lat, lon, 15.0),
    [handleCalculateRoute]
  );

  const selectedCitizenShelterId =
    (shelterRecommendations?.recommended_shelters || []).slice(0, 2)[shelterIndex]?.id ?? null;

  // Submit Citizen SOS
  const handleSubmitSOS = async (data) => {
    const res = await submitSOS(data);
    if (res?.reference_code) {
      setTrackedReferenceCode(res.reference_code);
      try {
        localStorage.setItem('jaldhrishti_last_sos_code', res.reference_code);
      } catch {
        // Ignore storage errors
      }
    }
    const updatedTriage = await fetchSOSTriage().catch(() => null);
    if (updatedTriage) {
      setTriageData(updatedTriage);
      setSosRequests(updatedTriage.queue || []);
    }
    setRecenterCoords([data.lat, data.lon]);
    return res;
  };

  const handleOpenSOSTracker = (code = '') => {
    const clean = (code || '').trim().toUpperCase();
    if (clean) {
      setTrackedReferenceCode(clean);
      try {
        localStorage.setItem('jaldhrishti_last_sos_code', clean);
      } catch {
        // Ignore storage errors
      }
    }
    setActiveTab('citizen');
    setIsSOSModalOpen(false);
    setIsTrackingSOS(true);
  };

  // Update SOS Demo Lifecycle (Authority) — persists first, refreshes from server, surfaces errors
  const handleUpdateSOSStatus = async (id, payload) => {
    const updatedReq = await updateSOSStatus(id, payload);
    const freshTriage = await fetchSOSTriage();
    if (freshTriage) {
      setTriageData(freshTriage);
      setSosRequests(freshTriage.queue || []);
    }
    return updatedReq;
  };

  // Refresh shelters and verification summary across both Citizen & Authority views
  const handleRefreshShelters = useCallback(async () => {
    const [sList, verSummary] = await Promise.all([
      fetchShelters('Kamrup Metropolitan').catch(() => null),
      fetchVerificationSummary('shelter', 'Kamrup Metropolitan').catch(() => null)
    ]);
    if (sList) setShelters(sList);
    if (verSummary) setVerificationSummary(verSummary);
  }, []);

  // Execute What-If Flood Simulation (Authority)
  const handleRunSimulation = async (rain7d, rain15d, rain30d, scenarioName) => {
    setSimulationLoading(true);
    try {
      const res = await runSimulation(rain7d, rain15d, rain30d, scenarioName);
      setSimulationResult(res);

      const updatedZones = await fetchZones('Kamrup Metropolitan', rain7d, rain15d, rain30d, true);
      setZonesGeoJSON(updatedZones);
      setMapCompareMode('after');

      setActiveScenario({
        name: scenarioName || 'Simulated rainfall scenario',
        description: `7d ${rain7d} mm · 15d ${rain15d} mm · 30d ${rain30d} mm`,
        isSimulated: true,
        rain7d,
        rain15d,
        rain30d
      });
    } catch (err) {
      alert(err.message || 'Simulation failed');
    } finally {
      setSimulationLoading(false);
    }
  };

  const handleResetScenario = async () => {
    setSimulationLoading(true);
    try {
      const defaultZones = await fetchZones('Kamrup Metropolitan');
      setZonesGeoJSON(defaultZones);
      setBaselineZonesGeoJSON(defaultZones);
      setSimulationResult(null);
      setMapCompareMode('after');
      setActiveScenario({
        name: 'Demo scenario: moderate rainfall (assumed)',
        description: '7d 65 mm · 15d 145 mm · 30d 280 mm',
        isSimulated: false,
        rain7d: 65,
        rain15d: 145,
        rain30d: 280
      });
    } catch {
      alert('Failed to reset scenario');
    } finally {
      setSimulationLoading(false);
    }
  };

  const [selectedSOSId, setSelectedSOSId] = useState(null);
  const [aiHighlights, setAiHighlights] = useState(null);
  const [highlightedLandmark, setHighlightedLandmark] = useState(null);

  const handleSelectSOS = (sosId) => {
    setSelectedSOSId(sosId);
    if (sosId) {
      const target = (triageData?.queue || sosRequests || []).find((s) => s.id === sosId);
      if (target) {
        setRecenterCoords([target.lat, target.lon, 15]);
      }
    }
  };

  const handlePanToLocation = (lat, lon, zoom = 15) => {
    setRecenterCoords([lat, lon, zoom]);
  };

  // Switch tabs and clear citizen state to fix route bleeding onto Authority view
  const handleSwitchTab = (tab) => {
    setActiveTab(tab);
    setSelectedSOSId(null);
    setAiHighlights(null);
    setHighlightedLandmark(null);
    if (tab === 'authority') {
      setUserLocation(null);
      setRouteData(null);
      setShelterRecommendations(null);
      setUserAreaRisk(null);
      setCitizenStep(1);
      setLocationError('');
      setShelterError('');
      setRouteError('');
    }
  };

  return (
    <div className="flex flex-col h-screen h-[100dvh] w-full max-w-full overflow-hidden font-sans bg-canvas text-ink">
      {/* Top Navbar */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={handleSwitchTab}
        onOpenSOSModal={() => setIsSOSModalOpen(true)}
        onOpenHowToUse={() => setIsWelcomeOpen(true)}
      />

      {/* Authority View Slim KPI Strip: Only Pending rescue emphasised */}
      {activeTab === 'authority' && (
        <div className="bg-surface border-b border-line px-2 sm:px-5 py-1.5 z-20 shrink-0 w-full max-w-full overflow-hidden">
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:flex sm:items-center sm:justify-between gap-1.5 sm:gap-4 w-full min-w-0">
            {/* Primary focal KPI */}
            <div className="flex items-center justify-between sm:justify-start gap-2 px-2 py-1 rounded-control bg-emergency-soft border border-emergency-border min-w-0">
              <span className="text-[11px] sm:text-xs font-semibold text-emergency-ink truncate">
                Pending rescue
              </span>
              <span className="text-base sm:text-lg font-bold text-[#B91C1C] tabular-nums leading-none shrink-0">
                {triageData?.summary?.pending_requests ?? 0}
              </span>
            </div>

            {/* Quiet secondary metrics */}
            <div className="flex items-center justify-between sm:justify-start gap-1.5 sm:gap-2 px-1.5 sm:px-0 py-1 min-w-0 sm:divide-x sm:divide-line">
              <span className="text-[11px] sm:text-xs text-ink-muted truncate">People at risk</span>
              <span className="text-xs sm:text-sm font-semibold text-ink tabular-nums sm:pl-2 shrink-0">
                {triageData?.summary?.total_people_at_risk ?? 0}
              </span>
            </div>

            <div className="flex items-center justify-between sm:justify-start gap-1.5 sm:gap-2 px-1.5 sm:px-0 py-1 min-w-0 sm:divide-x sm:divide-line">
              <span className="text-[11px] sm:text-xs text-ink-muted truncate">Medical alerts</span>
              <span className="text-xs sm:text-sm font-semibold text-[#92400E] tabular-nums sm:pl-2 shrink-0">
                {triageData?.summary?.medical_emergencies_pending ?? 0}
              </span>
            </div>

            <div className="flex items-center justify-between sm:justify-start gap-1.5 sm:gap-2 px-1.5 sm:px-0 py-1 min-w-0 sm:divide-x sm:divide-line">
              <span className="text-[11px] sm:text-xs text-ink-muted truncate">Teams ready (demo)</span>
              <span className="text-xs sm:text-sm font-semibold text-[#047857] tabular-nums sm:pl-2 shrink-0">
                {teams.filter((t) => t.status === 'Available').length}/{teams.length}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Main Workspace Layout */}
      <div className="flex flex-col-reverse sm:flex-row flex-1 min-h-0 w-full min-w-0 max-w-full relative overflow-hidden">
        {/* Left / Bottom Control Panel */}
        <div
          className={`w-full flex-1 min-h-0 min-w-0 max-w-full overflow-hidden ${
            activeTab === 'authority'
              ? 'sm:flex-none sm:w-[420px]'
              : 'sm:flex-none sm:w-[380px] rounded-t-2xl sm:rounded-none shadow-[0_-6px_20px_rgba(15,23,42,0.12)] sm:shadow-none border-t border-line sm:border-t-0'
          } sm:h-full shrink-0 z-20 bg-surface`}
        >
          {activeTab === 'citizen' ? (
            <CitizenPanel
              step={citizenStep}
              onSetStep={setCitizenStep}
              userLocation={userLocation}
              locationLoading={locationLoading}
              locationError={locationError}
              onUseCurrentLocation={handleUseCurrentLocation}
              onSelectPlace={handleSelectCitizenLocation}
              userAreaRisk={userAreaRisk}
              zonesGeoJSON={zonesGeoJSON}
              zonesSummary={zonesGeoJSON?.summary}
              shelters={shelters}
              verificationSummary={verificationSummary}
              onFindShelters={handleFindCitizenShelters}
              shelterRecommendations={shelterRecommendations}
              shelterIndex={shelterIndex}
              onNextShelter={handleNextShelter}
              shelterLoading={shelterLoading}
              shelterError={shelterError}
              routeData={routeData}
              routeMode={routeMode}
              routingLoading={routingLoading}
              routeError={routeError}
              onShowSafestRoute={(s) => handleShowCitizenRoute(s, 'safe')}
              onShowShortestRoute={(s) => handleShowCitizenRoute(s, 'shortest')}
              onOpenHowCalculated={() => setIsHowCalculatedOpen(true)}
              activeScenario={activeScenario}
              onStartOver={handleStartOver}
              isTrackingSOS={isTrackingSOS}
              trackedReferenceCode={trackedReferenceCode}
              onOpenTracker={() => setIsTrackingSOS(true)}
              onCloseTracker={() => setIsTrackingSOS(false)}
              highlightedLandmark={highlightedLandmark}
              onHighlightLandmark={setHighlightedLandmark}
            />
          ) : (
            <AuthorityPanel
              triageData={triageData}
              triageLoading={triageLoading}
              onUpdateSOSStatus={handleUpdateSOSStatus}
              zonesGeoJSON={zonesGeoJSON}
              shelters={shelters}
              onSheltersUpdated={handleRefreshShelters}
              teams={teams}
              presets={simulationPresets}
              onRunSimulation={handleRunSimulation}
              onResetScenario={handleResetScenario}
              activeScenario={activeScenario}
              simulationResult={simulationResult}
              simulationLoading={simulationLoading}
              onPanToLocation={handlePanToLocation}
              onHighlightFeatures={setAiHighlights}
              selectedSOSId={selectedSOSId}
              onSelectSOS={handleSelectSOS}
            />
          )}
        </div>

        {/* Right / Top Map Canvas */}
        <div className={`w-full shrink-0 sm:shrink ${activeTab === 'authority' ? 'h-[38%]' : 'h-[36%]'} sm:flex-1 sm:h-full min-w-0 min-h-0 relative isolate z-0 overflow-hidden`}>
          <MapViewer
            viewMode={activeTab}
            citizenStep={citizenStep}
            isSOSOpen={isSOSModalOpen}
            zonesGeoJSON={mapCompareMode === 'before' && baselineZonesGeoJSON ? baselineZonesGeoJSON : zonesGeoJSON}
            shelters={shelters}
            recommendedShelters={shelterRecommendations?.recommended_shelters}
            selectedShelterId={selectedCitizenShelterId}
            sosRequests={sosRequests}
            routeData={routeData}
            routeMode={routeMode}
            userLocation={userLocation}
            userAreaRisk={userAreaRisk}
            onMapSelectLocation={handleMapSelectLocation}
            onSelectPlace={handleSelectCitizenLocation}
            highlightedLandmark={highlightedLandmark}
            onHighlightLandmark={setHighlightedLandmark}
            onSelectZone={setSelectedZone}
            recenterCoords={recenterCoords}
            activeScenario={activeScenario}
            simulationResult={simulationResult}
            mapCompareMode={mapCompareMode}
            onSetMapCompareMode={setMapCompareMode}
            onResetScenario={handleResetScenario}
            selectedSOSId={selectedSOSId}
            onSelectSOS={handleSelectSOS}
            onSetRouteEnd={handleSetRouteEnd}
            aiHighlights={aiHighlights}
          />

          {/* Zone Inspector Modal: Authority Mode Only */}
          {activeTab === 'authority' && (
            <ZoneInspectorModal
              zone={selectedZone}
              onClose={() => setSelectedZone(null)}
              onEvacuateFromZone={() => {}}
            />
          )}
        </div>
      </div>

      {/* Emergency SOS Modal */}
      <SOSModal
        isOpen={isSOSModalOpen}
        onClose={() => setIsSOSModalOpen(false)}
        onSubmitSOS={handleSubmitSOS}
        onTrackRequest={handleOpenSOSTracker}
      />

      {/* First-Visit 3-Screen Welcome Guide */}
      <WelcomeModal isOpen={isWelcomeOpen} onClose={handleCloseWelcome} />

      {/* How is this calculated? Modal */}
      <HowCalculatedModal
        isOpen={isHowCalculatedOpen}
        onClose={() => setIsHowCalculatedOpen(false)}
        activeScenario={activeScenario}
      />
    </div>
  );
}
