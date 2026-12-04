import React, { useEffect, useRef, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Pane, GeoJSON, Polyline, Marker, Popup, Circle, Tooltip, ZoomControl, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { Home, LifeBuoy, Layers, ChevronUp, ChevronDown } from 'lucide-react';
import { PROVENANCE_BADGE, CITIZEN_LANDMARKS, CITIZEN_RISK_RAMP, findNearestZoneProps, getCitizenRampToken, getRiskToken, getVerificationToken, getSosDisplayLabel, getSosStageToken, formatReliabilityBasis, formatPercentileSummary } from '../tokens/statusTokens';

// Fix Leaflet's default icon missing in React bundlers
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

// Unified geometric SVG marker helpers (distinct shapes: shelter pentagon, user pin, SOS triangle-shield)
const buildShelterSvg = (fillHex, isUnverified = false) => `
  <div style="width: 36px; height: 36px; display: flex; align-items: center; justify-content: center;">
    <svg width="34" height="34" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 2px 4px rgba(15,23,42,0.28));">
      ${
        isUnverified
          ? '<path d="M18 2L32 13.5V29C32 31.2 30.2 33 28 33H8C5.8 33 4 31.2 4 29V13.5L18 2Z" fill="none" stroke="#334155" stroke-width="1.8" stroke-dasharray="3.2 2.2" stroke-linejoin="round"/>'
          : ''
      }
      <path d="M18 5L30 15V28C30 29.6569 28.6569 31 27 31H9C7.34315 31 6 29.6569 6 28V15L18 5Z" fill="${fillHex}" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>
      <path d="M18 14V24M13 19H23" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round"/>
    </svg>
  </div>
`;

const SHELTER_ICON_NEAREST = L.divIcon({
  className: 'custom-shelter-marker',
  html: buildShelterSvg('#15803D', false),
  iconSize: [36, 36],
  iconAnchor: [18, 30],
  popupAnchor: [0, -28]
});

const SHELTER_ICON_NEAREST_UNVERIFIED = L.divIcon({
  className: 'custom-shelter-marker shelter-unverified',
  html: buildShelterSvg('#15803D', true),
  iconSize: [36, 36],
  iconAnchor: [18, 30],
  popupAnchor: [0, -28]
});

const SHELTER_ICON_DEFAULT = L.divIcon({
  className: 'custom-shelter-marker',
  html: buildShelterSvg('#1D4ED8', false),
  iconSize: [36, 36],
  iconAnchor: [18, 30],
  popupAnchor: [0, -28]
});

const SHELTER_ICON_DEFAULT_UNVERIFIED = L.divIcon({
  className: 'custom-shelter-marker shelter-unverified',
  html: buildShelterSvg('#1D4ED8', true),
  iconSize: [36, 36],
  iconAnchor: [18, 30],
  popupAnchor: [0, -28]
});

const createShelterIcon = (isNearest = false, isUnverified = false) => {
  if (isNearest) {
    return isUnverified ? SHELTER_ICON_NEAREST_UNVERIFIED : SHELTER_ICON_NEAREST;
  }
  return isUnverified ? SHELTER_ICON_DEFAULT_UNVERIFIED : SHELTER_ICON_DEFAULT;
};

const USER_LOCATION_ICON = L.divIcon({
  className: 'custom-user-marker',
  html: `
    <div style="position: relative; display: flex; flex-direction: column; align-items: center;">
      <div style="background-color: #0F766E; color: #FFFFFF; padding: 3px 8px; border-radius: 8px; font-weight: 600; font-size: 12px; white-space: nowrap; box-shadow: 0 2px 6px rgba(15,23,42,0.2); border: 1.5px solid #FFFFFF; margin-bottom: 3px;">
        You are here
      </div>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="12" cy="12" r="10" fill="#0F766E" fill-opacity="0.2"/>
        <circle cx="12" cy="12" r="6" fill="#0F766E" stroke="#FFFFFF" stroke-width="2.5"/>
      </svg>
    </div>
  `,
  iconSize: [100, 48],
  iconAnchor: [50, 38],
  popupAnchor: [0, -38]
});

const createUserIcon = () => USER_LOCATION_ICON;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

const LANDMARK_ICON_CACHE = new Map();
const createLandmarkPinIcon = (name, score, isHighlighted = false) => {
  const key = `${name}-${score ?? 'na'}-${isHighlighted ? 'hi' : 'idle'}`;
  if (LANDMARK_ICON_CACHE.has(key)) return LANDMARK_ICON_CACHE.get(key);

  const borderColor = isHighlighted ? '#0F766E' : '#0B2545';
  const bg = isHighlighted ? '#F0FDFA' : '#FFFFFF';
  const shadow = isHighlighted
    ? '0 0 0 4px rgba(15, 118, 110, 0.25), 0 4px 10px rgba(15, 23, 42, 0.22)'
    : '0 2px 5px rgba(15, 23, 42, 0.18)';
  const scoreBadge =
    score != null
      ? `<span style="background:#E2E8F0; color:#0B2545; font-weight:700; font-size:10px; padding:0 4px; border-radius:999px; font-variant-numeric:tabular-nums;">${score}</span>`
      : '';

  const icon = L.divIcon({
    className: 'custom-landmark-pin',
    html: `
      <div style="display:inline-flex; align-items:center; gap:4px; background:${bg}; border:${isHighlighted ? '2px' : '1.5px'} solid ${borderColor}; border-radius:999px; padding:2px 6px; box-shadow:${shadow}; white-space:nowrap; font-family:'Noto Sans',system-ui,sans-serif; cursor:pointer; transform:translate(-50%, -100%);">
        <span style="font-size:10px; font-weight:700; color:#0F172A;">${name}</span>
        ${scoreBadge}
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, -4]
  });
  LANDMARK_ICON_CACHE.set(key, icon);
  return icon;
};

// Mask phone numbers in UI (never show clickable tel: links for SOS placeholders)
function maskPhone(phone) {
  if (!phone) return '+91-98xxx-xxx00';
  if (phone.includes('xxx')) return phone;
  const digits = phone.replace(/\D/g, '');
  const last2 = digits.slice(-2) || '00';
  const prefix2 = digits.length >= 10 ? digits.slice(-10, -8) : '98';
  return `+91-${prefix2}xxx-xxx${last2}`;
}

const KAMRUP_CORE_BOUNDS = [
  [26.115, 91.66],
  [26.198, 91.83]
];

function extendBoundsFromCoords(bounds, coords) {
  if (!Array.isArray(coords) || coords.length === 0) return;
  if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
    bounds.extend([coords[1], coords[0]]);
    return;
  }
  for (const child of coords) {
    extendBoundsFromCoords(bounds, child);
  }
}

function computeZonesAndSheltersBounds(zonesGeoJSON, shelters = []) {
  const bounds = L.latLngBounds([]);
  const features = zonesGeoJSON?.features || [];
  for (const feat of features) {
    const coords = feat?.geometry?.coordinates;
    if (coords) {
      extendBoundsFromCoords(bounds, coords);
    } else {
      const p = feat?.properties;
      if (p?.centroid_lat != null && p?.centroid_lon != null) {
        bounds.extend([p.centroid_lat, p.centroid_lon]);
      }
    }
  }
  for (const s of shelters || []) {
    if (isValidKamrupCoord(s?.lat, s?.lon)) {
      bounds.extend([s.lat, s.lon]);
    }
  }
  return bounds.isValid() ? bounds : L.latLngBounds(KAMRUP_CORE_BOUNDS);
}

// Bounds covering Kamrup Metropolitan + immediate river buffer for marker coordinate sanity check
function isValidKamrupCoord(lat, lon) {
  if (typeof lat !== 'number' || typeof lon !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (lat === 0 && lon === 0) return false;
  return lat >= 25.95 && lat <= 26.35 && lon >= 91.55 && lon <= 92.25;
}

const buildSOSShapeSvg = (status, fillHex, size, isSelected) => {
  const stage = getSosStageToken(status).category;
  const ring = isSelected
    ? `<circle cx="20" cy="20" r="19" fill="none" stroke="#1D4ED8" stroke-width="2.5"/>`
    : '';

  if (stage === 'active_team') {
    // Amber octagon/circle with dashed inner ring for assigned / en-route demo unit
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 2px 4px rgba(15,23,42,0.28));">
        ${ring}
        <circle cx="20" cy="20" r="15" fill="${fillHex}" stroke="#FFFFFF" stroke-width="2.2"/>
        <circle cx="20" cy="20" r="11.5" fill="none" stroke="#FFFFFF" stroke-width="1" stroke-dasharray="3 2" opacity="0.85"/>
      </svg>
    `;
  }

  if (stage === 'resolved') {
    // Muted green circle with solid ring for resolved calls
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 1px 3px rgba(15,23,42,0.2));">
        ${ring}
        <circle cx="20" cy="20" r="13.5" fill="#ECFDF5" stroke="#15803D" stroke-width="2.2"/>
      </svg>
    `;
  }

  // Open (Received / Acknowledged): solid urgent diamond
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 2px 5px rgba(15,23,42,0.32));">
      ${ring}
      <path d="M20 3L36 20L20 37L4 20L20 3Z" fill="${fillHex}" stroke="#FFFFFF" stroke-width="2.2" stroke-linejoin="round"/>
    </svg>
  `;
};

const SOS_ICON_CACHE = new Map();
const createSOSIcon = (urgency, status = 'Received', isSelected = false) => {
  const rounded = Math.round(urgency || 0);
  const stage = getSosStageToken(status).category;
  const key = `${rounded}-${stage}-${isSelected}`;
  if (SOS_ICON_CACHE.has(key)) return SOS_ICON_CACHE.get(key);

  const fillHex =
    stage === 'active_team'
      ? '#B45309'
      : stage === 'resolved'
      ? '#15803D'
      : '#DC2626';
  const size = isSelected ? 40 : stage === 'resolved' ? 28 : 34;
  const labelText = stage === 'resolved' ? '✓' : String(rounded);
  const textColor = stage === 'resolved' ? '#047857' : '#FFFFFF';
  const fontSize = isSelected ? 12 : stage === 'resolved' ? 12 : 11;

  const icon = L.divIcon({
    className: `custom-sos-marker status-${stage} ${isSelected ? 'sos-selected' : ''}`,
    html: `
      <div style="width: ${size}px; height: ${size}px; display: flex; align-items: center; justify-content: center; position: relative;">
        ${buildSOSShapeSvg(status, fillHex, size, isSelected)}
        <span style="position: absolute; color: ${textColor}; font-size: ${fontSize}px; font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1;">${labelText}</span>
      </div>
    `,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2 + 4)]
  });
  SOS_ICON_CACHE.set(key, icon);
  return icon;
};

const SOS_CLUSTER_CACHE = new Map();
const createSOSClusterIcon = (count, dominantStatus = 'Received', hasSelected = false) => {
  const stage = getSosStageToken(dominantStatus).category;
  const key = `${count}-${stage}-${hasSelected}`;
  if (SOS_CLUSTER_CACHE.has(key)) return SOS_CLUSTER_CACHE.get(key);

  const fillHex =
    stage === 'open'
      ? '#B91C1C'
      : stage === 'active_team'
      ? '#B45309'
      : '#15803D';
  const size = 40;
  const ring = hasSelected
    ? `<circle cx="20" cy="20" r="19" fill="none" stroke="#1D4ED8" stroke-width="2.5"/>`
    : '';

  const icon = L.divIcon({
    className: `custom-sos-cluster ${hasSelected ? 'cluster-selected' : ''}`,
    html: `
      <div style="width: ${size}px; height: ${size}px; display: flex; align-items: center; justify-content: center; position: relative;">
        <svg width="${size}" height="${size}" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 2px 5px rgba(15,23,42,0.32));">
          ${ring}
          <path d="M20 3L37 20L20 37L3 20L20 3Z" fill="${fillHex}" stroke="#FFFFFF" stroke-width="2.2" stroke-linejoin="round"/>
        </svg>
        <div style="position: absolute; color: #FFFFFF; display: flex; flex-direction: column; align-items: center; line-height: 1; font-variant-numeric: tabular-nums;">
          <span style="font-size: 11px; font-weight: 700;">${count}</span>
          <span style="font-size: 8px; font-weight: 600;">SOS</span>
        </div>
      </div>
    `,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2 + 2)]
  });
  SOS_CLUSTER_CACHE.set(key, icon);
  return icon;
};

const ARROW_ICON_CACHE = new Map();
// Direction arrow icon along active route polyline (rotationDeg: 0=North, 90=East)
const createDirectionArrowIcon = (rotationDeg, color = '#059669') => {
  const qDeg = ((Math.round(rotationDeg / 5) * 5) % 360 + 360) % 360;
  const key = `${qDeg}-${color}`;
  if (ARROW_ICON_CACHE.has(key)) return ARROW_ICON_CACHE.get(key);

  const icon = L.divIcon({
    className: 'custom-route-arrow',
    html: `
      <div style="width: 18px; height: 18px; display: flex; align-items: center; justify-content: center; transform: rotate(${qDeg}deg); pointer-events: none;">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M8 2L13.5 13L8 10.2L2.5 13L8 2Z" fill="${color}" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/>
        </svg>
      </div>
    `,
    iconSize: [18, 18],
    iconAnchor: [9, 9]
  });
  ARROW_ICON_CACHE.set(key, icon);
  return icon;
};

function toLatLngs(coords) {
  if (!Array.isArray(coords)) return [];
  return coords.map((pt) => [pt[1], pt[0]]);
}

function computeRouteArrows(latLngs, targetCount = 7) {
  if (!Array.isArray(latLngs) || latLngs.length < 2) return [];

  // Calculate cumulative segment lengths in approximate meters
  const segs = [];
  let totalDist = 0;
  for (let i = 0; i < latLngs.length - 1; i++) {
    const [lat1, lon1] = latLngs[i];
    const [lat2, lon2] = latLngs[i + 1];
    const dLat = (lat2 - lat1) * 111320;
    const dLon = (lon2 - lon1) * 111320 * Math.cos((lat1 * Math.PI) / 180);
    const len = Math.hypot(dLat, dLon);
    if (len > 2) {
      // Bearing in degrees: 0=North, 90=East
      const bearing = (Math.atan2(dLon, dLat) * 180) / Math.PI;
      segs.push({ lat1, lon1, lat2, lon2, len, startDist: totalDist, endDist: totalDist + len, bearing });
      totalDist += len;
    }
  }
  if (totalDist < 120 || segs.length === 0) return [];

  const count = Math.min(targetCount, Math.max(2, Math.floor(totalDist / 650)));
  const arrows = [];
  for (let k = 1; k <= count; k++) {
    const target = totalDist * (0.12 + (0.76 * (k - 0.5)) / count);
    const seg = segs.find((s) => target >= s.startDist && target <= s.endDist) || segs[segs.length - 1];
    const frac = Math.min(1, Math.max(0, (target - seg.startDist) / Math.max(seg.len, 1)));
    const lat = seg.lat1 + (seg.lat2 - seg.lat1) * frac;
    const lon = seg.lon1 + (seg.lon2 - seg.lon1) * frac;
    arrows.push({ lat, lon, bearing: seg.bearing });
  }
  return arrows;
}

function MapRecenter({ center }) {
  const map = useMap();
  const lastKeyRef = useRef('');
  useEffect(() => {
    if (center && center.length >= 2) {
      if (!isValidKamrupCoord(center[0], center[1])) {
        console.warn('[Jaldhrishti Map] Skipped recenter to out-of-Kamrup coordinate:', center);
        return;
      }
      const targetZoom = center[2] || Math.max(map.getZoom(), 14);
      const key = `${center[0].toFixed(5)},${center[1].toFixed(5)},${targetZoom}`;
      if (key !== lastKeyRef.current) {
        lastKeyRef.current = key;
        const reduceMotion =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        map.setView([center[0], center[1]], targetZoom, {
          animate: !reduceMotion,
          duration: reduceMotion ? 0 : 0.35
        });
      }
    }
  }, [center, map]);
  return null;
}

// Keep Leaflet tile grid sized properly when container resizes
function MapResizeHandler() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      map.invalidateSize({ pan: false });
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [map]);
  return null;
}

// Auto-fit map bounds ONLY when a new route destination/origin loads (not on Safe/Shortest toggle)
function RouteFitBounds({ enabled, routeData }) {
  const map = useMap();
  const lastRouteKeyRef = useRef('');

  useEffect(() => {
    if (!enabled || !routeData?.routes) {
      lastRouteKeyRef.current = '';
      return;
    }

    const routeKey = `${routeData.start?.lat},${routeData.start?.lon}->${routeData.destination?.lat},${routeData.destination?.lon}`;
    if (routeKey === lastRouteKeyRef.current) return;
    lastRouteKeyRef.current = routeKey;

    const active = routeData.routes.safe || routeData.routes.shortest;
    const rawCoords = active?.coordinates || active?.geojson?.geometry?.coordinates || [];
    const points = toLatLngs(rawCoords);

    if (routeData.start?.lat && routeData.start?.lon) {
      points.push([routeData.start.lat, routeData.start.lon]);
    }
    if (routeData.destination?.lat && routeData.destination?.lon) {
      points.push([routeData.destination.lat, routeData.destination.lon]);
    }

    if (points.length >= 2) {
      const bounds = L.latLngBounds(points);
      if (bounds.isValid()) {
        map.fitBounds(bounds, {
          paddingTopLeft: [40, 56],
          paddingBottomRight: [40, 72],
          maxZoom: 16,
          animate: true,
          duration: 0.35
        });
      }
    }
  }, [enabled, routeData, map]);

  return null;
}

// Auto-fit map bounds to Kamrup zones, shelters, and valid SOS markers on Authority view load & resize
function AuthorityFitBounds({ sosMarkers, shelterMarkers, zonesGeoJSON, enabled }) {
  const map = useMap();
  const fittedWithDataRef = useRef(false);
  const fittedEmptyRef = useRef(false);

  useEffect(() => {
    if (!enabled) {
      fittedWithDataRef.current = false;
      fittedEmptyRef.current = false;
      return;
    }

    const fitAuthority = (animate = false) => {
      const bounds = computeZonesAndSheltersBounds(zonesGeoJSON, shelterMarkers);
      (sosMarkers || []).forEach((m) => {
        if (isValidKamrupCoord(m?.lat, m?.lon)) bounds.extend([m.lat, m.lon]);
      });
      map.invalidateSize({ pan: false });
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 13, animate });
    };

    const hasData = (sosMarkers || []).length > 0 || (shelterMarkers || []).length > 0 || (zonesGeoJSON?.features || []).length > 0;
    if (hasData && !fittedWithDataRef.current) {
      requestAnimationFrame(() => fitAuthority(false));
      fittedWithDataRef.current = true;
      fittedEmptyRef.current = true;
    } else if (!hasData && !fittedEmptyRef.current) {
      requestAnimationFrame(() => fitAuthority(false));
      fittedEmptyRef.current = true;
    }
  }, [enabled, sosMarkers, shelterMarkers, zonesGeoJSON, map]);

  return null;
}

function AIHighlightFitBounds({ enabled, aiHighlights, zonesGeoJSON, shelters }) {
  const map = useMap();
  const lastKeyRef = useRef('');

  useEffect(() => {
    if (!enabled || !aiHighlights) {
      lastKeyRef.current = '';
      return;
    }
    const zoneIds = aiHighlights.zoneIds || [];
    const shelterNames = (aiHighlights.shelterNames || []).map((n) => n.toLowerCase());
    if (zoneIds.length === 0 && shelterNames.length === 0) return;

    const key = `${zoneIds.join(',')}|${shelterNames.join(',')}`;
    if (key === lastKeyRef.current) return;
    lastKeyRef.current = key;

    const pts = [];
    const zoneSet = new Set(zoneIds);
    (zonesGeoJSON?.features || []).forEach((f) => {
      const p = f.properties;
      if (p && zoneSet.has(p.zone_id) && isValidKamrupCoord(p.centroid_lat, p.centroid_lon)) {
        pts.push([p.centroid_lat, p.centroid_lon]);
      }
    });
    const shelterSet = new Set(shelterNames);
    (shelters || []).forEach((s) => {
      if (s?.name && shelterSet.has(s.name.toLowerCase()) && isValidKamrupCoord(s.lat, s.lon)) {
        pts.push([s.lat, s.lon]);
      }
    });

    if (pts.length > 0) {
      const bounds = L.latLngBounds(pts);
      if (bounds.isValid()) {
        const reduceMotion =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        map.fitBounds(bounds, {
          padding: [48, 48],
          maxZoom: 14,
          animate: !reduceMotion,
          duration: reduceMotion ? 0 : 0.35
        });
      }
    }
  }, [enabled, aiHighlights, zonesGeoJSON, shelters, map]);

  return null;
}

function CitizenMapClickHandler({ enabled, onMapClick }) {
  useMapEvents({
    click(e) {
      if (enabled && onMapClick) {
        onMapClick(e.latlng.lat, e.latlng.lng);
      }
    }
  });
  return null;
}

// Fit map to combined scored zones + shelters on initial Citizen load and re-fit on window resize
function CitizenInitialAndResizeFitBounds({
  enabled,
  citizenStep,
  hasUserLocation,
  hasRoute,
  zonesGeoJSON,
  shelters
}) {
  const map = useMap();
  const didFlyRef = useRef(false);
  const hasZones = Boolean(zonesGeoJSON?.features?.length);

  useEffect(() => {
    if (!enabled || !hasZones || didFlyRef.current) return;
    didFlyRef.current = true;
    const bounds = computeZonesAndSheltersBounds(zonesGeoJSON, shelters);
    const reduce = prefersReducedMotion();
    requestAnimationFrame(() => {
      map.invalidateSize({ pan: false });
      const opts = { paddingTopLeft: [24, 36], paddingBottomRight: [24, 24], maxZoom: 13 };
      if (reduce) {
        map.fitBounds(bounds, { ...opts, animate: false });
      } else {
        map.flyToBounds(bounds, { ...opts, duration: 0.7 });
      }
    });
  }, [enabled, hasZones, zonesGeoJSON, shelters, map]);

  useEffect(() => {
    if (!enabled || !hasZones || citizenStep !== 1 || hasUserLocation || hasRoute) return undefined;
    const container = map.getContainer();
    let lastW = container?.clientWidth || 0;
    let lastH = container?.clientHeight || 0;
    let rafId = null;

    const refit = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        const bounds = computeZonesAndSheltersBounds(zonesGeoJSON, shelters);
        map.invalidateSize({ pan: false });
        map.fitBounds(bounds, {
          paddingTopLeft: [24, 36],
          paddingBottomRight: [24, 24],
          maxZoom: 13,
          animate: false
        });
      });
    };

    const handleWindowResize = () => refit();
    window.addEventListener('resize', handleWindowResize);

    let ro = null;
    if (container && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver((entries) => {
        const rect = entries[0]?.contentRect;
        if (!rect) return;
        if (Math.abs(rect.width - lastW) > 4 || Math.abs(rect.height - lastH) > 4) {
          lastW = rect.width;
          lastH = rect.height;
          refit();
        }
      });
      ro.observe(container);
    }

    return () => {
      window.removeEventListener('resize', handleWindowResize);
      if (ro) ro.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [enabled, hasZones, citizenStep, hasUserLocation, hasRoute, zonesGeoJSON, shelters, map]);

  return null;
}

// Gentle pan when user hovers or keyboard-focuses a landmark card or top-3 zone
function CitizenHighlightPan({ enabled, highlightedLandmark }) {
  const map = useMap();
  const lastKeyRef = useRef('');

  useEffect(() => {
    if (!enabled || !highlightedLandmark || highlightedLandmark.lat == null || highlightedLandmark.lon == null) {
      return;
    }
    const key = `${highlightedLandmark.name || highlightedLandmark.zone_id}-${highlightedLandmark.lat}-${highlightedLandmark.lon}`;
    if (key === lastKeyRef.current) return;
    lastKeyRef.current = key;
    const reduce = prefersReducedMotion();
    map.panTo([highlightedLandmark.lat, highlightedLandmark.lon], {
      animate: !reduce,
      duration: reduce ? 0 : 0.35
    });
  }, [enabled, highlightedLandmark, map]);

  return null;
}

function getSoftAreaColor(riskScore) {
  return getRiskToken(riskScore).hex;
}

export default React.memo(function MapViewer({
  viewMode = 'citizen',
  citizenStep = 1,
  isSOSOpen = false,
  zonesGeoJSON,
  shelters,
  recommendedShelters,
  selectedShelterId = null,
  sosRequests,
  routeData,
  routeMode = 'safe',
  userLocation,
  userAreaRisk,
  onMapSelectLocation,
  onSelectPlace,
  highlightedLandmark = null,
  onHighlightLandmark = null,
  onSelectZone,
  recenterCoords,
  onSetRouteEnd,
  activeScenario,
  simulationResult,
  mapCompareMode = 'after',
  onSetMapCompareMode,
  onResetScenario,
  selectedSOSId,
  onSelectSOS,
  aiHighlights = null
}) {
  const defaultCenter = [26.13, 91.89];
  const geoJsonRef = useRef(null);
  const citizenGeoJsonRef = useRef(null);
  const isCitizen = viewMode === 'citizen';
  const [isLegendExpanded, setIsLegendExpanded] = useState(false);
  const [showCitizenRiskLayer, setShowCitizenRiskLayer] = useState(true);
  const citizenLayerStartRef = useRef(null);

  const highlightedZoneSet = useMemo(
    () => new Set(aiHighlights?.zoneIds || []),
    [aiHighlights]
  );
  const highlightedShelterSet = useMemo(
    () => new Set((aiHighlights?.shelterNames || []).map((n) => n.toLowerCase())),
    [aiHighlights]
  );

  const zonesKey = useMemo(
    () => JSON.stringify(zonesGeoJSON?.summary || {}) + '|' + (aiHighlights?.zoneIds || []).join(','),
    [zonesGeoJSON?.summary, aiHighlights]
  );

  // Record render start right before Citizen GeoJSON commits and measure after browser paint frame
  useMemo(() => {
    if (isCitizen && showCitizenRiskLayer && zonesGeoJSON?.features?.length) {
      citizenLayerStartRef.current = performance.now();
    }
  }, [isCitizen, showCitizenRiskLayer, zonesGeoJSON, zonesKey]);

  useEffect(() => {
    if (!isCitizen || !showCitizenRiskLayer || !zonesGeoJSON?.features?.length) return;
    const t0 = citizenLayerStartRef.current;
    if (t0 == null) return;
    const rafId = window.requestAnimationFrame(() => {
      const elapsedMs = performance.now() - t0;
      console.info(
        `[Jaldhrishti Map] Citizen susceptibility layer rendered in ${elapsedMs.toFixed(1)} ms (${zonesGeoJSON.features.length} zones)`
      );
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [isCitizen, showCitizenRiskLayer, zonesGeoJSON, zonesKey]);

  // Filter invalid/out-of-region coordinates for Authority & Citizen markers cleanly
  const { validShelters, invalidShelters } = useMemo(() => {
    const valid = [];
    const invalid = [];
    (shelters || []).forEach((s) => {
      if (isValidKamrupCoord(s?.lat, s?.lon)) {
        valid.push(s);
      } else {
        invalid.push(s);
      }
    });
    return { validShelters: valid, invalidShelters: invalid };
  }, [shelters]);

  const { validSOSRequests, invalidSOSRequests } = useMemo(() => {
    const valid = [];
    const invalid = [];
    (sosRequests || []).forEach((s) => {
      if (isValidKamrupCoord(s?.lat, s?.lon)) {
        valid.push(s);
      } else {
        invalid.push(s);
      }
    });
    return { validSOSRequests: valid, invalidSOSRequests: invalid };
  }, [sosRequests]);

  useEffect(() => {
    if (invalidShelters.length > 0) {
      invalidShelters.forEach((s) => {
        console.warn('[Jaldhrishti Map] Skipped shelter with invalid/out-of-Kamrup coordinates:', {
          id: s?.id,
          name: s?.name,
          lat: s?.lat,
          lon: s?.lon
        });
      });
    }
    if (invalidSOSRequests.length > 0) {
      invalidSOSRequests.forEach((s) => {
        console.warn('[Jaldhrishti Map] Skipped SOS marker with invalid/out-of-Kamrup coordinates:', {
          id: s?.id,
          citizen_name: s?.citizen_name,
          lat: s?.lat,
          lon: s?.lon
        });
      });
    }
  }, [invalidShelters, invalidSOSRequests]);

  // In Citizen view, show only the 2 nearest active shelters with available capacity
  const visibleShelters = useMemo(() => {
    if (!isCitizen) return validShelters;
    if (recommendedShelters && recommendedShelters.length > 0) {
      return recommendedShelters
        .filter((s) => isValidKamrupCoord(s?.lat, s?.lon))
        .slice(0, 2);
    }
    if (validShelters.length === 0) return [];
    const activeWithSpace = validShelters.filter((s) => {
      const avail = s.available_capacity ?? ((s.capacity || 0) - (s.current_occupancy || 0));
      return (s.status || '').toLowerCase() === 'active' && avail > 0;
    });
    const candidates = activeWithSpace.length > 0 ? activeWithSpace : validShelters;
    const refLat = userLocation?.lat ?? defaultCenter[0];
    const refLon = userLocation?.lon ?? defaultCenter[1];
    return [...candidates]
      .sort((a, b) => {
        const da = (a.lat - refLat) ** 2 + (a.lon - refLon) ** 2;
        const db = (b.lat - refLat) ** 2 + (b.lon - refLon) ** 2;
        return da - db;
      })
      .slice(0, 2);
  }, [isCitizen, validShelters, recommendedShelters, userLocation]);

  const nearestShelterId = useMemo(() => {
    if (!isCitizen || !userLocation || visibleShelters.length === 0) return null;
    let bestId = null;
    let bestDist = Infinity;
    for (const s of visibleShelters) {
      const dist =
        s.distance_km != null
          ? Number(s.distance_km)
          : Math.hypot((s.lat - userLocation.lat) * 111.0, (s.lon - userLocation.lon) * 99.6);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = s.id;
      }
    }
    return bestId;
  }, [isCitizen, userLocation, visibleShelters]);

  const activeCitizenShelterId = isCitizen
    ? (selectedShelterId ?? visibleShelters[0]?.id ?? null)
    : null;

  // Prepare Citizen route polylines, snap connectors, and direction arrows
  const citizenRouteDisplay = useMemo(() => {
    if (!isCitizen || !routeData?.routes) return null;
    const safeCoords = toLatLngs(
      routeData.routes.safe?.coordinates || routeData.routes.safe?.geojson?.geometry?.coordinates
    );
    const shortestCoords = toLatLngs(
      routeData.routes.shortest?.coordinates || routeData.routes.shortest?.geojson?.geometry?.coordinates
    );
    const activeCoords = routeMode === 'shortest' ? shortestCoords : safeCoords;
    const altCoords = routeMode === 'shortest' ? safeCoords : shortestCoords;

    if (activeCoords.length < 2) return null;

    const pathsDiffer =
      safeCoords.length !== shortestCoords.length ||
      safeCoords.some((pt, i) => Math.abs(pt[0] - (shortestCoords[i]?.[0] ?? 0)) > 1e-4);

    const startConn = toLatLngs(routeData.start?.connector_coordinates);
    const destConn = toLatLngs(routeData.destination?.connector_coordinates);
    const arrowColor = routeMode === 'shortest' ? '#2563eb' : '#059669';
    const arrows = computeRouteArrows(activeCoords, 7);

    return {
      activeCoords,
      altCoords: pathsDiffer ? altCoords : [],
      startConn,
      destConn,
      arrows,
      arrowColor
    };
  }, [isCitizen, routeData, routeMode]);

  // Cluster only closely co-located SOS markers (< ~300 m) in Authority view; always render selected SOS standalone on top
  const { selectedSOSMarker, sosClusters } = useMemo(() => {
    if (isCitizen || validSOSRequests.length === 0) {
      return { selectedSOSMarker: null, sosClusters: [] };
    }
    const selectedItem = selectedSOSId
      ? validSOSRequests.find((s) => s.id === selectedSOSId) || null
      : null;
    const remaining = selectedItem
      ? validSOSRequests.filter((s) => s.id !== selectedItem.id)
      : validSOSRequests;

    const thresholdDeg = 0.0025; // ~280 m clustering for co-located markers
    const clusters = [];
    const visited = new Set();

    for (let i = 0; i < remaining.length; i++) {
      if (visited.has(i)) continue;
      const seed = remaining[i];
      const group = [seed];
      visited.add(i);

      for (let j = i + 1; j < remaining.length; j++) {
        if (visited.has(j)) continue;
        const other = remaining[j];
        const dist = Math.hypot(seed.lat - other.lat, seed.lon - other.lon);
        if (dist <= thresholdDeg) {
          group.push(other);
          visited.add(j);
        }
      }

      const avgLat = group.reduce((s, x) => s + x.lat, 0) / group.length;
      const avgLon = group.reduce((s, x) => s + x.lon, 0) / group.length;
      clusters.push({
        id: group.map((g) => g.id).join('-'),
        lat: avgLat,
        lon: avgLon,
        items: group
      });
    }
    return { selectedSOSMarker: selectedItem, sosClusters: clusters };
  }, [isCitizen, validSOSRequests, selectedSOSId]);

  // Style function for 1 km grid zones (Authority view only): NO grid lines (outline on hover or AI highlight)
  const styleZone = (feature) => {
    const risk = feature.properties.risk_score || 0;
    const isAiHighlighted = highlightedZoneSet.has(feature.properties.zone_id);
    let fillColor = '#10b981';
    let fillOpacity = 0.22;

    if (risk >= 75) {
      fillColor = '#ef4444';
      fillOpacity = 0.55;
    } else if (risk >= 50) {
      fillColor = '#f97316';
      fillOpacity = 0.40;
    } else if (risk >= 25) {
      fillColor = '#f59e0b';
      fillOpacity = 0.28;
    }

    if (isAiHighlighted) {
      return {
        fillColor,
        stroke: true,
        color: '#1D4ED8',
        weight: 3,
        opacity: 1,
        fillOpacity: Math.max(fillOpacity, 0.55)
      };
    }

    return {
      fillColor,
      stroke: false,
      weight: 0,
      fillOpacity
    };
  };

  // Citizen View: low-opacity colour-blind-safe 4-step susceptibility layer underneath markers
  const styleCitizenZone = (feature) => {
    const score = Number(feature?.properties?.risk_score ?? 0);
    const tok = getCitizenRampToken(score);
    return {
      stroke: false,
      fill: true,
      fillColor: tok.fillHex,
      fillOpacity: tok.fillOpacity
    };
  };

  const onEachCitizenZone = (feature, layer) => {
    const props = feature?.properties;
    if (!props) return;
    const tok = getCitizenRampToken(props.risk_score ?? 0);

    layer.on({
      mouseover: (e) => {
        e.target.setStyle({
          stroke: true,
          weight: 1.5,
          color: '#0F172A',
          fillOpacity: Math.min(0.58, tok.fillOpacity + 0.1)
        });
      },
      mouseout: (e) => {
        if (citizenGeoJsonRef.current) {
          citizenGeoJsonRef.current.resetStyle(e.target);
        }
      }
    });

    const citizenTooltip = `
      <div style="font-family: 'Noto Sans', ui-sans-serif, system-ui, sans-serif; font-size: 11px; line-height: 1.35; color: #0F172A; min-width: 170px;">
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 2px;">
          <strong>${props.zone_id}</strong>
          <span style="font-size: 10px; font-weight: 600; color: #334155; background: #F1F5F9; border: 1px solid #CBD5E1; padding: 0 5px; border-radius: 5px;">Model</span>
        </div>
        <div>
          Band: <b>${tok.label}</b> · Score: <b>${props.risk_score}</b>
        </div>
      </div>
    `;
    layer.bindTooltip(citizenTooltip, { sticky: true });
  };

  const citizenLandmarkPins = useMemo(
    () =>
      CITIZEN_LANDMARKS.map((lm) => {
        const best = findNearestZoneProps(lm.lat, lm.lon, zonesGeoJSON);
        const score = best ? Math.round(best.risk_score) : null;
        const ramp = best ? getCitizenRampToken(best.risk_score) : null;
        return { ...lm, score, ramp };
      }),
    [zonesGeoJSON]
  );

  // Interactions on each zone polygon (Authority view only): Outline ONLY on hover
  const onEachZone = (feature, layer) => {
    layer.on({
      click: () => {
        onSelectZone && onSelectZone(feature.properties);
      },
      mouseover: (e) => {
        const l = e.target;
        l.setStyle({ stroke: true, weight: 2, color: '#0f172a', fillOpacity: 0.65 });
      },
      mouseout: (e) => {
        if (geoJsonRef.current) {
          geoJsonRef.current.resetStyle(e.target);
        }
      }
    });

    const props = feature.properties;
    const relLabel = props.reliability_label || 'Not available';
    const relBasis = props.reliability_basis || 'none';
    const formattedBasis = formatReliabilityBasis(relBasis);
    const compactBasis = formatReliabilityBasis(relBasis, { compact: true });
    const pctSummary = formatPercentileSummary(props.percentile_rank);

    const relBg = relLabel === 'High' ? '#ecfdf5' : relLabel === 'Moderate' ? '#fffbeb' : relLabel === 'Low' ? '#fef2f2' : '#f1f5f9';
    const relText = relLabel === 'High' ? '#065f46' : relLabel === 'Moderate' ? '#92400e' : relLabel === 'Low' ? '#991b1b' : '#475569';
    const relBorder = relLabel === 'High' ? '#a7f3d0' : relLabel === 'Moderate' ? '#fde68a' : relLabel === 'Low' ? '#fecaca' : '#cbd5e1';
    const basisTooltip = relBasis === 'district'
      ? 'Based on stored per-district evaluation metrics from existing model and dataset.'
      : relBasis.startsWith('fold-level')
      ? `Evaluated using GroupKFold cross-validation (${formattedBasis}).`
      : 'Evaluation metrics unavailable for this district.';

    const popupHtml = `
      <div style="font-family: ui-sans-serif, system-ui, sans-serif; font-size: 11px; line-height: 1.35; max-width: 268px; color: #1e293b;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-bottom: 6px;">
          <strong style="font-size: 12px; color: #0f172a;">${props.zone_id}</strong>
          <span style="font-size: 10px; color: #64748b;">${props.district}</span>
        </div>

        <div style="display: flex; align-items: baseline; gap: 6px; margin-bottom: 4px; flex-wrap: wrap;">
          <span style="font-size: 15px; font-weight: 800; font-variant-numeric: tabular-nums; color: #b91c1c;">${props.risk_score}</span>
          <span style="font-size: 10px; font-weight: bold; color: #475569;">/ 100 (${props.risk_level})</span>
          ${pctSummary ? `<span style="font-size: 10px; font-weight: 600; color: #1d4ed8; background: #eff6ff; border: 1px solid #bfdbfe; padding: 1px 5px; border-radius: 4px;">${pctSummary}</span>` : ''}
        </div>

        <div style="font-size: 9px; color: #64748b; margin-bottom: 6px;">
          Empirical susceptibility index (never interpreted as flood probability).
        </div>

        <div style="margin-bottom: 6px; padding: 4px 6px; background: ${relBg}; border: 1px solid ${relBorder}; border-radius: 6px;" title="${basisTooltip}">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px;">
            <span style="font-weight: 700; color: ${relText}; text-transform: uppercase; font-size: 9px;" title="${basisTooltip}">Reliability: ${relLabel}</span>
            <span style="font-size: 9px; color: ${relText};">${formattedBasis}</span>
          </div>
          <div style="font-size: 9px; color: ${relText}; margin-top: 2px;">
            ${basisTooltip}
          </div>
        </div>

        ${props.district === 'Kamrup Metropolitan' ? `
          <div style="font-size: 9px; color: #92400e; background: #fffbeb; border: 1px solid #fde68a; padding: 4px; border-radius: 4px; margin-bottom: 6px;">
            <b>Urban Limitation:</b> Shares Fold 4 (GroupKFold AUC: 0.6054, weakest fold). Measures physical riverine susceptibility, unmonitored for Guwahati city street drain blockages.
          </div>
        ` : ''}

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4px; border-top: 1px solid #f1f5f9; padding-top: 4px; font-size: 10px; color: #475569;">
          <div>Elevation: <b>${props.elevation_mean?.toFixed(1)}m</b></div>
          <div>Dist to River: <b>${props.dist_to_river_m?.toFixed(0)}m</b></div>
        </div>
      </div>
    `;

    const compactTooltip = `
      <div style="font-family: ui-sans-serif, system-ui, sans-serif; font-size: 11px; line-height: 1.4; color: #0f172a; min-width: 215px;">
        <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 8px; border-bottom: 1px solid #f1f5f9; padding-bottom: 3px; margin-bottom: 4px;">
          <strong>${props.zone_id}</strong>
          <span style="font-size: 10px; color: #64748b;">${props.district}</span>
        </div>
        <div>
          Flood susceptibility: <b>${props.risk_level}</b> (${props.risk_score}/100)
        </div>
        ${pctSummary ? `<div style="font-size: 10px; color: #475569;">${pctSummary}</div>` : ''}
        <div style="margin-top: 3px; font-size: 10px; color: #334155;">
          Reliability: <b style="color: ${relText};">${relLabel}</b> · ${compactBasis}
        </div>
      </div>
    `;

    layer.bindTooltip(compactTooltip, { sticky: true });
    layer.bindPopup(popupHtml);
  };

  return (
    <div className="relative isolate z-0 w-full max-w-full h-full overflow-hidden">
      <MapContainer
        center={defaultCenter}
        zoom={11}
        minZoom={9}
        maxZoom={18}
        zoomSnap={0.25}
        zoomDelta={0.5}
        zoomControl={false}
        preferCanvas={true}
        wheelDebounceTime={40}
        className={`w-full h-full ${isCitizen ? 'cursor-crosshair citizen-muted-map' : 'authority-muted-map'}`}
      >
        {!isSOSOpen && <ZoomControl position="topleft" />}
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          keepBuffer={4}
        />

        <MapResizeHandler />

        {/* Dynamic Map Recenter (only when no active citizen route overrides view) */}
        {recenterCoords && !(isCitizen && routeData) && <MapRecenter center={recenterCoords} />}

        {/* Auto-fit map bounds to active route in Citizen view */}
        <RouteFitBounds enabled={isCitizen} routeData={routeData} />

        {/* Auto-fit Kamrup zones, shelters, and valid SOS markers on Authority view load */}
        <AuthorityFitBounds
          sosMarkers={validSOSRequests}
          shelterMarkers={validShelters}
          zonesGeoJSON={zonesGeoJSON}
          enabled={!isCitizen}
        />

        {/* Fit to AI result highlights when user clicks Show on map */}
        <AIHighlightFitBounds
          enabled={!isCitizen}
          aiHighlights={aiHighlights}
          zonesGeoJSON={zonesGeoJSON}
          shelters={validShelters}
        />

        {/* Citizen tap-on-map handler, combined zone+shelter fit & resize refit, and hover/focus landmark pan */}
        <CitizenMapClickHandler enabled={isCitizen} onMapClick={onMapSelectLocation} />
        <CitizenInitialAndResizeFitBounds
          enabled={isCitizen}
          citizenStep={citizenStep}
          hasUserLocation={Boolean(userLocation)}
          hasRoute={Boolean(routeData)}
          zonesGeoJSON={zonesGeoJSON}
          shelters={validShelters}
        />
        <CitizenHighlightPan
          enabled={isCitizen && citizenStep === 1}
          highlightedLandmark={highlightedLandmark}
        />

        {/* CITIZEN VIEW: Colour-blind-safe 4-step modelled susceptibility layer with hover tooltips */}
        {isCitizen && showCitizenRiskLayer && zonesGeoJSON && (
          <Pane name="citizen-risk-pane" className="citizen-zone-fade-in" style={{ zIndex: 250 }}>
            <GeoJSON
              key={`citizen-${zonesKey}`}
              ref={citizenGeoJsonRef}
              data={zonesGeoJSON}
              style={styleCitizenZone}
              onEachFeature={onEachCitizenZone}
              interactive={true}
            />
          </Pane>
        )}

        {/* CITIZEN STEP 1: Landmark Pins with Score Badges + Highlighted Top-Area Ring */}
        {isCitizen && citizenStep === 1 && !userLocation && !citizenRouteDisplay && (
          <>
            {citizenLandmarkPins.map((lm) => {
              const isHighlighted = highlightedLandmark?.name === lm.name;
              return (
                <Marker
                  key={`landmark-${lm.name}`}
                  position={[lm.lat, lm.lon]}
                  icon={createLandmarkPinIcon(lm.name, lm.score, isHighlighted)}
                  zIndexOffset={isHighlighted ? 850 : 500}
                  eventHandlers={{
                    click: () => (onSelectPlace || onMapSelectLocation)?.(lm.lat, lm.lon, lm.name),
                    mouseover: () =>
                      onHighlightLandmark?.({
                        kind: 'landmark',
                        name: lm.name,
                        lat: lm.lat,
                        lon: lm.lon
                      }),
                    mouseout: () => onHighlightLandmark?.(null)
                  }}
                />
              );
            })}
            {highlightedLandmark?.kind === 'zone' && highlightedLandmark.lat != null && (
              <Circle
                center={[highlightedLandmark.lat, highlightedLandmark.lon]}
                radius={650}
                pathOptions={{
                  color: '#0F766E',
                  weight: 2.5,
                  fillColor: '#0F766E',
                  fillOpacity: 0.14
                }}
                interactive={false}
              />
            )}
          </>
        )}

        {/* CITIZEN VIEW: Soft, low-opacity risk color around user's area (no grid lines) */}
        {isCitizen && userLocation && (
          <>
            <Circle
              center={[userLocation.lat, userLocation.lon]}
              radius={900}
              pathOptions={{
                stroke: false,
                fillColor: getSoftAreaColor(userAreaRisk?.risk_score ?? 0),
                fillOpacity: 0.16
              }}
            />
            <Marker
              position={[userLocation.lat, userLocation.lon]}
              icon={createUserIcon()}
            />
          </>
        )}

        {/* AUTHORITY VIEW: Full 1 km Grid Overlay */}
        {!isCitizen && zonesGeoJSON && (
          <GeoJSON
            key={zonesKey}
            ref={geoJsonRef}
            data={zonesGeoJSON}
            style={styleZone}
            onEachFeature={onEachZone}
          />
        )}

        {/* Route Lines: STRICTLY CITIZEN VIEW ONLY */}
        {isCitizen && citizenRouteDisplay && (
          <>
            {/* Alternate route faintly underneath when safe vs shortest differ */}
            {citizenRouteDisplay.altCoords.length >= 2 && (
              <Polyline
                key={`alt-route-${routeMode}-${routeData.start?.snapped_node}-${routeData.destination?.snapped_node}`}
                positions={citizenRouteDisplay.altCoords}
                pathOptions={{
                  color: routeMode === 'shortest' ? '#059669' : '#475569',
                  weight: 3.5,
                  opacity: 0.4,
                  dashArray: routeMode === 'shortest' ? undefined : '6, 8',
                  lineCap: 'round',
                  lineJoin: 'round'
                }}
              />
            )}

            {/* Dashed Snap Connectors (real point <-> snapped graph node) */}
            {citizenRouteDisplay.startConn.length >= 2 && (
              <Polyline
                key={`start-conn-${routeData.start?.lat}-${routeData.start?.lon}`}
                positions={citizenRouteDisplay.startConn}
                pathOptions={{
                  color: '#334155',
                  weight: 2.5,
                  opacity: 0.85,
                  dashArray: '4, 6',
                  lineCap: 'round'
                }}
              />
            )}
            {citizenRouteDisplay.destConn.length >= 2 && (
              <Polyline
                key={`dest-conn-${routeData.destination?.lat}-${routeData.destination?.lon}`}
                positions={citizenRouteDisplay.destConn}
                pathOptions={{
                  color: '#334155',
                  weight: 2.5,
                  opacity: 0.85,
                  dashArray: '4, 6',
                  lineCap: 'round'
                }}
              />
            )}

            {/* White Casing under active route */}
            <Polyline
              key={`casing-${routeMode}-${routeData.start?.snapped_node}-${routeData.destination?.snapped_node}`}
              positions={citizenRouteDisplay.activeCoords}
              pathOptions={{
                color: '#ffffff',
                weight: 9.5,
                opacity: 0.96,
                lineCap: 'round',
                lineJoin: 'round'
              }}
            />

            {/* Active Route Polyline: Safe = solid green; Shortest = dashed blue/slate */}
            <Polyline
              key={`active-${routeMode}-${routeData.start?.snapped_node}-${routeData.destination?.snapped_node}`}
              positions={citizenRouteDisplay.activeCoords}
              pathOptions={{
                color: routeMode === 'shortest' ? '#2563eb' : '#059669',
                weight: 5.5,
                opacity: 0.96,
                dashArray: routeMode === 'shortest' ? '10, 8' : undefined,
                lineCap: 'round',
                lineJoin: 'round'
              }}
            />

            {/* Direction Arrows along active route */}
            {citizenRouteDisplay.arrows.map((arr, aIdx) => (
              <Marker
                key={`arrow-${routeMode}-${aIdx}-${arr.lat.toFixed(4)}`}
                position={[arr.lat, arr.lon]}
                icon={createDirectionArrowIcon(arr.bearing, citizenRouteDisplay.arrowColor)}
                interactive={false}
              />
            ))}
          </>
        )}

        {/* Relief Shelters (Citizen: plain markers before location; Nearest badge/label only after location is set) */}
        {visibleShelters.map((shelter) => {
          const hasCitizenLocation = Boolean(isCitizen && userLocation);
          const isNearest = Boolean(hasCitizenLocation && shelter.id === nearestShelterId);
          const isSelectedCitizenShelter = Boolean(hasCitizenLocation && shelter.id === activeCitizenShelterId);
          const isAiHighlightedShelter = Boolean(!isCitizen && shelter.name && highlightedShelterSet.has(shelter.name.toLowerCase()));
          const verificationFlag = shelter.data_status || shelter.verification_status;
          const isUnverifiedOutline = Boolean(
            verificationFlag && verificationFlag.toLowerCase() !== 'verified'
          );
          const vTok = getVerificationToken(verificationFlag);

          // Keep permanent label inward from map edges
          let tooltipDir = 'top';
          let tooltipOffset = [0, -18];
          if (isSelectedCitizenShelter && userLocation) {
            if (shelter.lat > userLocation.lat + 0.008) {
              tooltipDir = 'bottom';
              tooltipOffset = [0, 18];
            } else if (shelter.lon > userLocation.lon + 0.02) {
              tooltipDir = 'left';
              tooltipOffset = [-18, 0];
            } else if (shelter.lon < userLocation.lon - 0.02) {
              tooltipDir = 'right';
              tooltipOffset = [18, 0];
            }
          }

          return (
            <Marker
              key={`shelter-${shelter.id}`}
              position={[shelter.lat, shelter.lon]}
              icon={createShelterIcon(
                isSelectedCitizenShelter || isNearest || isAiHighlightedShelter,
                isUnverifiedOutline
              )}
              zIndexOffset={isAiHighlightedShelter ? 900 : 400}
            >
              {isAiHighlightedShelter && (
                <Tooltip
                  key={`ai-shelter-${shelter.id}`}
                  permanent
                  direction="top"
                  offset={[0, -22]}
                  className="citizen-shelter-tooltip bg-surface text-ink border border-brand rounded-control px-2 py-0.5 text-xs font-semibold"
                >
                  <span>{shelter.name}</span>
                </Tooltip>
              )}
              {isCitizen && isSelectedCitizenShelter && (
                <Tooltip
                  key={`perm-${shelter.id}`}
                  permanent
                  direction={tooltipDir}
                  offset={tooltipOffset}
                  className="citizen-shelter-tooltip bg-surface text-ink border border-line rounded-control px-2.5 py-1 text-xs font-semibold"
                >
                  <span>
                    {isNearest ? 'Nearest: ' : ''}
                    {shelter.name}
                  </span>
                </Tooltip>
              )}
              {isCitizen && !isSelectedCitizenShelter && (
                <Tooltip
                  key={`hover-${shelter.id}`}
                  direction="top"
                  offset={[0, -18]}
                  className="citizen-shelter-tooltip bg-surface text-ink border border-line rounded-control px-2.5 py-1 text-xs font-semibold"
                >
                  <span>
                    {isNearest ? 'Nearest: ' : ''}
                    {shelter.name}
                  </span>
                </Tooltip>
              )}
              <Popup className="custom-leaflet-popup">
                <div className="p-1 font-sans text-ink text-sm">
                  <div className="flex items-center gap-1.5 font-bold text-base text-brand">
                    <Home className="w-4 h-4 shrink-0" />
                    <span>{shelter.name}</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                    {isNearest && (
                      <span className="inline-block px-2 py-0.5 rounded-control bg-[#ECFDF5] text-[#047857] border border-[#6EE7B7] text-xs font-semibold">
                        Nearest
                      </span>
                    )}
                    {shelter.data_status && (
                      <span className={`inline-block px-2 py-0.5 rounded-control text-xs font-semibold ${vTok.badgeClass}`}>
                        {vTok.label}
                      </span>
                    )}
                    {(shelter.verification_is_demo || validShelters.find((s) => s.id === shelter.id)?.verification_is_demo) && (
                      <span className={`inline-block px-2 py-0.5 rounded-control text-xs font-semibold ${PROVENANCE_BADGE.demo}`}>
                        Demo
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 text-[11px] text-ink-muted leading-snug">
                    {shelter.verification_reason ||
                      validShelters.find((s) => s.id === shelter.id)?.verification_reason ||
                      'No verification record yet'}
                  </div>
                  <div className="mt-2 space-y-1 text-xs">
                    <div>
                      Capacity (demo): <b>{shelter.capacity ?? 'n/a'} beds†</b>
                    </div>
                    <div>
                      Occupancy:{' '}
                      {shelter.occupancy_status === 'reported' && shelter.reported_occupancy != null ? (
                        <b>
                          {shelter.reported_occupancy} (Manually reported, as of{' '}
                          {shelter.occupancy_reported_at
                            ? new Date(
                                shelter.occupancy_reported_at.endsWith('Z')
                                  ? shelter.occupancy_reported_at
                                  : `${shelter.occupancy_reported_at}Z`
                              ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
                            : 'n/a'}
                          )
                        </b>
                      ) : (
                        <span className="text-ink-muted">Not tracked</span>
                      )}
                    </div>
                    {(shelter.data_status || '').toLowerCase() === 'verified' &&
                      Boolean(
                        shelter.verification_source ||
                          validShelters.find((s) => s.id === shelter.id)?.verification_source
                      ) && (
                        <div>
                          Status: <span className="font-semibold text-[#047857]">{shelter.status}</span>
                        </div>
                      )}
                    <div>Emergency: <a href="tel:112" className="text-brand underline font-semibold">112</a></div>
                  </div>
                  {!isCitizen && onSetRouteEnd && (
                    <button
                      type="button"
                      onClick={() => onSetRouteEnd(shelter.lat, shelter.lon, shelter.name)}
                      className="mt-2 w-full text-xs py-1.5 px-2.5 bg-brand hover:bg-brand-hover text-white rounded-control font-semibold transition-colors"
                    >
                      Evacuate to this shelter
                    </button>
                  )}
                </div>
              </Popup>
            </Marker>
          );
        })}

        {/* SOS Citizen Distress Pins (Status-distinct & Clustered): AUTHORITY VIEW ONLY */}
        {!isCitizen && (() => {
          const renderSOSPin = (sos, isSelected) => {
            const sosTok = getSosStageToken(sos.status);
            const zOffset = isSelected
              ? 1000
              : sosTok.category === 'open'
              ? 300
              : sosTok.category === 'active_team'
              ? 200
              : 100;
            const statusClass = sosTok.badgeClass;

            return (
              <Marker
                key={`sos-${sos.id}${isSelected ? '-sel' : ''}`}
                position={[sos.lat, sos.lon]}
                icon={createSOSIcon(sos.urgency_score, sos.status, isSelected)}
                zIndexOffset={zOffset}
                eventHandlers={{
                  click: () => onSelectSOS && onSelectSOS(sos.id)
                }}
              >
                <Popup className="custom-leaflet-popup">
                  <div className="p-1 font-sans text-ink">
                    <div className="flex items-center justify-between gap-2 border-b border-line pb-1.5">
                      <div className="flex items-center gap-1.5 font-bold text-sm text-emergency-ink">
                        <LifeBuoy className="w-4 h-4 text-emergency" />
                        <span>SOS rescue #{sos.id}</span>
                      </div>
                      <span className="px-1.5 py-0.5 text-xs font-bold rounded-control bg-emergency-soft text-emergency-ink border border-emergency-border tabular-nums">
                        {Math.round(sos.urgency_score)}/100
                      </span>
                    </div>
                    <div className="mt-1.5 text-xs space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className={`px-1.5 py-0.5 rounded-control text-xs font-semibold border ${statusClass}`}>
                          {getSosDisplayLabel(sos.status)}
                        </span>
                        <span className="text-ink-muted">{sos.priority_level || 'Distress'}</span>
                      </div>
                      <div>
                        Urgency score (demo): <b className="text-emergency-ink tabular-nums">{sos.urgency_score}/100</b>
                      </div>
                      <div>Water depth: <b className="text-ink">{sos.water_depth_level}</b></div>
                      <div>People trapped: <b className="tabular-nums">{sos.people_count}</b></div>
                      <div>Citizen: <b>{sos.citizen_name}</b></div>
                      <div>Phone: <span className="text-ink tabular-nums">{maskPhone(sos.phone)}</span></div>
                      {sos.assigned_team && (
                        <div className="text-[#047857] font-medium">Assigned: {sos.assigned_team}</div>
                      )}
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          };

          return (
            <>
              {sosClusters.map((cluster) => {
                if (cluster.items.length === 1) {
                  const sos = cluster.items[0];
                  return renderSOSPin(sos, selectedSOSId === sos.id);
                }

                const dominantStatus = cluster.items.some((x) => getSosStageToken(x.status).category === 'open')
                  ? 'Received'
                  : cluster.items.some((x) => getSosStageToken(x.status).category === 'active_team')
                  ? 'Team assigned (demo)'
                  : 'Resolved';

                const dominantCategory = getSosStageToken(dominantStatus).category;

                return (
                  <Marker
                    key={`sos-cluster-${cluster.id}`}
                    position={[cluster.lat, cluster.lon]}
                    icon={createSOSClusterIcon(cluster.items.length, dominantStatus, false)}
                    zIndexOffset={dominantCategory === 'open' ? 280 : dominantCategory === 'active_team' ? 180 : 80}
                  >
                    <Popup className="custom-leaflet-popup">
                      <div className="p-1 font-sans text-ink max-w-[260px] space-y-2">
                        <div className="flex items-center justify-between gap-2 border-b border-line pb-1">
                          <span className="font-bold text-sm text-emergency-ink">
                            {cluster.items.length} nearby SOS calls
                          </span>
                        </div>
                        <div className="space-y-2 max-h-48 overflow-y-auto">
                          {cluster.items.map((sos) => (
                            <div
                              key={sos.id}
                              onClick={() => onSelectSOS && onSelectSOS(sos.id)}
                              className={`text-xs border-b border-line pb-1.5 last:border-b-0 last:pb-0 cursor-pointer p-1.5 rounded-control transition-colors ${
                                selectedSOSId === sos.id ? 'bg-brand-soft' : 'hover:bg-canvas'
                              }`}
                            >
                              <div className="font-bold text-ink flex items-center justify-between gap-2">
                                <span className="truncate">#{sos.id} · {sos.citizen_name}</span>
                                <span className="text-emergency-ink tabular-nums shrink-0">({Math.round(sos.urgency_score)})</span>
                              </div>
                              <div className="text-ink-muted">
                                {getSosDisplayLabel(sos.status)} · <b className="text-ink">{sos.water_depth_level}</b> · People: <b className="text-ink tabular-nums">{sos.people_count}</b>
                              </div>
                              <div className="text-ink-muted tabular-nums">
                                Phone: {maskPhone(sos.phone)}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </Popup>
                  </Marker>
                );
              })}
              {selectedSOSMarker && renderSOSPin(selectedSOSMarker, true)}
            </>
          );
        })()}
      </MapContainer>

      {/* CITIZEN VIEW: Single non-overlapping tap hint when no location selected yet */}
      {isCitizen && !userLocation && !isSOSOpen && (
        <div className="absolute top-12 sm:top-3 inset-x-3 z-[1000] flex justify-center pointer-events-none">
          <div className="max-w-full bg-surface border border-line rounded-panel px-3.5 py-1.5 shadow-surface text-xs sm:text-sm text-ink font-medium text-center leading-snug">
            Tap map to set location
          </div>
        </div>
      )}

      {/* CITIZEN VIEW: Top-Right Susceptibility Layer Toggle + Simulated Badge */}
      {isCitizen && (
        <div className="absolute top-3 right-3 z-[1000] flex flex-col items-end gap-1.5">
          <button
            type="button"
            onClick={() => setShowCitizenRiskLayer((prev) => !prev)}
            aria-pressed={showCitizenRiskLayer}
            className={`inline-flex items-center gap-1.5 rounded-panel px-2.5 py-1.5 shadow-surface text-xs font-medium border transition-colors ${
              showCitizenRiskLayer
                ? 'bg-surface text-ink border-line hover:bg-subtle'
                : 'bg-canvas text-ink-muted border-line hover:text-ink'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-brand shrink-0" />
            <span>Susceptibility layer</span>
            <span
              className={`inline-block w-1.5 h-1.5 rounded-full ${
                showCitizenRiskLayer ? 'bg-brand' : 'bg-ink-muted/40'
              }`}
            />
          </button>
          {activeScenario?.isSimulated && (
            <div className={`rounded-control px-3 py-1 shadow-surface text-xs font-semibold ${PROVENANCE_BADGE.simulated}`}>
              Simulated: {activeScenario.name}
            </div>
          )}
        </div>
      )}

      {/* CITIZEN VIEW: Bottom-Left Modelled Susceptibility Legend & Route Legend */}
      {isCitizen && (showCitizenRiskLayer || citizenRouteDisplay) && (
        <div className="absolute bottom-2.5 left-2.5 z-[1000] bg-surface/95 backdrop-blur-sm border border-line rounded-panel px-2.5 py-2 shadow-surface text-xs text-ink space-y-2 max-w-[192px] sm:max-w-[240px]">
          {showCitizenRiskLayer && (
            <div className="space-y-1.5">
              <div className="font-semibold text-ink text-xs border-b border-line pb-1">
                Modelled susceptibility
              </div>
              <div className="grid grid-cols-2 gap-x-2.5 gap-y-1">
                {CITIZEN_RISK_RAMP.map((band) => (
                  <div key={band.key} className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="inline-block w-3 h-3 rounded-sm border border-ink/20 shrink-0"
                      style={{ backgroundColor: band.fillHex }}
                    />
                    <span className="text-[11px] text-ink truncate">{band.label}</span>
                  </div>
                ))}
              </div>
              {visibleShelters.some((s) => {
                const flag = s.data_status || s.verification_status;
                return Boolean(flag && flag.toLowerCase() !== 'verified');
              }) && (
                <div className="flex items-center gap-1.5 pt-0.5 text-[11px] text-ink-muted">
                  <span className="inline-block w-3 h-3 rounded-sm border border-dashed border-slate-600 bg-brand/15 shrink-0" />
                  <span className="truncate">Unverified shelter</span>
                </div>
              )}
            </div>
          )}

          {citizenRouteDisplay && (
            <div className={`space-y-1.5 ${showCitizenRiskLayer ? 'border-t border-line pt-1.5' : ''}`}>
              <div className="font-semibold text-ink text-xs border-b border-line pb-1">
                Route legend
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block w-5 h-1.5 rounded-control bg-safe shrink-0"></span>
                <span>Lower-risk route</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block w-5 border-t-[3px] border-dashed border-brand shrink-0"></span>
                <span>Shortest</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block w-5 border-t-2 border-dashed border-ink-muted shrink-0"></span>
                <span>Connector</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <span className="inline-block w-5 text-center font-bold text-safe shrink-0">▲</span>
                <span>Direction</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* AUTHORITY VIEW: Merged Collapsible Scenario Box & Legend (Bottom-Left, Collapsed by Default) */}
      {!isCitizen && (
        <div className="absolute bottom-4 left-4 z-[1000] pointer-events-auto max-w-sm">
          {!isLegendExpanded ? (
            <button
              type="button"
              onClick={() => setIsLegendExpanded(true)}
              className="flex items-center gap-2 bg-surface border border-line rounded-panel px-3.5 py-2 shadow-surface text-xs font-semibold text-ink hover:text-brand transition-colors"
            >
              <Layers className="w-4 h-4 text-brand" />
              <span>Map legend &amp; scenario</span>
              {activeScenario?.isSimulated && (
                <span className={`px-1.5 py-0.5 rounded-control text-xs font-semibold ${PROVENANCE_BADGE.simulated}`}>
                  Simulated
                </span>
              )}
              <ChevronUp className="w-4 h-4 text-ink-muted ml-1" />
            </button>
          ) : (
            <div className="bg-surface border border-line rounded-panel p-4 shadow-surface text-xs text-ink space-y-3 max-h-[80vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-2 border-b border-line">
                <div className="flex items-center gap-2 font-semibold text-ink">
                  <Layers className="w-4 h-4 text-brand" />
                  <span>Map legend &amp; scenario</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsLegendExpanded(false)}
                  className="p-1 rounded-control hover:bg-subtle text-ink-muted hover:text-ink transition-colors"
                  title="Collapse"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>

              {/* Scenario section */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink text-xs break-words">
                    {activeScenario?.name || 'Demo scenario: moderate rainfall (assumed)'}
                  </span>
                  {activeScenario?.isSimulated ? (
                    <span className={`px-1.5 py-0.5 rounded-control text-xs font-semibold shrink-0 ${PROVENANCE_BADGE.simulated}`}>
                      Simulated
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 rounded-control text-xs font-medium bg-canvas text-ink-muted border border-line shrink-0">
                      Baseline
                    </span>
                  )}
                </div>

                <div className="text-xs text-ink-muted flex items-center justify-between gap-2">
                  <span>{activeScenario?.description || '7d 65 mm · 15d 145 mm · 30d 280 mm'}</span>
                  {activeScenario?.isSimulated && onResetScenario && (
                    <button
                      type="button"
                      onClick={onResetScenario}
                      className="text-brand hover:text-brand-hover underline font-semibold shrink-0"
                    >
                      Reset
                    </button>
                  )}
                </div>

                {activeScenario?.isSimulated && simulationResult && (
                  <div className="pt-2 border-t border-line space-y-1.5 text-xs">
                    <div className="text-ink space-y-0.5">
                      <div>
                        • <b>{(simulationResult.zone_impact?.newly_high_risk_zones_count || 0) + (simulationResult.zone_impact?.newly_critical_zones_count || 0)}</b> zones moved to High/Critical
                      </div>
                      <div>
                        • <b>{simulationResult.shelter_impact?.compromised_shelters_count || 0}</b> shelters compromised
                      </div>
                      <div>
                        • <b>{simulationResult.sos_impact?.sos_in_elevated_risk_zones || 0}</b> SOS in elevated zones
                      </div>
                    </div>

                    {onSetMapCompareMode && (
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-ink-muted font-medium">Compare:</span>
                        <div className="flex items-center bg-subtle p-0.5 rounded-control border border-line">
                          <button
                            type="button"
                            onClick={() => onSetMapCompareMode('before')}
                            className={`px-2 py-0.5 rounded-control text-xs font-semibold transition-colors ${
                              mapCompareMode === 'before'
                                ? 'bg-surface text-ink'
                                : 'text-ink-muted hover:text-ink'
                            }`}
                          >
                            Before
                          </button>
                          <button
                            type="button"
                            onClick={() => onSetMapCompareMode('after')}
                            className={`px-2 py-0.5 rounded-control text-xs font-semibold transition-colors ${
                              mapCompareMode === 'after'
                                ? 'bg-brand text-white'
                                : 'text-ink-muted hover:text-ink'
                            }`}
                          >
                            After
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Risk scale legend */}
              <div className="pt-2 border-t border-line space-y-1.5">
                <div className="font-semibold text-ink text-xs">
                  Flood risk scale (1 km grid)
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-control bg-safe"></span>
                    <span className="text-ink">Low (&lt;25)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-control bg-moderate"></span>
                    <span className="text-ink">Moderate (25–50)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-control bg-high"></span>
                    <span className="text-ink">High (50–75)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-control bg-critical"></span>
                    <span className="text-ink">Critical (75+)</span>
                  </div>
                </div>
              </div>

              {/* Marker note */}
              <div className="pt-2 border-t border-line text-xs text-ink-muted space-y-1.5">
                <div className="font-semibold text-ink">Map markers</div>
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block w-2.5 h-2.5 rotate-45 bg-emergency shrink-0" aria-hidden="true"></span>
                    <span className="text-ink">Pending SOS</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-moderate shrink-0" aria-hidden="true"></span>
                    <span className="text-ink">Dispatched SOS</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#ECFDF5] border-2 border-safe shrink-0" aria-hidden="true"></span>
                    <span className="text-ink">Rescued SOS</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block w-2.5 h-2.5 bg-brand shrink-0" aria-hidden="true"></span>
                    <span className="text-ink">Relief shelter</span>
                  </div>
                </div>
                <p className="leading-snug">
                  Numbers show urgency score (0–100) from depth, needs, and zone severity.
                </p>
              </div>

              <div className="pt-2 border-t border-line text-xs text-ink-muted text-center">
                Model trained on Assam data; predictions are estimates.
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
});
