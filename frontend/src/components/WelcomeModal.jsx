import React, { useState } from 'react';
import { MapPin, ShieldAlert, Navigation, ArrowRight } from 'lucide-react';

const SCREENS = [
  {
    icon: MapPin,
    title: '1. Mark your location',
    description:
      'Use your current location, tap a spot on the map, or choose a Guwahati landmark to begin.'
  },
  {
    icon: ShieldAlert,
    title: '2. Review your flood risk score',
    description:
      'See the 0–100 flood susceptibility score for your grid cell and what drives it. Scores show relative susceptibility, not guaranteed safety.'
  },
  {
    icon: Navigation,
    title: '3. Compare shelters and routes',
    description:
      'View nearby relief shelters, their verification status, and mapped OpenStreetMap road directions.'
  }
];

export default function WelcomeModal({ isOpen, onClose }) {
  const [step, setStep] = useState(0);

  if (!isOpen) return null;

  const current = SCREENS[step];
  const Icon = current.icon;
  const isLast = step === SCREENS.length - 1;

  const handleNext = () => {
    if (isLast) {
      onClose();
      setStep(0);
    } else {
      setStep((s) => s + 1);
    }
  };

  const handleSkip = () => {
    onClose();
    setStep(0);
  };

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-modal-title"
        className="bg-surface border border-line rounded-panel max-w-md w-full p-5 sm:p-6 shadow-surface text-ink relative"
      >
        <button
          type="button"
          onClick={handleSkip}
          className="absolute top-4 right-4 text-ink-muted hover:text-ink hover:bg-subtle px-3 py-1.5 rounded-control text-sm font-medium transition-colors"
          aria-label="Skip welcome guide"
        >
          Skip
        </button>

        {/* Step Indicator */}
        <div className="flex items-center gap-2 mb-5">
          {SCREENS.map((_, idx) => (
            <div
              key={idx}
              className={`h-1.5 rounded-control transition-colors ${
                idx === step ? 'w-8 bg-brand' : 'w-3 bg-line'
              }`}
            />
          ))}
        </div>

        <div className="w-12 h-12 rounded-panel bg-brand-soft border border-brand-border flex items-center justify-center mb-4">
          <Icon className="w-6 h-6 text-brand" />
        </div>

        <h2 id="welcome-modal-title" className="text-xl font-bold text-ink mb-2">
          {current.title}
        </h2>
        <p className="text-base text-ink-muted leading-relaxed mb-6">
          {current.description}
        </p>

        <button
          type="button"
          onClick={handleNext}
          className="w-full min-h-[48px] px-5 py-3 bg-brand hover:bg-brand-hover text-white text-base font-semibold rounded-control flex items-center justify-center gap-2 transition-colors"
        >
          <span>{isLast ? 'Get started' : 'Next'}</span>
          <ArrowRight className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
