import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CloudRain, Send, X } from 'lucide-react';
import { SOS_PRESET_LOCATIONS } from '../api.js';

export default function SosRequestForm({
  isOpen,
  weatherTelemetry,
  isSubmitting,
  onClose,
  onSubmitSos,
}) {
  const [name, setName] = useState(SOS_PRESET_LOCATIONS[0].name);
  const [lat, setLat] = useState(String(SOS_PRESET_LOCATIONS[0].lat));
  const [lng, setLng] = useState(String(SOS_PRESET_LOCATIONS[0].lng));
  const [disasterType, setDisasterType] = useState('Coastal Surge & Trauma Isolation');
  const [severity, setSeverity] = useState('CRITICAL');
  const [evacuees, setEvacuees] = useState('240');

  const [medicalKits, setMedicalKits] = useState('25');
  const [potableWaterLiters, setPotableWaterLiters] = useState('900');
  const [foodRations, setFoodRations] = useState('450');
  const [traumaBloodUnits, setTraumaBloodUnits] = useState('15');
  const [portableGenerators, setPortableGenerators] = useState('2');

  const [rainfallMmHr, setRainfallMmHr] = useState(
    String(weatherTelemetry?.rainfallMmHr ?? 94),
  );
  const [windSpeedKmh, setWindSpeedKmh] = useState(
    String(weatherTelemetry?.windSpeedKmh ?? 118),
  );
  const [maxFloodDepthMeters, setMaxFloodDepthMeters] = useState(
    String(weatherTelemetry?.maxFloodDepthMeters ?? 1.9),
  );

  const [error, setError] = useState('');
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    closeBtnRef.current?.focus();
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handlePresetChange = (e) => {
    const preset = SOS_PRESET_LOCATIONS.find((loc) => loc.id === e.target.value);
    if (preset) {
      setName(preset.name);
      setLat(String(preset.lat));
      setLng(String(preset.lng));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await onSubmitSos({
        name,
        lat: Number(lat),
        lng: Number(lng),
        disasterType,
        severity,
        evacuees: Number(evacuees),
        demand: {
          medicalKits: Number(medicalKits),
          potableWaterLiters: Number(potableWaterLiters),
          foodRations: Number(foodRations),
          traumaBloodUnits: Number(traumaBloodUnits),
          portableGenerators: Number(portableGenerators),
        },
        weatherTelemetry: {
          rainfallMmHr: Number(rainfallMmHr),
          windSpeedKmh: Number(windSpeedKmh),
          maxFloodDepthMeters: Number(maxFloodDepthMeters),
        },
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to inject SOS request.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/75"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sos-drawer-title"
        className="h-full w-full max-w-md border-l border-slate-800 bg-slate-900 text-slate-100 shadow-2xl flex flex-col"
      >
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950 px-5 py-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-red-400" aria-hidden="true" />
            <h2 id="sos-drawer-title" className="text-base font-bold text-white">
              Inject Crisis SOS &amp; Weather Telemetry
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close SOS injection drawer"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          <div>
            <label htmlFor="sos-preset" className="block text-xs font-semibold text-slate-300">
              SOS Zone Preset
            </label>
            <select
              id="sos-preset"
              onChange={handlePresetChange}
              defaultValue={SOS_PRESET_LOCATIONS[0].id}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              {SOS_PRESET_LOCATIONS.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sos-name" className="block text-xs font-semibold text-slate-300">
              Shelter / Hospital Name
            </label>
            <input
              id="sos-name"
              type="text"
              required
              minLength={3}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sos-lat" className="block text-xs font-semibold text-slate-300">
                Latitude
              </label>
              <input
                id="sos-lat"
                type="number"
                step="any"
                required
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label htmlFor="sos-lng" className="block text-xs font-semibold text-slate-300">
                Longitude
              </label>
              <input
                id="sos-lng"
                type="number"
                step="any"
                required
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sos-severity" className="block text-xs font-semibold text-slate-300">
                Urgency Severity
              </label>
              <select
                id="sos-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MODERATE">MODERATE</option>
              </select>
            </div>
            <div>
              <label htmlFor="sos-evacuees" className="block text-xs font-semibold text-slate-300">
                Affected Evacuees
              </label>
              <input
                id="sos-evacuees"
                type="number"
                min={10}
                value={evacuees}
                onChange={(e) => setEvacuees(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="sos-disaster" className="block text-xs font-semibold text-slate-300">
              Disaster Event Type
            </label>
            <input
              id="sos-disaster"
              type="text"
              required
              value={disasterType}
              onChange={(e) => setDisasterType(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>

          {/* Required Supplies */}
          <fieldset className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 space-y-2.5">
            <legend className="px-1 text-xs font-bold uppercase tracking-wider text-sky-400">
              Required Relief Supplies
            </legend>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="req-med" className="block text-[11px] text-slate-300">
                  Medical Kits
                </label>
                <input
                  id="req-med"
                  type="number"
                  min={0}
                  value={medicalKits}
                  onChange={(e) => setMedicalKits(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label htmlFor="req-water" className="block text-[11px] text-slate-300">
                  Water (Liters)
                </label>
                <input
                  id="req-water"
                  type="number"
                  min={0}
                  value={potableWaterLiters}
                  onChange={(e) => setPotableWaterLiters(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label htmlFor="req-food" className="block text-[11px] text-slate-300">
                  Food Rations
                </label>
                <input
                  id="req-food"
                  type="number"
                  min={0}
                  value={foodRations}
                  onChange={(e) => setFoodRations(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label htmlFor="req-blood" className="block text-[11px] text-slate-300">
                  Trauma Blood Units
                </label>
                <input
                  id="req-blood"
                  type="number"
                  min={0}
                  value={traumaBloodUnits}
                  onChange={(e) => setTraumaBloodUnits(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                />
              </div>
              <div className="col-span-2">
                <label htmlFor="req-gen" className="block text-[11px] text-slate-300">
                  Portable Generators
                </label>
                <input
                  id="req-gen"
                  type="number"
                  min={0}
                  value={portableGenerators}
                  onChange={(e) => setPortableGenerators(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                />
              </div>
            </div>
          </fieldset>

          {/* Weather Severity Sliders */}
          <fieldset className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 space-y-3">
            <legend className="px-1 text-xs font-bold uppercase tracking-wider text-amber-400 inline-flex items-center gap-1">
              <CloudRain className="h-3.5 w-3.5" aria-hidden="true" />
              Weather Severity Override
            </legend>

            <div>
              <label htmlFor="slider-rain" className="flex justify-between text-xs text-slate-300">
                <span>Rainfall Intensity</span>
                <span className="font-mono font-bold text-sky-300">{rainfallMmHr} mm/hr</span>
              </label>
              <input
                id="slider-rain"
                type="range"
                min={10}
                max={200}
                value={rainfallMmHr}
                onChange={(e) => setRainfallMmHr(e.target.value)}
                className="mt-1 w-full accent-sky-400"
              />
            </div>

            <div>
              <label htmlFor="slider-wind" className="flex justify-between text-xs text-slate-300">
                <span>Wind Speed</span>
                <span className="font-mono font-bold text-amber-300">{windSpeedKmh} km/h</span>
              </label>
              <input
                id="slider-wind"
                type="range"
                min={20}
                max={220}
                value={windSpeedKmh}
                onChange={(e) => setWindSpeedKmh(e.target.value)}
                className="mt-1 w-full accent-amber-400"
              />
            </div>

            <div>
              <label htmlFor="slider-flood" className="flex justify-between text-xs text-slate-300">
                <span>Flood Surge Depth</span>
                <span className="font-mono font-bold text-red-300">{maxFloodDepthMeters} m</span>
              </label>
              <input
                id="slider-flood"
                type="range"
                min={0.2}
                max={4.0}
                step={0.1}
                value={maxFloodDepthMeters}
                onChange={(e) => setMaxFloodDepthMeters(e.target.value)}
                className="mt-1 w-full accent-red-400"
              />
            </div>
          </fieldset>

          {error && (
            <p role="alert" className="rounded-xl border border-red-700 bg-red-950/70 p-3 text-xs text-red-200">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            {isSubmitting ? 'Dispatching 4-Agent Response...' : 'Dispatch Autonomous Relief'}
          </button>
        </form>
      </div>
    </div>
  );
}
