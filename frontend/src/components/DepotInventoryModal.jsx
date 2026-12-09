import React, { useEffect, useRef } from 'react';
import {
  MapPin,
  Package,
  ShieldAlert,
  Truck,
  Warehouse,
  X,
} from 'lucide-react';

const SKU_LABELS = {
  medicalKits: 'Trauma Medical Kits',
  potableWaterLiters: 'Potable Water (L)',
  foodRations: 'Ready-to-Eat Rations',
  traumaBloodUnits: 'Trauma Blood Units',
  portableGenerators: 'Portable Generators',
};

export default function DepotInventoryModal({ entity, onClose }) {
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (!entity) return undefined;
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
      : kind === 'shelter'
        ? data.name
        : data.callsign;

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
        className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 bg-slate-950 px-5 py-4">
          <div className="flex items-center gap-2.5">
            {kind === 'depot' ? (
              <Warehouse className="h-5 w-5 text-sky-400 shrink-0" aria-hidden="true" />
            ) : kind === 'shelter' ? (
              <ShieldAlert className="h-5 w-5 text-red-400 shrink-0" aria-hidden="true" />
            ) : (
              <Truck className="h-5 w-5 text-emerald-400 shrink-0" aria-hidden="true" />
            )}
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {kind === 'depot'
                  ? 'Regional Supply Depot'
                  : kind === 'shelter'
                    ? 'Emergency SOS Shelter / Hospital'
                    : 'GPS-Tracked Relief Unit'}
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
            <span className="rounded-lg bg-slate-800 px-2.5 py-1 font-semibold">
              Status: {data.status}
            </span>
            {kind === 'shelter' && (
              <span className="rounded-lg bg-red-950 border border-red-800 px-2.5 py-1 font-semibold text-red-200">
                {data.evacuees} Evacuees • {data.severity}
              </span>
            )}
            {kind === 'depot' && (
              <span className="rounded-lg bg-sky-950 border border-sky-800 px-2.5 py-1 font-semibold text-sky-200">
                Elevation +{data.elevationMeters}m
              </span>
            )}
          </div>

          {/* Depot Inventory View */}
          {kind === 'depot' && data.inventory && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Package className="h-4 w-4 text-sky-400" aria-hidden="true" />
                Live Depot SKU Stock Levels
              </h3>
              <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {Object.entries(SKU_LABELS).map(([key, label]) => (
                  <div
                    key={key}
                    className="rounded-xl border border-slate-800 bg-slate-950 p-3 flex items-center justify-between"
                  >
                    <dt className="text-xs text-slate-300">{label}</dt>
                    <dd className="text-sm font-extrabold text-sky-300 font-mono">
                      {data.inventory[key] ?? 0}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {/* Shelter Demand vs Fulfilled View */}
          {kind === 'shelter' && data.demand && (
            <div className="space-y-3">
              <p className="text-xs text-slate-300 bg-slate-950 border border-slate-800 rounded-xl p-3">
                <strong className="text-white">Incident:</strong> {data.disasterType} ({data.type})
              </p>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Unmet SOS Demand vs. Dispatched Coverage
              </h3>
              <div className="space-y-2">
                {Object.entries(SKU_LABELS).map(([key, label]) => {
                  const needed = data.demand[key] || 0;
                  const covered = data.fulfilled?.[key] || 0;
                  const pct = needed > 0 ? Math.min(100, Math.round((covered / needed) * 100)) : 100;
                  return (
                    <div
                      key={key}
                      className="rounded-xl border border-slate-800 bg-slate-950 p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">{label}</span>
                        <span className="font-mono font-bold text-slate-100">
                          {covered} / {needed} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            pct >= 100 ? 'bg-emerald-500' : 'bg-amber-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Vehicle Telemetry & Manifest View */}
          {kind === 'vehicle' && (
            <div className="space-y-3">
              <dl className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                  <dt className="text-slate-400">Vehicle Class</dt>
                  <dd className="mt-0.5 font-bold text-white">{data.type}</dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                  <dt className="text-slate-400">Terrain Rating</dt>
                  <dd className="mt-0.5 font-bold text-emerald-300">{data.terrainRating}</dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                  <dt className="text-slate-400">Operator / Driver</dt>
                  <dd className="mt-0.5 font-bold text-white">{data.driver}</dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                  <dt className="text-slate-400">Fuel / Battery Margin</dt>
                  <dd className="mt-0.5 font-bold text-sky-300">{data.fuelMarginPct}%</dd>
                </div>
              </dl>

              {order ? (
                <div className="rounded-xl border border-emerald-800 bg-emerald-950/30 p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-300 font-mono">
                      Manifest {order.orderId}
                    </span>
                    <span className="rounded-full bg-emerald-900 px-2 py-0.5 text-[10px] font-bold text-emerald-100">
                      {order.status} • ETA {order.etaMinutes}m
                    </span>
                  </div>
                  <p className="text-xs text-slate-200">
                    <strong>Route:</strong> {order.corridorName}
                  </p>
                  <p className="text-xs text-slate-300">{order.driverInstructions}</p>
                </div>
              ) : (
                <p className="text-xs text-slate-400 rounded-xl border border-slate-800 bg-slate-950 p-3">
                  Unit currently staged at home depot ready for immediate dispatch.
                </p>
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
