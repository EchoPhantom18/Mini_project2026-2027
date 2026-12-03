import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertOctagon, X, LifeBuoy, MapPin, ShieldAlert, Copy, Check } from 'lucide-react';

export default function SOSModal({ isOpen, onClose, onSubmitSOS, onTrackRequest }) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [citizenName, setCitizenName] = useState('');
  const [phone, setPhone] = useState('');
  const [lat, setLat] = useState('26.1554');
  const [lon, setLon] = useState('91.6631');
  const [peopleCount, setPeopleCount] = useState(2);
  const [waterDepth, setWaterDepth] = useState('Chest');
  const [hasElderly, setHasElderly] = useState(false);
  const [hasInfants, setHasInfants] = useState(false);
  const [hasMedical, setHasMedical] = useState(false);
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedResult, setSubmittedResult] = useState(null);

  const dialogRef = useRef(null);
  const nameInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;

    const focusTimer = window.setTimeout(() => {
      if (nameInputRef.current) {
        nameInputRef.current.focus();
      } else if (dialogRef.current) {
        dialogRef.current.focus();
      }
    }, 0);

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, submittedResult]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setSubmitError('');
    try {
      const res = await onSubmitSOS({
        citizen_name: citizenName,
        phone,
        lat: parseFloat(lat),
        lon: parseFloat(lon),
        people_count: parseInt(peopleCount, 10),
        water_depth_level: waterDepth,
        has_elderly: hasElderly,
        has_infants: hasInfants,
        has_medical_emergency: hasMedical,
        notes: notes || undefined,
        is_simulated: true
      });
      setSubmittedResult(res);
      setCopiedCode(false);
    } catch (err) {
      const msg = err?.message;
      setSubmitError(
        msg && msg !== '[object Object]'
          ? msg
          : 'Could not submit request. Check that your name has at least 2 characters, phone has 8+ digits, and coordinates are valid.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleUseCurrentGPS = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLat(pos.coords.latitude.toFixed(4));
          setLon(pos.coords.longitude.toFixed(4));
        },
        () => {
          setLat('26.1554');
          setLon('91.6631');
        }
      );
    }
  };

  const inputClass =
    'w-full min-w-0 bg-surface border border-line rounded-control px-3 py-2 text-base sm:text-sm text-ink placeholder:text-ink-muted/70 focus:border-brand';

  return createPortal(
    <div
      className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs z-[2500] flex items-center justify-center p-2 sm:p-4 pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sos-modal-title"
        tabIndex={-1}
        className="bg-surface border border-line rounded-panel w-full max-w-[334px] sm:max-w-md shadow-surface overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[90vh] pointer-events-auto outline-none box-border"
      >
        {/* Header — reserved emergency red accent */}
        <div className="bg-emergency text-white px-4 sm:px-5 py-3.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertOctagon className="w-5 h-5 shrink-0" />
            <h3 id="sos-modal-title" className="font-bold text-base truncate">
              Emergency SOS Rescue Request
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SOS modal"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-control hover:bg-emergency-hover text-white transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-3.5 sm:p-5 overflow-y-auto overflow-x-hidden overscroll-contain flex-1 min-h-0 min-w-0 space-y-3.5 text-sm text-ink bg-surface">
          {submittedResult ? (
            <div className="text-center py-4 space-y-3">
              <div className="w-12 h-12 bg-[#ECFDF5] text-[#047857] rounded-panel flex items-center justify-center mx-auto border border-[#6EE7B7]">
                <LifeBuoy className="w-6 h-6" />
              </div>
              <h4 className="font-bold text-lg text-ink">SOS request recorded (demo)</h4>
              <p className="text-ink-muted text-xs sm:text-sm">
                Demo prototype. This does not contact real emergency services. In a real emergency, call{' '}
                <a href="tel:112" className="underline font-bold text-brand">112</a>.
              </p>
              <div className="bg-canvas p-3.5 rounded-panel border border-line text-left space-y-2 text-xs text-ink">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-line">
                  <div>
                    <div className="text-[11px] text-ink-muted">Reference code</div>
                    <div className="font-mono font-bold text-sm text-brand">
                      {submittedResult.reference_code || `#${submittedResult.id}`}
                    </div>
                  </div>
                  {submittedResult.reference_code && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(submittedResult.reference_code).catch(() => {});
                        setCopiedCode(true);
                      }}
                      className="px-2 py-1 rounded-control border border-line bg-surface hover:bg-subtle text-ink text-xs font-medium inline-flex items-center gap-1"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5 text-[#047857]" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                    </button>
                  )}
                </div>
                <div className="font-mono space-y-1">
                  <div>Urgency score (demo): <span className="text-emergency font-bold">{submittedResult.urgency_score}/100</span></div>
                  <div>Status: <span className="font-semibold">{submittedResult.status}</span></div>
                  <div>Water depth: <span>{submittedResult.water_depth_level}</span></div>
                </div>
              </div>
              <div className="flex flex-col gap-2 pt-1">
                {submittedResult.reference_code && onTrackRequest && (
                  <button
                    type="button"
                    onClick={() => {
                      const code = submittedResult.reference_code;
                      setSubmittedResult(null);
                      onTrackRequest(code);
                    }}
                    className="w-full min-h-[44px] py-2.5 bg-brand hover:bg-brand-hover text-white rounded-control font-semibold transition-colors"
                  >
                    Track my request
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedResult(null);
                    onClose();
                  }}
                  className="w-full min-h-[40px] py-2 bg-subtle hover:bg-line/60 text-ink rounded-control font-semibold border border-line transition-colors"
                >
                  Close window
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Mandatory Demo & 112 Notice */}
              <div className="p-3 rounded-panel bg-[#FFFBEB] border border-[#FCD34D] text-[#78350F] text-xs sm:text-sm leading-snug flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                <span>
                  Demo prototype. This does not contact real emergency services. In a real emergency, call{' '}
                  <a href="tel:112" className="underline font-bold text-[#78350F]">
                    112
                  </a>
                  .
                </span>
              </div>

              {submitError && (
                <div className="p-3 rounded-panel bg-emergency-soft border border-emergency-border text-emergency-ink text-sm">
                  {submitError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sos-citizen-name" className="font-semibold text-ink text-xs block mb-1">
                    Full name
                  </label>
                  <input
                    ref={nameInputRef}
                    id="sos-citizen-name"
                    name="citizen_name"
                    type="text"
                    autoComplete="name"
                    required
                    minLength={2}
                    placeholder="e.g. Ramen Boro"
                    value={citizenName}
                    onChange={(e) => setCitizenName(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="sos-phone" className="font-semibold text-ink text-xs block mb-1">
                    Phone number
                  </label>
                  <input
                    id="sos-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    required
                    minLength={8}
                    placeholder="+91-98640-XXXXX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              {/* GPS Coordinates */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="sos-lat" className="font-semibold text-ink text-xs">
                    GPS coordinates (lat / lon)
                  </label>
                  <button
                    type="button"
                    onClick={handleUseCurrentGPS}
                    className="text-xs text-brand hover:text-brand-hover font-medium flex items-center gap-1 shrink-0"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Auto-detect GPS</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    id="sos-lat"
                    name="lat"
                    type="number"
                    step="0.0001"
                    required
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                    placeholder="Latitude"
                    aria-label="Latitude"
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                  <input
                    id="sos-lon"
                    name="lon"
                    type="number"
                    step="0.0001"
                    required
                    value={lon}
                    onChange={(e) => setLon(e.target.value)}
                    placeholder="Longitude"
                    aria-label="Longitude"
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
              </div>

              {/* Water Depth & Group Size */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sos-water-depth" className="font-semibold text-ink text-xs block mb-1">
                    Water depth level
                  </label>
                  <select
                    id="sos-water-depth"
                    name="water_depth_level"
                    value={waterDepth}
                    onChange={(e) => setWaterDepth(e.target.value)}
                    className={inputClass}
                  >
                    <option value="Ankle">Ankle depth (~0.2 m)</option>
                    <option value="Knee">Knee depth (~0.5 m)</option>
                    <option value="Waist">Waist depth (~1.0 m)</option>
                    <option value="Chest">Chest depth (~1.4 m)</option>
                    <option value="Submerged">Submerged / on roof</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="sos-people-count" className="font-semibold text-ink text-xs block mb-1">
                    People trapped
                  </label>
                  <input
                    id="sos-people-count"
                    name="people_count"
                    type="number"
                    min="1"
                    max="50"
                    required
                    value={peopleCount}
                    onChange={(e) => setPeopleCount(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
              </div>

              {/* Vulnerabilities */}
              <div className="bg-canvas p-3 rounded-panel border border-line space-y-2">
                <span className="font-semibold text-ink text-xs block">Vulnerable individuals present</span>
                <div className="grid grid-cols-1 gap-2 text-sm text-ink">
                  <label htmlFor="sos-medical" className="flex items-center gap-2 cursor-pointer">
                    <input
                      id="sos-medical"
                      name="has_medical_emergency"
                      type="checkbox"
                      checked={hasMedical}
                      onChange={(e) => setHasMedical(e.target.checked)}
                      className="rounded accent-emergency w-4 h-4 shrink-0"
                    />
                    <span className="text-emergency-ink font-medium">Critical medical need (injury, oxygen, insulin)</span>
                  </label>

                  <label htmlFor="sos-infants" className="flex items-center gap-2 cursor-pointer">
                    <input
                      id="sos-infants"
                      name="has_infants"
                      type="checkbox"
                      checked={hasInfants}
                      onChange={(e) => setHasInfants(e.target.checked)}
                      className="rounded accent-emergency w-4 h-4 shrink-0"
                    />
                    <span>Infants or young children</span>
                  </label>

                  <label htmlFor="sos-elderly" className="flex items-center gap-2 cursor-pointer">
                    <input
                      id="sos-elderly"
                      name="has_elderly"
                      type="checkbox"
                      checked={hasElderly}
                      onChange={(e) => setHasElderly(e.target.checked)}
                      className="rounded accent-emergency w-4 h-4 shrink-0"
                    />
                    <span>Elderly persons with limited mobility</span>
                  </label>
                </div>
              </div>

              {/* Distress Notes */}
              <div>
                <label htmlFor="sos-notes" className="font-semibold text-ink text-xs block mb-1">
                  Landmarks or notes
                </label>
                <textarea
                  id="sos-notes"
                  name="notes"
                  rows="2"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Near Kaliram Baruah School, 1st floor terrace"
                  className={inputClass}
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] py-2.5 bg-emergency hover:bg-emergency-hover text-white font-semibold rounded-control transition-colors disabled:opacity-50 flex items-center justify-center gap-2 text-sm"
              >
                {loading ? (
                  <span>Submitting SOS request...</span>
                ) : (
                  <>
                    <AlertOctagon className="w-4 h-4 shrink-0" />
                    <span>Submit SOS request (demo)</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
