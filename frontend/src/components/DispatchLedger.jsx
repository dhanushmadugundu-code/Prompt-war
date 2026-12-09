import React, { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardList, Eye, Truck } from 'lucide-react';

const STATUS_BADGE = {
  DISPATCHED: 'bg-sky-950 text-sky-300 border-sky-700',
  IN_TRANSIT: 'bg-emerald-950 text-emerald-300 border-emerald-700',
  REROUTED: 'bg-amber-950 text-amber-300 border-amber-700',
  DELIVERED: 'bg-slate-800 text-slate-300 border-slate-600',
};

function formatCargoSummary(cargo = {}) {
  const parts = [];
  if (cargo.medicalKits) parts.push(`${cargo.medicalKits} Med`);
  if (cargo.potableWaterLiters) parts.push(`${cargo.potableWaterLiters}L H2O`);
  if (cargo.foodRations) parts.push(`${cargo.foodRations} Food`);
  if (cargo.traumaBloodUnits) parts.push(`${cargo.traumaBloodUnits} Blood`);
  if (cargo.portableGenerators) parts.push(`${cargo.portableGenerators} Gen`);
  return parts.join(' • ') || 'Standard Relief Kit';
}

export default function DispatchLedger({
  orders = [],
  highlightedOrderId,
  onFocusOrder,
  onMarkDelivered,
}) {
  const [statusFilter, setStatusFilter] = useState('ALL');

  const filtered = useMemo(() => {
    if (statusFilter === 'ALL') return orders;
    return orders.filter((o) => o.status === statusFilter);
  }, [orders, statusFilter]);

  return (
    <section
      aria-labelledby="ledger-heading"
      className="rounded-2xl border border-slate-800 bg-slate-900/90 shadow-lg overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3 bg-slate-900">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h2 id="ledger-heading" className="text-sm font-bold text-slate-100">
            Active Relief Orders &amp; Dispatch Manifest Ledger
          </h2>
          <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-300">
            {orders.length}
          </span>
        </div>

        <div
          role="group"
          aria-label="Filter relief orders by status"
          className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1"
        >
          {['ALL', 'IN_TRANSIT', 'REROUTED', 'DISPATCHED', 'DELIVERED'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              aria-pressed={statusFilter === st}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                statusFilter === st
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-400">
          <Truck className="mx-auto h-8 w-8 text-slate-600 mb-2" aria-hidden="true" />
          No relief orders in this status. Click{' '}
          <strong className="text-slate-200">Run Autonomous Disaster Simulation (Judge Demo)</strong>{' '}
          above to deploy the 4-agent fleet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
              <tr>
                <th scope="col" className="px-4 py-3">Order ID</th>
                <th scope="col" className="px-4 py-3">Origin Depot</th>
                <th scope="col" className="px-4 py-3">Destination Shelter</th>
                <th scope="col" className="px-4 py-3">Vehicle</th>
                <th scope="col" className="px-4 py-3">Cargo Breakdown</th>
                <th scope="col" className="px-4 py-3">Risk</th>
                <th scope="col" className="px-4 py-3">ETA</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-slate-200">
              {filtered.map((order) => {
                const isSelected = highlightedOrderId === order.orderId;
                const badgeClass =
                  STATUS_BADGE[order.status] || 'bg-slate-800 text-slate-300 border-slate-700';

                return (
                  <tr
                    key={order.orderId}
                    className={`transition-colors ${
                      isSelected ? 'bg-sky-950/35' : 'hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="px-4 py-3 font-mono font-bold text-sky-300 whitespace-nowrap">
                      {order.orderId}
                    </td>
                    <td className="px-4 py-3 max-w-[180px] truncate" title={order.depotName}>
                      {order.depotName}
                    </td>
                    <td className="px-4 py-3 max-w-[190px] truncate font-medium" title={order.shelterName}>
                      {order.shelterName}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-semibold text-white block">{order.vehicleCallsign}</span>
                      <span className="text-[11px] text-slate-400">{order.vehicleType}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-300 max-w-[220px]">
                      {formatCargoSummary(order.cargo)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`rounded-md px-2 py-0.5 font-mono font-bold ${
                          order.hazardRiskIndex <= 25
                            ? 'bg-emerald-950 text-emerald-300'
                            : 'bg-amber-950 text-amber-300'
                        }`}
                      >
                        {order.hazardRiskIndex}/100
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono">
                      {order.etaMinutes} min
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${badgeClass}`}
                      >
                        {order.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right space-x-1.5">
                      <button
                        type="button"
                        onClick={() => onFocusOrder?.(order.orderId)}
                        aria-label={`Highlight route for ${order.orderId}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                      >
                        <Eye className="h-3 w-3 text-sky-400" aria-hidden="true" />
                        Route
                      </button>

                      {order.status !== 'DELIVERED' && (
                        <button
                          type="button"
                          onClick={() => onMarkDelivered?.(order.orderId)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-600"
                        >
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Deliver
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
