import React, { useState } from 'react';
import {
  CheckCircle2,
  LocateFixed,
  Search,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../api.js';

export default function CitizenSosPortal({ onSosSubmitted }) {
  const [reporterName, setReporterName] = useState('');
  const [reporterPhone, setReporterPhone] = useState('');
  const [locationName, setLocationName] = useState('');
  const [lat, setLat] = useState('27.965');
  const [lng, setLng] = useState('-82.785');
  const [disasterType, setDisasterType] = useState('FLOOD');
  const [urgency, setUrgency] = useState('CRITICAL');
  const [affectedPeople, setAffectedPeople] = useState('45');

  const [medicalKits, setMedicalKits] = useState('15');
  const [waterLiters, setWaterLiters] = useState('400');
  const [foodRations, setFoodRations] = useState('150');
  const [bloodUnits, setBloodUnits] = useState('5');
  const [solarGenerators, setSolarGenerators] = useState('1');
  const [tarpaulins, setTarpaulins] = useState('20');

  const [geoStatus, setGeoStatus] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdSos, setCreatedSos] = useState(null);

  const [lookupId, setLookupId] = useState('');
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupError, setLookupError] = useState('');

  const handleAutoLocate = () => {
    if (!navigator.geolocation) {
      setGeoStatus('Browser GPS unavailable; enter coordinates manually.');
      return;
    }
    setGeoStatus('Acquiring GPS lock...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(5));
        setLng(pos.coords.longitude.toFixed(5));
        setGeoStatus('GPS lock acquired.');
      },
      () => {
        setGeoStatus('GPS permission denied; using manual coordinates.');
      },
      { timeout: 5000 },
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await api.submitSos({
        reporterName: reporterName || 'Citizen Reporter',
        reporterPhone: reporterPhone || '+1-813-555-0199',
        locationName,
        lat: Number(lat),
        lng: Number(lng),
        disasterType,
        urgency,
        affectedPeople: Number(affectedPeople),
        requestedSupplies: {
          medicalKits: Number(medicalKits),
          waterLiters: Number(waterLiters),
          foodRations: Number(foodRations),
          bloodUnits: Number(bloodUnits),
          solarGenerators: Number(solarGenerators),
          tarpaulins: Number(tarpaulins),
        },
      });
      setCreatedSos(res.sosRequest);
      setLookupId(res.sosRequest.sosId);
      setLookupResult({ sosRequest: res.sosRequest, assignedOrders: [] });
      await onSosSubmitted?.(res.state);
    } catch (err) {
      setError(err.message || 'Unable to submit SOS request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = async (e) => {
    e.preventDefault();
    if (!lookupId.trim()) return;
    setLookupError('');
    try {
      const res = await api.lookupSos(lookupId.trim());
      setLookupResult(res);
    } catch (err) {
      setLookupResult(null);
      setLookupError(err.message || 'Ticket not found.');
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Citizen SOS Intake Form */}
      <section
        aria-labelledby="citizen-sos-heading"
        className="lg:col-span-7 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 shadow-lg"
      >
        <div className="flex items-center gap-2.5 mb-4">
          <ShieldAlert className="h-6 w-6 text-red-400" aria-hidden="true" />
          <div>
            <h2 id="citizen-sos-heading" className="text-lg font-bold text-white">
              Public Citizen Emergency SOS Portal
            </h2>
            <p className="text-xs text-slate-400">
              Submit verified coordinates and urgent supply needs directly to Command Operations
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="cit-name" className="block text-xs font-semibold text-slate-300">
                Your Name / Coordinator
              </label>
              <input
                id="cit-name"
                type="text"
                required
                value={reporterName}
                onChange={(e) => setReporterName(e.target.value)}
                placeholder="e.g., Maria Alvarez"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label htmlFor="cit-phone" className="block text-xs font-semibold text-slate-300">
                Contact Phone
              </label>
              <input
                id="cit-phone"
                type="tel"
                value={reporterPhone}
                onChange={(e) => setReporterPhone(e.target.value)}
                placeholder="+1-813-555-0142"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cit-loc" className="block text-xs font-semibold text-slate-300">
              Shelter / Street / Landmark Name
            </label>
            <input
              id="cit-loc"
              type="text"
              required
              minLength={3}
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              placeholder="e.g., Clearwater Elementary Gym"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 items-end">
            <div>
              <label htmlFor="cit-lat" className="block text-xs font-semibold text-slate-300">
                Latitude
              </label>
              <input
                id="cit-lat"
                type="number"
                step="any"
                required
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label htmlFor="cit-lng" className="block text-xs font-semibold text-slate-300">
                Longitude
              </label>
              <input
                id="cit-lng"
                type="number"
                step="any"
                required
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <button
              type="button"
              onClick={handleAutoLocate}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-700 bg-sky-950 px-3 py-2.5 text-xs font-bold text-sky-200 hover:bg-sky-900"
            >
              <LocateFixed className="h-4 w-4" aria-hidden="true" />
              Auto-Locate GPS
            </button>
          </div>
          {geoStatus && (
            <p className="text-xs text-sky-300" role="status">
              {geoStatus}
            </p>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="cit-type" className="block text-xs font-semibold text-slate-300">
                Disaster Type
              </label>
              <select
                id="cit-type"
                value={disasterType}
                onChange={(e) => setDisasterType(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="FLOOD">FLOOD</option>
                <option value="CYCLONE">CYCLONE</option>
                <option value="LANDSLIDE">LANDSLIDE</option>
                <option value="EARTHQUAKE">EARTHQUAKE</option>
                <option value="MEDICAL_EMERGENCY">MEDICAL_EMERGENCY</option>
              </select>
            </div>
            <div>
              <label htmlFor="cit-urgency" className="block text-xs font-semibold text-slate-300">
                Urgency Level
              </label>
              <select
                id="cit-urgency"
                value={urgency}
                onChange={(e) => setUrgency(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MODERATE">MODERATE</option>
              </select>
            </div>
            <div>
              <label htmlFor="cit-people" className="block text-xs font-semibold text-slate-300">
                Affected Headcount
              </label>
              <input
                id="cit-people"
                type="number"
                min={1}
                required
                value={affectedPeople}
                onChange={(e) => setAffectedPeople(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <fieldset className="rounded-xl border border-slate-800 bg-slate-950 p-3.5">
            <legend className="px-1 text-xs font-bold uppercase tracking-wider text-sky-400">
              Needed Emergency Supplies
            </legend>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 mt-1">
              {[
                ['cit-med', 'Medical Kits', medicalKits, setMedicalKits],
                ['cit-water', 'Water (Liters)', waterLiters, setWaterLiters],
                ['cit-food', 'Food Rations', foodRations, setFoodRations],
                ['cit-blood', 'Blood Units', bloodUnits, setBloodUnits],
                ['cit-gen', 'Solar Generators', solarGenerators, setSolarGenerators],
                ['cit-tarp', 'Tarpaulins', tarpaulins, setTarpaulins],
              ].map(([id, label, val, setter]) => (
                <div key={id}>
                  <label htmlFor={id} className="block text-[11px] text-slate-300">
                    {label}
                  </label>
                  <input
                    id={id}
                    type="number"
                    min={0}
                    value={val}
                    onChange={(e) => setter(e.target.value)}
                    className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
              ))}
            </div>
          </fieldset>

          {error && (
            <p role="alert" className="rounded-xl border border-red-700 bg-red-950/70 p-3 text-xs text-red-200">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3 text-sm font-extrabold text-white hover:bg-red-500 disabled:opacity-60"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'Transmitting SOS...' : 'Submit Emergency SOS Request'}
          </button>
        </form>

        {createdSos && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-emerald-700 bg-emerald-950/50 p-4 flex items-start gap-2.5"
          >
            <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-xs text-emerald-100">
              <p className="font-bold text-sm">
                SOS Registered: <span className="font-mono">{createdSos.sosId}</span>
              </p>
              <p className="mt-0.5">
                Command Center received your emergency coordinates. Use the ticket tracker on the right to monitor dispatch &amp; ETA.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Live SOS Tracking Lookup */}
      <section
        aria-labelledby="sos-tracker-heading"
        className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 shadow-lg space-y-4"
      >
        <div className="flex items-center gap-2">
          <Search className="h-5 w-5 text-sky-400" aria-hidden="true" />
          <h2 id="sos-tracker-heading" className="text-base font-bold text-white">
            Live SOS Ticket Tracker
          </h2>
        </div>

        <form onSubmit={handleLookup} className="flex gap-2">
          <label htmlFor="sos-lookup-input" className="sr-only">
            SOS Ticket ID
          </label>
          <input
            id="sos-lookup-input"
            type="text"
            value={lookupId}
            onChange={(e) => setLookupId(e.target.value)}
            placeholder="Enter SOS ID (e.g., SOS-123456)"
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white font-mono"
          />
          <button
            type="submit"
            className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-500"
          >
            Track
          </button>
        </form>

        {lookupError && (
          <p role="alert" className="text-xs text-red-300">
            {lookupError}
          </p>
        )}

        {lookupResult?.sosRequest && (
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-mono font-bold text-sky-300">
                {lookupResult.sosRequest.sosId}
              </span>
              <span className="rounded-full bg-emerald-950 border border-emerald-700 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                {lookupResult.sosRequest.status}
              </span>
            </div>
            <p className="text-sm font-bold text-white">
              {lookupResult.sosRequest.locationName}
            </p>
            <p className="text-slate-400">
              {lookupResult.sosRequest.disasterType} • {lookupResult.sosRequest.affectedPeople} people •{' '}
              {lookupResult.sosRequest.urgency}
            </p>

            {(lookupResult.assignedOrders || []).length === 0 ? (
              <p className="rounded-lg border border-slate-800 bg-slate-900 p-3 text-slate-300">
                Queued for Command Center AI Dispatch &amp; Operator Approval.
              </p>
            ) : (
              <div className="space-y-2">
                <p className="font-bold text-emerald-300">Assigned Relief Convoys:</p>
                {lookupResult.assignedOrders.map((o) => (
                  <div
                    key={o.orderId}
                    className="rounded-lg border border-slate-800 bg-slate-900 p-3 space-y-1"
                  >
                    <div className="flex justify-between font-bold">
                      <span className="font-mono text-sky-300">{o.orderId}</span>
                      <span className="text-emerald-300">{o.status}</span>
                    </div>
                    <p className="text-slate-200">
                      Unit: {o.vehicleCallsign} • ETA: {o.etaMinutes} min ({o.distanceKm} km)
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
