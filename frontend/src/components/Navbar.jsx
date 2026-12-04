import React from 'react';
import { ShieldAlert, AlertOctagon, HelpCircle } from 'lucide-react';
import { PROVENANCE_BADGE } from '../tokens/statusTokens';

export default function Navbar({ activeTab, setActiveTab, onOpenSOSModal, onOpenHowToUse }) {
  const isCitizen = activeTab === 'citizen';

  return (
    <header
      className="w-full px-2.5 sm:px-5 py-2 flex items-center justify-between gap-1.5 sm:gap-3 z-30 shrink-0 border-b border-[#1E3A5F] bg-[#0B2545] text-white"
      style={{ backgroundColor: '#0B2545', color: '#FFFFFF' }}
    >
      {/* Brand */}
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
        <div
          className="w-8 h-8 sm:w-9 sm:h-9 rounded-control bg-[#0F766E] flex items-center justify-center shrink-0 border border-[#14B8A6]/40"
          style={{ backgroundColor: '#0F766E' }}
        >
          <ShieldAlert className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-col items-start sm:flex-row sm:items-center sm:gap-2">
            <h1 className="font-bold text-sm sm:text-lg tracking-tight text-white leading-tight">
              Jaldhrishti
            </h1>
            <span className={`px-1.5 py-0.2 sm:py-0.5 rounded-control text-[11px] sm:text-xs font-semibold whitespace-nowrap ${PROVENANCE_BADGE.demo}`}>
              Demo data
            </span>
          </div>
          <p className="text-xs text-[#E2E8F0] hidden sm:block truncate">
            {isCitizen ? 'Flood susceptibility & evacuation routes · Assam' : 'Control room · Rescue coordination'}
          </p>
        </div>
      </div>

      {/* Right Actions — unified button group; SOS is the only red element */}
      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        {isCitizen ? (
          <button
            type="button"
            onClick={() => setActiveTab('authority')}
            className="min-h-[38px] sm:min-h-[40px] px-2 sm:px-3 bg-[#163A66] hover:bg-[#1E4D84] text-white text-xs sm:text-sm font-medium rounded-control border border-[#2B5385] whitespace-nowrap transition-colors"
          >
            Authority
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setActiveTab('citizen')}
            className="min-h-[38px] sm:min-h-[40px] px-2 sm:px-3 bg-[#163A66] hover:bg-[#1E4D84] text-white text-xs sm:text-sm font-medium rounded-control border border-[#2B5385] whitespace-nowrap transition-colors"
          >
            Citizen view
          </button>
        )}

        <button
          type="button"
          onClick={onOpenHowToUse}
          className="min-h-[38px] min-w-[38px] sm:min-h-[40px] px-2 sm:px-3 bg-[#163A66] hover:bg-[#1E4D84] text-white text-xs sm:text-sm font-medium rounded-control border border-[#2B5385] flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
          title="How to use this tool"
          aria-label="How to use"
        >
          <HelpCircle className="w-4 h-4 text-[#5EEAD4] shrink-0" />
          <span className="hidden sm:inline">How to use</span>
        </button>

        {isCitizen && (
          <button
            type="button"
            onClick={onOpenSOSModal}
            className="min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3.5 bg-emergency hover:bg-emergency-hover text-white text-xs sm:text-sm font-semibold rounded-control flex items-center gap-1 sm:gap-1.5 whitespace-nowrap transition-colors"
          >
            <AlertOctagon className="w-4 h-4 shrink-0" />
            <span>SOS</span>
          </button>
        )}
      </div>
    </header>
  );
}
