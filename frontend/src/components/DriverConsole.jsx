import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Navigation,
  Radio,
  Truck,
} from 'lucide-react';
import { api } from '../api.js';

export default function DriverConsole({ state, onStateUpdate }) {
  const vehicles = state?.vehicles || [];
  const orders = state?.orders || [];

  const [selectedVehicleId, setSelectedVehicleId] = useState(vehicles[0]?.vehicleId || '');
  const selectedVehicle =
    vehicles.find((v) => v.vehicleId === selectedVehicleId) || vehicles[0] || null;

  const activeOrder =
    orders.find(
      (o) =>
        o.vehicleId === selectedVehicle?.vehicleId &&
        o.status !== 'DELIVERED' &&
        o.status !== 'PENDING_APPROVAL',
    ) ||
    orders.find((o) => o.vehicleId === selectedVehicle?.vehicleId && o.status !== 'DELIVERED') ||
    null;

  const [lat, setLat] = useState(String(selectedVehicle?.lat ?? 28.015));
  const [lng, setLng] = useState(String(selectedVehicle?.lng ?? -82.395));
  const [speedKmh, setSpeedKmh] = useState(String(selectedVehicle?.speedKmh ?? 54));
  const [fuelPercent, setFuelPercent] = useState(String(selectedVehicle?.fuelPercent ?? 85));
  const [autoStreaming, setAutoStreaming] = useState(false);

  const [hazardTitle, setHazardTitle] = useState('Flooded Intersection / Washout Ahead');
  const [hazardType, setHazardType] = useState('FLOODED_ROAD');
  const [otpInput, setOtpInput] = useState('');
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (selectedVehicle) {
      setLat(String(selectedVehicle.lat));
      setLng(String(selectedVehicle.lng));
      setSpeedKmh(String(selectedVehicle.speedKmh));
      setFuelPercent(String(selectedVehicle.fuelPercent));
    }
  }, [selectedVehicle?.vehicleId]);

  useEffect(() => {
    if (!autoStreaming || !selectedVehicle) return undefined;
    const waypoints = activeOrder?.routeGeometry?.waypoints || [];
    let idx = 1;

    const timer = window.setInterval(async () => {
      try {
        let nextLat = Number(lat) - 0.006;
        let nextLng = Number(lng) - 0.006;
        if (waypoints.length > 1) {
          const pt = waypoints[idx % waypoints.length];
          nextLat = pt[0];
          nextLng = pt[1];
          idx += 1;
        }
        setLat(nextLat.toFixed(5));
        setLng(nextLng.toFixed(5));
        const res = await api.streamVehicleTelemetry(selectedVehicle.vehicleId, {
          lat: nextLat,
          lng: nextLng,
          speedKmh: Number(speedKmh) || 55,
          fuelPercent: Math.max(15, (Number(fuelPercent) || 85) - 1),
          heading: 210,
          status: activeOrder ? 'EN_ROUTE' : selectedVehicle.status,
        });
        await onStateUpdate?.(res.state);
      } catch {
        setAutoStreaming(false);
      }
    }, 2000);

    return () => window.clearInterval(timer);
  }, [autoStreaming, selectedVehicle?.vehicleId, activeOrder?.orderId]);

  const handleSendTelemetry = async (e) => {
    e.preventDefault();
    if (!selectedVehicle) return;
    setErrorMsg('');
    setFeedback('');
    try {
      const res = await api.streamVehicleTelemetry(selectedVehicle.vehicleId, {
        lat: Number(lat),
        lng: Number(lng),
        speedKmh: Number(speedKmh),
        fuelPercent: Number(fuelPercent),
        heading: 210,
      });
      await onStateUpdate?.(res.state);
      setFeedback(`Telemetry ping saved for ${selectedVehicle.callsign}.`);
    } catch (err) {
      setErrorMsg(err.message || 'Telemetry ping failed.');
    }
  };

  const handleReportHazard = async (e) => {
    e.preventDefault();
    if (!selectedVehicle) return;
    setErrorMsg('');
    setFeedback('');
    try {
      const res = await api.reportHazard({
        title: hazardTitle,
        type: hazardType,
        severity: 'CRITICAL',
        lat: Number(lat),
        lng: Number(lng),
        reportedBy: `${selectedVehicle.callsign} (${selectedVehicle.driverName})`,
      });
      await onStateUpdate?.(res.state);
      setFeedback(
        `Hazard reported (${res.hazard.hazardId}). ${res.reroutedOrders?.length || 0} active route(s) automatically recalculated via OSRM!`,
      );
    } catch (err) {
      setErrorMsg(err.message || 'Could not report hazard.');
    }
  };

  const handleCompleteDelivery = async (e) => {
    e.preventDefault();
    if (!activeOrder) return;
    setErrorMsg('');
    setFeedback('');
    try {
      const res = await api.completeOrder(activeOrder.orderId, {
        deliveryOtp: otpInput.trim(),
      });
      setAutoStreaming(false);
      setOtpInput('');
      await onStateUpdate?.(res.state);
      setFeedback(
        `Order ${activeOrder.orderId} marked DELIVERED! Vehicle ${selectedVehicle.callsign} returned to AVAILABLE pool.`,
      );
    } catch (err) {
      setErrorMsg(err.message || 'Delivery OTP verification failed.');
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Vehicle Selection, Assigned Order & GPS Stream */}
      <section
        aria-labelledby="driver-console-heading"
        className="lg:col-span-6 rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4 shadow-lg"
      >
        <div className="flex items-center gap-2.5">
          <Truck className="h-6 w-6 text-emerald-400" aria-hidden="true" />
          <div>
            <h2 id="driver-console-heading" className="text-lg font-bold text-white">
              Field Driver Telemetry &amp; GPS Stream
            </h2>
            <p className="text-xs text-slate-400">
              Select assigned callsign to stream live coordinates onto the Command Center map
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="driver-vehicle" className="block text-xs font-semibold text-slate-300">
            Assigned Vehicle Callsign
          </label>
          <select
            id="driver-vehicle"
            value={selectedVehicle?.vehicleId || ''}
            onChange={(e) => {
              setAutoStreaming(false);
              setSelectedVehicleId(e.target.value);
            }}
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-bold text-white"
          >
            {vehicles.map((v) => (
              <option key={v.vehicleId} value={v.vehicleId}>
                {v.callsign} — {v.vehicleType} ({v.status})
              </option>
            ))}
          </select>
        </div>

        {activeOrder ? (
          <div className="rounded-xl border border-emerald-800 bg-emerald-950/30 p-3.5 text-xs space-y-2">
            <div className="flex justify-between font-bold">
              <span className="font-mono text-emerald-300">Order {activeOrder.orderId}</span>
              <span className="rounded bg-emerald-900 px-2 py-0.5 text-[10px] text-white">
                {activeOrder.status}
              </span>
            </div>
            <p className="text-slate-100 font-semibold">
              Destination: {activeOrder.locationName}
            </p>
            <p className="text-slate-300">
              Corridor: {activeOrder.routeGeometry?.corridorName} ({activeOrder.distanceKm} km, ETA{' '}
              {activeOrder.etaMinutes} min)
            </p>
            {Array.isArray(activeOrder.routeGeometry?.instructions) && (
              <details className="text-slate-300">
                <summary className="cursor-pointer font-semibold text-sky-300">
                  Turn-by-Turn OSRM Instructions ({activeOrder.routeGeometry.instructions.length})
                </summary>
                <ol className="mt-1.5 list-decimal pl-4 space-y-1">
                  {activeOrder.routeGeometry.instructions.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </details>
            )}
          </div>
        ) : (
          <p className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-xs text-slate-400">
            No dispatched order currently assigned to {selectedVehicle?.callsign}. Run AI Dispatch &amp; Approve an order in Command Center, or test GPS streaming below.
          </p>
        )}

        <form onSubmit={handleSendTelemetry} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="drv-lat" className="block text-xs font-semibold text-slate-300">
                Current Latitude
              </label>
              <input
                id="drv-lat"
                type="number"
                step="any"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white font-mono"
              />
            </div>
            <div>
              <label htmlFor="drv-lng" className="block text-xs font-semibold text-slate-300">
                Current Longitude
              </label>
              <input
                id="drv-lng"
                type="number"
                step="any"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white font-mono"
              />
            </div>
            <div>
              <label htmlFor="drv-speed" className="block text-xs font-semibold text-slate-300">
                Speed (km/h)
              </label>
              <input
                id="drv-speed"
                type="number"
                min={0}
                max={180}
                value={speedKmh}
                onChange={(e) => setSpeedKmh(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label htmlFor="drv-fuel" className="block text-xs font-semibold text-slate-300">
                Fuel / Battery (%)
              </label>
              <input
                id="drv-fuel"
                type="number"
                min={0}
                max={100}
                value={fuelPercent}
                onChange={(e) => setFuelPercent(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-sky-500"
            >
              <Navigation className="h-4 w-4" aria-hidden="true" />
              Send GPS Ping
            </button>
            <button
              type="button"
              onClick={() => setAutoStreaming((v) => !v)}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold ${
                autoStreaming
                  ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  : 'border border-emerald-700 bg-emerald-950 text-emerald-200 hover:bg-emerald-900'
              }`}
            >
              <Radio className="h-4 w-4" aria-hidden="true" />
              {autoStreaming ? 'Stop Live Stream' : 'Auto-Stream Along Route'}
            </button>
          </div>
        </form>
      </section>

      {/* Right: Field Road Blockage Reporter + 4-Digit OTP Delivery Completion */}
      <div className="lg:col-span-6 space-y-5">
        <section
          aria-labelledby="field-hazard-heading"
          className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3 shadow-lg"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-400" aria-hidden="true" />
            <h2 id="field-hazard-heading" className="text-base font-bold text-white">
              Report Field Road Blockage
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Submits an active HazardZone at your current GPS position and triggers OSRM rerouting on affected convoys.
          </p>

          <form onSubmit={handleReportHazard} className="space-y-3">
            <div>
              <label htmlFor="haz-title" className="block text-xs font-semibold text-slate-300">
                Hazard Description
              </label>
              <input
                id="haz-title"
                type="text"
                required
                value={hazardTitle}
                onChange={(e) => setHazardTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label htmlFor="haz-type" className="block text-xs font-semibold text-slate-300">
                Hazard Type
              </label>
              <select
                id="haz-type"
                value={hazardType}
                onChange={(e) => setHazardType(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="FLOODED_ROAD">FLOODED_ROAD</option>
                <option value="BRIDGE_COLLAPSE">BRIDGE_COLLAPSE</option>
                <option value="STORM_SURGE">STORM_SURGE</option>
                <option value="LANDSLIDE">LANDSLIDE</option>
              </select>
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-500"
            >
              Broadcast Hazard &amp; Recalculate Routes
            </button>
          </form>
        </section>

        <section
          aria-labelledby="otp-complete-heading"
          className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3 shadow-lg"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-emerald-400" aria-hidden="true" />
            <h2 id="otp-complete-heading" className="text-base font-bold text-white">
              Complete Delivery with 4-Digit OTP
            </h2>
          </div>

          {!activeOrder || activeOrder.status === 'PENDING_APPROVAL' ? (
            <p className="text-xs text-slate-400">
              Approve an active dispatch order for {selectedVehicle?.callsign} in Command Center to enable OTP handoff verification.
            </p>
          ) : (
            <form onSubmit={handleCompleteDelivery} className="space-y-3">
              <p className="text-xs text-slate-300">
                Confirming handoff for <strong className="font-mono text-white">{activeOrder.orderId}</strong>{' '}
                (Testing hint — active manifest OTP:{' '}
                <code className="font-mono text-emerald-300">{activeOrder.deliveryOtp}</code>)
              </p>
              <div>
                <label htmlFor="drv-otp" className="block text-xs font-semibold text-slate-300">
                  4-Digit Delivery OTP
                </label>
                <input
                  id="drv-otp"
                  type="text"
                  required
                  maxLength={6}
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  placeholder="Enter 4-digit OTP"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono tracking-widest text-white"
                />
              </div>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Verify OTP &amp; Complete Delivery
              </button>
            </form>
          )}
        </section>

        {feedback && (
          <p
            role="status"
            className="rounded-xl border border-emerald-700 bg-emerald-950/60 p-3 text-xs font-semibold text-emerald-200"
          >
            {feedback}
          </p>
        )}
        {errorMsg && (
          <p
            role="alert"
            className="rounded-xl border border-red-700 bg-red-950/60 p-3 text-xs font-semibold text-red-200"
          >
            {errorMsg}
          </p>
        )}
      </div>
    </div>
  );
}
