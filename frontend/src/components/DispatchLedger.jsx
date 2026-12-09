import React, { useMemo, useState } from 'react';
import { ClipboardList, Eye, KeyRound, RefreshCw, Truck } from 'lucide-react';

const STATUS_BADGE = {
  PENDING_APPROVAL: 'bg-purple-950 text-purple-300 border-purple-700',
  DISPATCHED: 'bg-sky-950 text-sky-300 border-sky-700',
  IN_TRANSIT: 'bg-emerald-950 text-emerald-300 border-emerald-700',
  REROUTED: 'bg-amber-950 text-amber-300 border-amber-700',
  DELIVERED: 'bg-slate-800 text-slate-300 border-slate-600',
};

function formatCargoSummary(cargo = {}) {
  const parts = [];
  if (cargo.medicalKits) parts.push(`${cargo.medicalKits} Med`);
  if (cargo.waterLiters) parts.push(`${cargo.waterLiters}L H2O`);
  if (cargo.foodRations) parts.push(`${cargo.foodRations} Food`);
  if (cargo.bloodUnits) parts.push(`${cargo.bloodUnits} Blood`);
  if (cargo.solarGenerators) parts.push(`${cargo.solarGenerators} Gen`);
  if (cargo.tarpaulins) parts.push(`${cargo.tarpaulins} Tarp`);
  return parts.join(' • ') || 'Relief Kit';
}

export default function DispatchLedger({
  orders = [],
  highlightedOrderId,
  operatorAuthenticated,
  onFocusOrder,
  onRecalculateOrder,
}) {
  const [statusFilter, setStatusFilter] = useState('ALL');

  const filtered = useMemo(() => {
    if (statusFilter === 'ALL') return orders;
    if (statusFilter === 'SANDBOX') return orders.filter((o) => o.isSimulation);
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
            Active Relief Orders &amp; Dispatch Audit Ledger
          </h2>
          <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-300">
            {orders.length}
          </span>
        </div>

        <div
          role="group"
          aria-label="Filter dispatch orders"
          className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1"
        >
          {['ALL', 'PENDING_APPROVAL', 'IN_TRANSIT', 'REROUTED', 'DELIVERED', 'SANDBOX'].map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                aria-pressed={statusFilter === st}
                className={`rounded-lg px-2 py-1 text-[10px] font-bold transition-colors ${
                  statusFilter === st
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                }`}
              >
                {st}
              </button>
            ),
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-400">
          <Truck className="mx-auto h-8 w-8 text-slate-600 mb-2" aria-hidden="true" />
          No dispatch manifests match this filter. Submit an SOS or run the Simulation Sandbox.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
              <tr>
                <th scope="col" className="px-4 py-3">Order ID</th>
                <th scope="col" className="px-4 py-3">Origin → SOS</th>
                <th scope="col" className="px-4 py-3">Unit</th>
                <th scope="col" className="px-4 py-3">Cargo</th>
                <th scope="col" className="px-4 py-3">Route / Risk</th>
                <th scope="col" className="px-4 py-3">OTP / Sign-Off</th>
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
                    className={isSelected ? 'bg-sky-950/35' : 'hover:bg-slate-800/40'}
                  >
                    <td className="px-4 py-3 font-mono font-bold text-sky-300 whitespace-nowrap">
                      <span>{order.orderId}</span>
                      {order.isSimulation && (
                        <span className="ml-1.5 rounded bg-amber-950 border border-amber-700 px-1 py-0.5 text-[9px] text-amber-300">
                          SIM
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 max-w-[220px]">
                      <span className="block truncate text-slate-400">{order.depotName}</span>
                      <span className="block truncate font-semibold text-white">
                        → {order.locationName}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-bold text-white block">{order.vehicleCallsign}</span>
                      <span className="text-[10px] text-slate-400">{order.vehicleType}</span>
                    </td>
                    <td className="px-4 py-3 max-w-[200px] text-slate-300">
                      {formatCargoSummary(order.allocatedCargo)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-mono text-slate-200 block">
                        {order.distanceKm} km • {order.etaMinutes}m
                      </span>
                      <span className="text-[10px] text-emerald-300">
                        Risk {order.riskScore}/100 ({order.routeGeometry?.routingSource || 'osrm'})
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-[11px]">
                      {operatorAuthenticated ? (
                        <span className="inline-flex items-center gap-1 font-mono text-sky-300">
                          <KeyRound className="h-3 w-3" aria-hidden="true" />
                          {order.deliveryOtp}
                        </span>
                      ) : (
                        <span className="text-slate-500">Operator locked</span>
                      )}
                      {order.humanApprovedBy && (
                        <span className="block text-[10px] text-slate-400">
                          By: {order.humanApprovedBy}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${badgeClass}`}
                      >
                        {order.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right space-x-1.5">
                      <button
                        type="button"
                        onClick={() => onFocusOrder?.(order.orderId)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                      >
                        <Eye className="h-3 w-3 text-sky-400" aria-hidden="true" />
                        Map
                      </button>
                      {order.status !== 'DELIVERED' && (
                        <button
                          type="button"
                          onClick={() => onRecalculateOrder?.(order.orderId)}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-700/80 bg-amber-950/60 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-900"
                        >
                          <RefreshCw className="h-3 w-3" aria-hidden="true" />
                          Reroute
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
