import React from 'react';
import { X, Mountain, CloudRain, Waves, Info } from 'lucide-react';
import { PROVENANCE_BADGE, getRiskToken } from '../tokens/statusTokens';

export default function HowCalculatedModal({ isOpen, onClose, activeScenario }) {
  if (!isOpen) return null;

  const tiers = [
    { key: 'low', title: 'Low risk score', desc: 'Lower modelled susceptibility' },
    { key: 'moderate', title: 'Moderate risk score', desc: 'Monitor local advisories' },
    { key: 'high', title: 'High risk score', desc: 'Prepare to relocate if advised' },
    { key: 'critical', title: 'Severe risk score', desc: 'Follow official evacuation orders' },
  ];

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="how-calc-title"
        className="bg-surface border border-line rounded-panel max-w-lg w-full p-5 sm:p-6 shadow-surface text-ink max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-line pb-3.5 mb-4">
          <div className="flex items-center gap-2.5">
            <Info className="w-5 h-5 text-brand shrink-0" />
            <h2 id="how-calc-title" className="text-lg font-bold text-ink">
              How flood risk scores are calculated
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-control text-ink-muted hover:text-ink hover:bg-subtle transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4 text-sm sm:text-base text-ink-muted leading-relaxed">
          <p className="text-ink">
            Jaldhrishti estimates a <strong className="font-semibold">0–100 flood susceptibility risk score</strong> per 1 km grid zone using satellite terrain and rainfall data. Risk scores indicate relative vulnerability, not deterministic flood probability or water depth.
          </p>

          <div className="space-y-2.5">
            <div className="flex gap-3 p-3 rounded-panel bg-canvas border border-line">
              <Mountain className="w-5 h-5 text-safe shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-ink text-sm">Ground elevation and slope</div>
                <p className="text-sm text-ink-muted">
                  Low-lying flat terrain accumulates runoff faster than higher ground.
                </p>
              </div>
            </div>

            <div className="flex gap-3 p-3 rounded-panel bg-canvas border border-line">
              <Waves className="w-5 h-5 text-brand shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-ink text-sm">Distance to rivers and streams</div>
                <p className="text-sm text-ink-muted">
                  Grid cells closer to rivers and dense drainage networks score higher.
                </p>
              </div>
            </div>

            <div className="flex gap-3 p-3 rounded-panel bg-canvas border border-line">
              <CloudRain className="w-5 h-5 text-brand shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-ink text-sm">Assumed 7, 15, and 30-day rainfall</div>
                <p className="text-sm text-ink-muted">
                  Evaluates cumulative rainfall saturation over recent weeks.
                  {activeScenario?.isSimulated && (
                    <span className={`inline-block mt-1.5 px-2 py-0.5 rounded-control text-xs font-semibold ${PROVENANCE_BADGE.simulated}`}>
                      Simulated scenario active: {activeScenario.name}
                    </span>
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-panel bg-canvas border border-line space-y-2.5">
            <div className="font-semibold text-ink text-sm">Risk score colour guide</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
              {tiers.map((tier) => {
                const tok = getRiskToken(tier.key);
                return (
                  <div key={tier.key} className="flex items-start gap-2">
                    <span
                      className="w-3.5 h-3.5 rounded-control shrink-0 mt-1 border border-line"
                      style={{ backgroundColor: tok.hex }}
                    />
                    <div>
                      <div className="font-semibold text-ink text-xs">{tier.title}</div>
                      <div className="text-xs text-ink-muted">{tier.desc}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-3.5 rounded-panel bg-[#FFFBEB] border border-[#FCD34D] text-[#78350F] text-sm space-y-1">
            <span className={`inline-block px-2 py-0.5 rounded-control text-xs font-semibold ${PROVENANCE_BADGE.demo}`}>
              Demo data
            </span>
            <p className="text-sm">
              Model trained on Assam data; predictions are estimates. Always follow instructions from local rescue authorities.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full min-h-[44px] bg-brand hover:bg-brand-hover text-white font-semibold rounded-control text-base transition-colors"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
