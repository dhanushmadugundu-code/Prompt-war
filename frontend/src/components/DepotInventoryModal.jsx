import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  MapPin,
  PackagePlus,
  ShieldAlert,
  Truck,
  Warehouse,
  X,
} from 'lucide-react';

const SKU_LABELS = {
  medicalKits: 'Medical Kits',
  waterLiters: 'Potable Water (L)',
  foodRations: 'Food Rations',
  bloodUnits: 'Blood Units',
  solarGenerators: 'Solar Generators',
  tarpaulins: 'Tarpaulins',
};

export default function DepotInventoryModal({
  entity,
  operatorSession,
  onRestockDepot,
  onRequireAuth,
  onClose,
}) {
  const closeBtnRef = useRef(null);
  const [restockForm, setRestockForm] = useState({
    medicalKits: 25,
    waterLiters: 500,
    foodRations: 300,
    bloodUnits: 15,
    solarGenerators: 2,
    tarpaulins: 40,
  });
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (!entity) return undefined;
    setFeedback('');
    closeBtnRef.current?.focus();
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [entity, onClose]);

  if (!entity) return null;

  const { kind, data, order } = entity;
  const title =
    kind === 'depot'
      ? data.name
      : kind === 'sos'
        ? data.locationName
        : data.callsign;

  const handleRestockSubmit = async (e) => {
    e.preventDefault();
    if (!operatorSession?.token) {
      onRequireAuth?.();
      return;
    }
    setSaving(true);
    setFeedback('');
    try {
      await onRestockDepot(data.depotId, restockForm);
      setFeedback('Depot inventory updated in MongoDB Atlas / operational store.');
    } catch (err) {
      setFeedback(err.message || 'Restock failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="entity-modal-title"
        className="w-full max-w-xl rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 bg-slate-950 px-5 py-4">
          <div className="flex items-center gap-2.5">
            {kind === 'depot' ? (
              <Warehouse className="h-5 w-5 text-sky-400 shrink-0" aria-hidden="true" />
            ) : kind === 'sos' ? (
              <ShieldAlert className="h-5 w-5 text-red-400 shrink-0" aria-hidden="true" />
            ) : (
              <Truck className="h-5 w-5 text-emerald-400 shrink-0" aria-hidden="true" />
            )}
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {kind === 'depot'
                  ? 'Regional Depot Inventory Manager'
                  : kind === 'sos'
                    ? `SOS Ticket ${data.sosId}`
                    : `Vehicle Telemetry • ${data.vehicleId}`}
              </span>
              <h2 id="entity-modal-title" className="text-base font-bold text-white">
                {title}
              </h2>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close inspection dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1">
              <MapPin className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
              {Number(data.lat).toFixed(4)}, {Number(data.lng).toFixed(4)}
            </span>
            {kind === 'depot' && (
              <span className="rounded-lg bg-sky-950 border border-sky-800 px-2.5 py-1 font-semibold text-sky-200">
                Region: {data.region} • Low Stock ≤ {data.lowStockThreshold ?? 20}
              </span>
            )}
            {kind === 'sos' && (
              <span className="rounded-lg bg-red-950 border border-red-800 px-2.5 py-1 font-semibold text-red-200">
                {data.affectedPeople} People • {data.urgency} • {data.status}
              </span>
            )}
            {kind === 'vehicle' && (
              <span className="rounded-lg bg-emerald-950 border border-emerald-800 px-2.5 py-1 font-semibold text-emerald-200">
                {data.status} • {data.vehicleType}
              </span>
            )}
          </div>

          {/* Depot Inventory + Restock Form */}
          {kind === 'depot' && (
            <>
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {Object.entries(SKU_LABELS).map(([key, label]) => {
                  const qty = data.inventory?.[key] ?? 0;
                  const low = qty <= (data.lowStockThreshold ?? 20);
                  return (
                    <div
                      key={key}
                      className={`rounded-xl border p-3 ${
                        low
                          ? 'border-amber-600/80 bg-amber-950/30'
                          : 'border-slate-800 bg-slate-950'
                      }`}
                    >
                      <dt className="text-[11px] text-slate-300 flex items-center justify-between gap-1">
                        <span>{label}</span>
                        {low && (
                          <AlertTriangle
                            className="h-3.5 w-3.5 text-amber-400 shrink-0"
                            aria-label="Low stock warning"
                          />
                        )}
                      </dt>
                      <dd className="mt-1 text-base font-extrabold font-mono text-white">
                        {qty}
                      </dd>
                    </div>
                  );
                })}
              </dl>

              <form
                onSubmit={handleRestockSubmit}
                className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-3"
              >
                <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                  <PackagePlus className="h-4 w-4" aria-hidden="true" />
                  Add / Restock Depot Supplies
                </h3>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {Object.entries(SKU_LABELS).map(([key, label]) => (
                    <div key={key}>
                      <label
                        htmlFor={`restock-${key}`}
                        className="block text-[10px] text-slate-400"
                      >
                        + {label}
                      </label>
                      <input
                        id={`restock-${key}`}
                        type="number"
                        min={0}
                        value={restockForm[key]}
                        onChange={(e) =>
                          setRestockForm((p) => ({
                            ...p,
                            [key]: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                  ))}
                </div>

                {feedback && (
                  <p className="text-xs font-semibold text-emerald-300" role="status">
                    {feedback}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-60"
                >
                  {saving
                    ? 'Saving Restock...'
                    : operatorSession?.token
                      ? 'Commit Restock to Database'
                      : 'Sign In as Operator to Restock'}
                </button>
              </form>
            </>
          )}

          {/* SOS Demand Fulfillment */}
          {kind === 'sos' && (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-300 bg-slate-950 border border-slate-800 rounded-xl p-3">
                Reporter: <strong className="text-white">{data.reporterName}</strong> ({data.reporterPhone}) • Disaster:{' '}
                <strong className="text-red-300">{data.disasterType}</strong>
              </p>
              {Object.entries(SKU_LABELS).map(([key, label]) => {
                const req = data.requestedSupplies?.[key] || 0;
                const ful = data.fulfilledSupplies?.[key] || 0;
                const pct = req > 0 ? Math.min(100, Math.round((ful / req) * 100)) : 100;
                return (
                  <div key={key} className="rounded-xl border border-slate-800 bg-slate-950 p-2.5">
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-300">{label}</span>
                      <span className="font-mono font-bold text-white">
                        {ful} / {req} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full ${pct >= 100 ? 'bg-emerald-500' : 'bg-amber-500'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Vehicle Live Telemetry */}
          {kind === 'vehicle' && (
            <div className="space-y-3">
              <dl className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                  <dt className="text-slate-400">Driver</dt>
                  <dd className="font-bold text-white mt-0.5">{data.driverName}</dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                  <dt className="text-slate-400">Payload Cap / Terrain</dt>
                  <dd className="font-bold text-emerald-300 mt-0.5">
                    {data.payloadCapacityKg} kg • {data.terrainRating}
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                  <dt className="text-slate-400">Speed / Heading</dt>
                  <dd className="font-bold text-sky-300 mt-0.5">
                    {data.speedKmh} km/h • {data.heading}°
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                  <dt className="text-slate-400">Fuel / Battery</dt>
                  <dd className="font-bold text-white mt-0.5">{data.fuelPercent}%</dd>
                </div>
              </dl>

              {order && (
                <div className="rounded-xl border border-emerald-800 bg-emerald-950/30 p-3 text-xs space-y-1">
                  <p className="font-mono font-bold text-emerald-300">
                    Active Order: {order.orderId} ({order.status})
                  </p>
                  <p className="text-slate-200">
                    Corridor: {order.routeGeometry?.corridorName} • ETA {order.etaMinutes}m
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="border-t border-slate-800 bg-slate-950 px-5 py-3 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
