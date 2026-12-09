import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudLightning,
  Cpu,
  PackageCheck,
  Route,
  Send,
} from 'lucide-react';

const IDLE_STEPS = [
  {
    step: 1,
    agentId: 'weather-hazard',
    agentName: 'WeatherHazardAgent',
    status: 'idle',
    durationMs: 0,
    confidence: null,
    model: 'gemini-2.5-flash + open-meteo',
    plainEnglishReasoning:
      'Queries live Open-Meteo rainfall/wind conditions across depot & SOS coordinates and evaluates active HazardZones.',
  },
  {
    step: 2,
    agentId: 'inventory-allocation',
    agentName: 'InventoryAllocationAgent',
    status: 'idle',
    durationMs: 0,
    confidence: null,
    model: 'gemini-2.5-flash',
    plainEnglishReasoning:
      'Solves regional depot stock levels against open SOS demand and matches 4x4, amphibious, ambulance, or drone units.',
  },
  {
    step: 3,
    agentId: 'safe-route',
    agentName: 'SafeRouteAgent',
    status: 'idle',
    durationMs: 0,
    confidence: null,
    model: 'gemini-2.5-flash + osrm',
    plainEnglishReasoning:
      'Computes real OSRM turn-by-turn road geometry and recalculates alternate detours around active HazardZones.',
  },
  {
    step: 4,
    agentId: 'dispatch-coordinator',
    agentName: 'DispatchCoordinatorAgent',
    status: 'idle',
    durationMs: 0,
    confidence: null,
    model: 'gemini-2.5-flash',
    plainEnglishReasoning:
      'Generates verifiable REL-2026-XXXX manifests, 4-digit delivery OTPs, and queues Human-in-the-Loop approval.',
  },
];

const AGENT_META = {
  'weather-hazard': { label: 'Open-Meteo + Hazards', Icon: CloudLightning, accent: 'text-amber-400' },
  'inventory-allocation': { label: 'Depot Solver', Icon: PackageCheck, accent: 'text-sky-400' },
  'safe-route': { label: 'OSRM Detour Routing', Icon: Route, accent: 'text-emerald-400' },
  'dispatch-coordinator': { label: 'HITL Dispatch & OTP', Icon: Send, accent: 'text-purple-400' },
};

export default function AgentPipelinePanel({
  trace,
  isRunning,
  activeStageIndex,
  statusMessage,
  totalDurationMs,
}) {
  const [expandedJson, setExpandedJson] = useState({});
  const steps = Array.isArray(trace) && trace.length === 4 ? trace : IDLE_STEPS;

  const toggleJson = (agentId) => {
    setExpandedJson((prev) => ({ ...prev, [agentId]: !prev[agentId] }));
  };

  return (
    <aside
      aria-labelledby="agent-console-heading"
      className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg flex flex-col gap-3"
    >
      <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-emerald-400 shrink-0" aria-hidden="true" />
          <div>
            <h2 id="agent-console-heading" className="text-sm font-bold text-slate-100">
              4-Agent Gemini Reasoning Console
            </h2>
            <p className="text-[11px] text-slate-400">
              Live Open-Meteo → Multi-Depot → OSRM → HITL Dispatch
            </p>
          </div>
        </div>

        {totalDurationMs > 0 && !isRunning && (
          <span className="rounded-full border border-emerald-800 bg-emerald-950/70 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
            {totalDurationMs} ms
          </span>
        )}
      </div>

      <div
        aria-live="polite"
        className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 flex items-center gap-2"
      >
        <span
          className={`h-2 w-2 rounded-full shrink-0 ${
            isRunning ? 'bg-amber-400 animate-ping' : 'bg-emerald-400'
          }`}
          aria-hidden="true"
        />
        <span>{statusMessage || 'Operational network standing by'}</span>
      </div>

      <ol className="space-y-2.5">
        {steps.map((stepObj, idx) => {
          const meta = AGENT_META[stepObj.agentId] || {
            label: 'Agent',
            Icon: Cpu,
            accent: 'text-sky-400',
          };
          const Icon = meta.Icon;

          const effectiveStatus = isRunning
            ? idx < activeStageIndex
              ? 'completed'
              : idx === activeStageIndex
                ? 'running'
                : 'pending'
            : stepObj.status;

          const isExpanded = Boolean(expandedJson[stepObj.agentId]);

          return (
            <li
              key={stepObj.agentId}
              className={`rounded-xl border p-3 transition-colors ${
                effectiveStatus === 'running'
                  ? 'border-amber-500/80 bg-amber-950/20'
                  : effectiveStatus === 'completed'
                    ? 'border-emerald-800/70 bg-slate-950/80'
                    : 'border-slate-800 bg-slate-950/50'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Icon className={`h-4 w-4 shrink-0 ${meta.accent}`} aria-hidden="true" />
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Agent {stepObj.step} • {meta.label}
                    </span>
                    <h3 className="text-xs font-bold text-slate-100">{stepObj.agentName}</h3>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {Number.isFinite(stepObj.confidence) && (
                    <span className="rounded-md bg-sky-950 border border-sky-800 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                      {stepObj.confidence}%
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      effectiveStatus === 'completed'
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                        : effectiveStatus === 'running'
                          ? 'bg-amber-950 text-amber-300 border border-amber-700 animate-pulse'
                          : 'bg-slate-800 text-slate-300 border border-slate-700'
                    }`}
                  >
                    {effectiveStatus === 'completed' && (
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    )}
                    {effectiveStatus}
                  </span>
                </div>
              </div>

              <p className="mt-2 text-xs text-slate-300 leading-relaxed">
                {stepObj.plainEnglishReasoning}
              </p>

              <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-2 text-[11px] text-slate-400">
                <span className="font-mono truncate">
                  {stepObj.model}
                  {stepObj.durationMs > 0 ? ` • ${stepObj.durationMs}ms` : ''}
                </span>

                {(stepObj.outputPayload || stepObj.inputPayload) && (
                  <button
                    type="button"
                    onClick={() => toggleJson(stepObj.agentId)}
                    aria-expanded={isExpanded}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-sky-300 hover:bg-slate-800"
                  >
                    JSON
                    {isExpanded ? (
                      <ChevronUp className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3 w-3" aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>

              {isExpanded && (
                <pre className="mt-2 max-h-44 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-2.5 text-[10px] font-mono text-emerald-300">
                  {JSON.stringify(
                    {
                      input: stepObj.inputPayload,
                      output: stepObj.outputPayload,
                    },
                    null,
                    2,
                  )}
                </pre>
              )}
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
