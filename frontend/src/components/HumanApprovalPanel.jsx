import React, { useState } from 'react';
import { CheckCircle2, KeyRound, ShieldCheck, SlidersHorizontal } from 'lucide-react';

const SKU_FIELDS = [
  ['medicalKits', 'Medical Kits'],
  ['waterLiters', 'Water (L)'],
  ['foodRations', 'Food Rations'],
  ['bloodUnits', 'Blood Units'],
  ['solarGenerators', 'Solar Gen'],
  ['tarpaulins', 'Tarpaulins'],
];

export default function HumanApprovalPanel({
  pendingOrders = [],
  operatorSession,
  onRequireAuth,
  onApproveOrder,
}) {
  const [cargoEdits, setCargoEdits] = useState({});
  const [approvingId, setApprovingId] = useState(null);

  if (pendingOrders.length === 0) return null;

  const getCargoValue = (order, key) => {
    const edited = cargoEdits[order.orderId];
    if (edited && edited[key] !== undefined) return edited[key];
    return order.allocatedCargo?.[key] ?? 0;
  };

  const handleChange = (order, key, value) => {
    const clean = Math.max(0, Math.round(Number(value) || 0));
    setCargoEdits((prev) => ({
      ...prev,
      [order.orderId]: {
        ...(prev[order.orderId] || order.allocatedCargo || {}),
        [key]: clean,
      },
    }));
  };

  const handleApprove = async (order) => {
    if (!operatorSession?.token) {
      onRequireAuth?.();
      return;
    }
    setApprovingId(order.orderId);
    try {
      await onApproveOrder(order.orderId, {
        humanApprovedBy: operatorSession.operatorName || 'EOC Duty Commander',
        allocatedCargo: cargoEdits[order.orderId] || order.allocatedCargo,
      });
    } finally {
      setApprovingId(null);
    }
  };

  return (
    <section
      aria-labelledby="hitl-heading"
      className="rounded-2xl border border-purple-700/70 bg-purple-950/25 p-4 shadow-lg space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-5 w-5 text-purple-300" aria-hidden="true" />
          <div>
            <h2 id="hitl-heading" className="text-sm font-bold text-white">
              Human-in-the-Loop AI Dispatch Queue ({pendingOrders.length} Awaiting Approval)
            </h2>
            <p className="text-xs text-purple-200/80">
              Review 4-agent cargo recommendations, adjust SKUs if needed, and authorize dispatch.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {pendingOrders.map((order) => (
          <article
            key={order.orderId}
            className="rounded-xl border border-slate-700 bg-slate-900 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-extrabold text-purple-300">
                    {order.orderId}
                  </span>
                  {order.isSimulation && (
                    <span className="rounded bg-amber-950 border border-amber-700 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                      SANDBOX
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold text-white mt-0.5">
                  {order.depotName} → {order.locationName}
                </p>
              </div>

              <div className="text-right text-[11px] text-slate-300">
                <span className="font-bold text-emerald-300 block">{order.vehicleCallsign}</span>
                <span>
                  {order.distanceKm} km • ETA {order.etaMinutes}m • Risk {order.riskScore}/100
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {SKU_FIELDS.map(([key, label]) => (
                <div key={key} className="rounded-lg border border-slate-800 bg-slate-950 p-2">
                  <label
                    htmlFor={`hitl-${order.orderId}-${key}`}
                    className="block text-[10px] font-semibold text-slate-400"
                  >
                    {label}
                  </label>
                  <input
                    id={`hitl-${order.orderId}-${key}`}
                    type="number"
                    min={0}
                    value={getCargoValue(order, key)}
                    onChange={(e) => handleChange(order, key, e.target.value)}
                    className="mt-0.5 w-full rounded bg-slate-900 px-1.5 py-1 text-xs font-mono font-bold text-white border border-slate-700"
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800">
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-sky-300">
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                Driver OTP: <strong>{order.deliveryOtp}</strong>
              </span>

              <button
                type="button"
                disabled={approvingId === order.orderId}
                onClick={() => handleApprove(order)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
              >
                {operatorSession?.token ? (
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                )}
                {approvingId === order.orderId
                  ? 'Approving...'
                  : operatorSession?.token
                    ? 'Approve & Dispatch'
                    : 'Sign In to Approve'}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
