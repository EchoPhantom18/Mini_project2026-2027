import React from 'react';
import { X, MapPin, Mountain, Waves, Compass, CloudRain } from 'lucide-react';
import { getRiskToken } from '../tokens/statusTokens';

export default function ZoneInspectorModal({ zone, onClose, onEvacuateFromZone }) {
  if (!zone) return null;

  const risk = zone.risk_score || 0;
  const riskTok = getRiskToken(risk);

  return (
    <div className="absolute top-3 left-3 z-[1000] bg-surface border border-line rounded-panel p-4 shadow-surface max-w-[calc(100%-24px)] sm:max-w-sm w-full text-ink">
      <div className="flex items-center justify-between border-b border-line pb-2.5 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <MapPin className="w-4 h-4 text-brand shrink-0" />
          <h3 className="font-bold text-sm text-ink truncate">Zone {zone.zone_id}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close zone inspector"
          className="p-1.5 rounded-control hover:bg-subtle text-ink-muted hover:text-ink transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Risk Score Pill */}
      <div className="flex items-center justify-between p-3 rounded-panel bg-canvas border border-line mb-3">
        <div>
          <span className="text-xs text-ink-muted block font-medium">
            Calibrated risk score
          </span>
          <span className="text-xl font-bold text-ink font-mono tabular-nums">
            {zone.risk_score} <span className="text-xs text-ink-muted font-normal">/ 100</span>
          </span>
        </div>
        <span className={`text-xs font-semibold px-2.5 py-1 rounded-control ${riskTok.badgeClass}`}>
          {zone.risk_level}
        </span>
      </div>

      {/* Physical Features Grid */}
      <div className="grid grid-cols-2 gap-2 text-xs mb-3">
        <div className="p-2.5 rounded-control bg-canvas border border-line">
          <span className="text-xs text-ink-muted flex items-center gap-1">
            <Mountain className="w-3.5 h-3.5 text-ink-muted" />
            <span>Mean elevation</span>
          </span>
          <span className="font-semibold text-ink font-mono tabular-nums mt-0.5 block">
            {zone.elevation_mean?.toFixed(1)} m
          </span>
        </div>

        <div className="p-2.5 rounded-control bg-canvas border border-line">
          <span className="text-xs text-ink-muted flex items-center gap-1">
            <Mountain className="w-3.5 h-3.5 text-ink-muted" />
            <span>Lowest point</span>
          </span>
          <span className="font-semibold text-ink font-mono tabular-nums mt-0.5 block">
            {zone.elevation_min?.toFixed(1)} m
          </span>
        </div>

        <div className="p-2.5 rounded-control bg-canvas border border-line">
          <span className="text-xs text-ink-muted flex items-center gap-1">
            <Waves className="w-3.5 h-3.5 text-brand" />
            <span>River distance</span>
          </span>
          <span className="font-semibold text-brand font-mono tabular-nums mt-0.5 block">
            {zone.dist_to_river_m?.toFixed(0)} m
          </span>
        </div>

        <div className="p-2.5 rounded-control bg-canvas border border-line">
          <span className="text-xs text-ink-muted flex items-center gap-1">
            <Compass className="w-3.5 h-3.5 text-ink-muted" />
            <span>Terrain slope</span>
          </span>
          <span className="font-semibold text-ink font-mono tabular-nums mt-0.5 block">
            {zone.slope_mean?.toFixed(2)}°
          </span>
        </div>

        <div className="p-2.5 rounded-control bg-canvas border border-line col-span-2">
          <span className="text-xs text-ink-muted flex items-center gap-1">
            <CloudRain className="w-3.5 h-3.5 text-brand" />
            <span>Rainfall applied</span>
          </span>
          <span className="font-semibold text-ink font-mono tabular-nums mt-0.5 block text-xs">
            7d: {zone.rain_7d_mm} mm · 15d: {zone.rain_15d_mm} mm · 30d: {zone.rain_30d_mm} mm
          </span>
        </div>
      </div>

      {onEvacuateFromZone && (
        <button
          type="button"
          onClick={() => onEvacuateFromZone(zone.centroid_lat, zone.centroid_lon)}
          className="w-full min-h-[40px] py-2 bg-brand hover:bg-brand-hover text-white rounded-control text-xs font-semibold transition-colors"
        >
          Set as evacuation origin
        </button>
      )}
    </div>
  );
}
