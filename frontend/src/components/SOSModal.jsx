import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertOctagon, X, LifeBuoy, MapPin, ShieldAlert } from 'lucide-react';

export default function SOSModal({ isOpen, onClose, onSubmitSOS }) {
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
        is_simulated: false
      });
      setSubmittedResult(res);
    } catch (err) {
      setSubmitError(err?.message || 'Failed to submit SOS');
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
          // Default to central Guwahati if GPS denied
          setLat('26.1554');
          setLon('91.6631');
        }
      );
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-[2500] flex items-center justify-center p-2 sm:p-4 pointer-events-auto"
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
        className="bg-slate-900 opacity-100 border border-slate-700 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[90vh] pointer-events-auto outline-none"
      >
        {/* Modal Header */}
        <div className="bg-red-600 text-white px-4 sm:px-5 py-3.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertOctagon className="w-5 h-5 shrink-0" />
            <h3 id="sos-modal-title" className="font-bold text-sm sm:text-base truncate">
              Emergency SOS Rescue Request
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SOS modal"
            className="p-1.5 rounded-lg hover:bg-red-700 text-white transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain flex-1 min-h-0 space-y-3.5 text-xs text-slate-200 bg-slate-900">
          {submittedResult ? (
            <div className="text-center py-4 space-y-3">
              <div className="w-14 h-14 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center mx-auto border border-emerald-500/30">
                <LifeBuoy className="w-8 h-8" />
              </div>
              <h4 className="font-bold text-base text-white">Distress Call Registered</h4>
              <p className="text-slate-300 text-xs">
                Logged into the demo authority rescue queue (no real emergency dispatch).
              </p>
              <div className="bg-slate-800 p-3.5 rounded-xl border border-slate-700 text-left space-y-1.5 font-mono text-[11px]">
                <div>Request ID: <span className="text-white font-bold">#{submittedResult.id}</span></div>
                <div>Calculated Urgency: <span className="text-red-400 font-bold">{submittedResult.urgency_score}/100</span></div>
                <div>Status: <span className="text-amber-400 font-bold">{submittedResult.status}</span></div>
                <div>Water Level: <span className="text-cyan-400">{submittedResult.water_depth_level}</span></div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSubmittedResult(null);
                  onClose();
                }}
                className="mt-3 w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-medium transition"
              >
                Close Window
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Mandatory Demo & 112 Notice */}
              <div className="p-2.5 rounded-xl bg-amber-950/90 border border-amber-500/60 text-amber-100 text-[11px] leading-snug flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Demo prototype. This does not contact real emergency services. In a real emergency, call{' '}
                  <a href="tel:112" className="underline font-bold text-amber-200">
                    112
                  </a>
                  .
                </span>
              </div>

              {submitError && (
                <div className="p-2.5 rounded-xl bg-red-950 border border-red-500 text-red-200 text-xs">
                  {submitError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sos-citizen-name" className="font-semibold text-slate-200 block mb-1">
                    Full Name
                  </label>
                  <input
                    ref={nameInputRef}
                    id="sos-citizen-name"
                    name="citizen_name"
                    type="text"
                    required
                    minLength={2}
                    placeholder="e.g. Ramen Boro"
                    value={citizenName}
                    onChange={(e) => setCitizenName(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-600 rounded-lg p-2 text-white focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500"
                  />
                </div>

                <div>
                  <label htmlFor="sos-phone" className="font-semibold text-slate-200 block mb-1">
                    Phone Number
                  </label>
                  <input
                    id="sos-phone"
                    name="phone"
                    type="tel"
                    required
                    minLength={8}
                    placeholder="+91-98640-XXXXX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-600 rounded-lg p-2 text-white focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500"
                  />
                </div>
              </div>

              {/* GPS Coordinates */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="sos-lat" className="font-semibold text-slate-200">
                    GPS Coordinates (Lat / Lon)
                  </label>
                  <button
                    type="button"
                    onClick={handleUseCurrentGPS}
                    className="text-[11px] text-cyan-400 hover:text-cyan-300 font-medium flex items-center gap-1 shrink-0"
                  >
                    <MapPin className="w-3 h-3" />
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
                    className="w-full bg-slate-800 border border-slate-600 rounded-lg p-2 text-white font-mono focus:outline-none focus:ring-2 focus:ring-red-500"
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
                    className="w-full bg-slate-800 border border-slate-600 rounded-lg p-2 text-white font-mono focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
              </div>

              {/* Water Depth & Group Size */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sos-water-depth" className="font-semibold text-slate-200 block mb-1">
                    Water Depth Level
                  </label>
                  <select
                    id="sos-water-depth"
                    name="water_depth_level"
                    value={waterDepth}
                    onChange={(e) => setWaterDepth(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-600 rounded-lg p-2 text-white focus:outline-none focus:ring-2 focus:ring-red-500"
                  >
                    <option value="Ankle">Ankle Depth (~0.2m)</option>
                    <option value="Knee">Knee Depth (~0.5m)</option>
                    <option value="Waist">Waist Depth (~1.0m)</option>
                    <option value="Chest">Chest Depth (~1.4m)</option>
                    <option value="Submerged">Submerged / On Roof</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="sos-people-count" className="font-semibold text-slate-200 block mb-1">
                    People Trapped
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
                    className="w-full bg-slate-800 border border-slate-600 rounded-lg p-2 text-white font-mono focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
              </div>

              {/* Vulnerabilities */}
              <div className="bg-slate-800 p-3 rounded-xl border border-slate-700 space-y-2">
                <span className="font-semibold text-slate-200 block">Vulnerable Individuals Trapped:</span>
                <div className="grid grid-cols-1 gap-1.5 text-slate-200">
                  <label htmlFor="sos-medical" className="flex items-center gap-2 cursor-pointer">
                    <input
                      id="sos-medical"
                      name="has_medical_emergency"
                      type="checkbox"
                      checked={hasMedical}
                      onChange={(e) => setHasMedical(e.target.checked)}
                      className="rounded accent-red-600 w-4 h-4 shrink-0"
                    />
                    <span className="text-red-400 font-semibold">Critical Medical Emergency (Injury, Oxygen, Insulin)</span>
                  </label>

                  <label htmlFor="sos-infants" className="flex items-center gap-2 cursor-pointer">
                    <input
                      id="sos-infants"
                      name="has_infants"
                      type="checkbox"
                      checked={hasInfants}
                      onChange={(e) => setHasInfants(e.target.checked)}
                      className="rounded accent-red-600 w-4 h-4 shrink-0"
                    />
                    <span>Infants / Small Children Present</span>
                  </label>

                  <label htmlFor="sos-elderly" className="flex items-center gap-2 cursor-pointer">
                    <input
                      id="sos-elderly"
                      name="has_elderly"
                      type="checkbox"
                      checked={hasElderly}
                      onChange={(e) => setHasElderly(e.target.checked)}
                      className="rounded accent-red-600 w-4 h-4 shrink-0"
                    />
                    <span>Elderly Persons with Limited Mobility</span>
                  </label>
                </div>
              </div>

              {/* Distress Notes */}
              <div>
                <label htmlFor="sos-notes" className="font-semibold text-slate-200 block mb-1">
                  Additional Notes / Landmarks
                </label>
                <textarea
                  id="sos-notes"
                  name="notes"
                  rows="2"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Near Kaliram Baruah School, trapped on 1st floor terrace"
                  className="w-full bg-slate-800 border border-slate-600 rounded-lg p-2 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500"
                ></textarea>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] py-2.5 bg-red-600 hover:bg-red-500 text-white font-bold rounded-lg shadow-lg shadow-red-600/30 transition disabled:opacity-50 flex items-center justify-center gap-2 text-sm"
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
