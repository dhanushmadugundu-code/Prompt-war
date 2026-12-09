import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  CloudRain,
  Database,
  PlusCircle,
  Radio,
  RotateCcw,
  ShieldAlert,
  Waves,
  Wind,
  Zap,
} from 'lucide-react';
import { api } from './api.js';
import AgentPipelinePanel from './components/AgentPipelinePanel.jsx';
import DepotInventoryModal from './components/DepotInventoryModal.jsx';
import DispatchLedger from './components/DispatchLedger.jsx';
import SosRequestForm from './components/SosRequestForm.jsx';
import TacticalMap from './components/TacticalMap.jsx';

export default function App() {
  const [missionState, setMissionState] = useState(null);
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [isOrchestrating, setIsOrchestrating] = useState(false);
  const [activeStageIndex, setActiveStageIndex] = useState(0);
  const [statusMessage, setStatusMessage] = useState(
    'AegisRelief AI network standing by. Run Disaster Simulation to mobilize fleet.',
  );
  const [totalDurationMs, setTotalDurationMs] = useState(0);

  const [selectedEntity, setSelectedEntity] = useState(null);
  const [highlightedOrderId, setHighlightedOrderId] = useState(null);
  const [isSosDrawerOpen, setIsSosDrawerOpen] = useState(false);

  const loadInitial = useCallback(async () => {
    try {
      const [stateRes, healthRes] = await Promise.all([api.getState(), api.getHealth()]);
      setMissionState(stateRes.state);
      setHealth(healthRes);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err.message || 'Unable to connect to AegisRelief AI backend.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  const animateSequentialOrchestration = async (actionFn, runningLabel, doneLabel) => {
    setIsOrchestrating(true);
    setErrorMsg('');
    setActiveStageIndex(0);
    setStatusMessage(runningLabel);

    const stageTimer = window.setInterval(() => {
      setActiveStageIndex((prev) => (prev < 3 ? prev + 1 : prev));
    }, 320);

    try {
      const result = await actionFn();
      window.clearInterval(stageTimer);
      setActiveStageIndex(4);
      setMissionState(result.state);
      if (result.database) {
        setHealth((prev) => (prev ? { ...prev, database: result.database } : prev));
      }
      setTotalDurationMs(result.totalDurationMs || 0);
      if (result.newOrders?.length > 0) {
        setHighlightedOrderId(result.newOrders[0].orderId);
      }
      setStatusMessage(result.emergencyBroadcastText || doneLabel);
      return result;
    } catch (err) {
      window.clearInterval(stageTimer);
      setErrorMsg(err.message || 'Orchestration pipeline failed.');
      setStatusMessage('Orchestration interrupted due to an error.');
      throw err;
    } finally {
      setIsOrchestrating(false);
    }
  };

  const handleRunJudgeDemo = () =>
    animateSequentialOrchestration(
      () => api.orchestrate({ resetFirst: true }),
      'Cyclone Nadia telemetry ingested — executing Weather -> Inventory -> Route -> Dispatch agents...',
      'Autonomous disaster response mobilized across all 4 AI agents.',
    );

  const handleMidRouteCollapse = () =>
    animateSequentialOrchestration(
      () => api.triggerMidRouteCollapse(),
      'Mid-route bridge collapse detected! Re-evaluating hazards and re-routing active convoy...',
      'Dynamic re-allocation & safe detour completed.',
    );

  const handleSubmitSos = (payload) =>
    animateSequentialOrchestration(
      () => api.submitSosRequest(payload),
      'New Emergency SOS received — running 4-agent allocation & corridor bypass...',
      'Emergency SOS unit dispatched.',
    );

  const handleMarkDelivered = async (orderId) => {
    try {
      const res = await api.markOrderDelivered(orderId);
      setMissionState(res.state);
      setStatusMessage(`Order ${orderId} confirmed delivered; vehicle returned to ready pool.`);
    } catch (err) {
      setErrorMsg(err.message || 'Could not update delivery status.');
    }
  };

  const handleReset = async () => {
    setIsOrchestrating(true);
    setErrorMsg('');
    try {
      const res = await api.resetSimulation();
      setMissionState(res.state);
      setHighlightedOrderId(null);
      setTotalDurationMs(0);
      setStatusMessage('Simulation reset to initial Cyclone Nadia crisis baseline.');
    } catch (err) {
      setErrorMsg(err.message || 'Reset failed.');
    } finally {
      setIsOrchestrating(false);
    }
  };

  const telemetry = missionState?.weatherTelemetry || {};
  const activeOrdersCount = (missionState?.orders || []).filter(
    (o) => o.status !== 'DELIVERED',
  ).length;
  const openSosCount = (missionState?.shelters || []).filter(
    (s) => s.status === 'SOS_CRITICAL' || s.status === 'SOS_HIGH',
  ).length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <a
        href="#command-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-sky-500 focus:px-4 focus:py-2 focus:text-sm focus:font-extrabold focus:text-slate-950"
      >
        Skip to tactical command workspace
      </a>

      {/* Top Command Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950/95 backdrop-blur">
        <div className="mx-auto max-w-[1600px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-600/20 border border-red-500/50 text-red-400">
              <Radio className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white">
                  AegisRelief AI
                </h1>
                <span className="rounded-full border border-emerald-700 bg-emerald-950 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                  {health?.ai?.geminiConfigured ? 'Gemini 2.5 Flash Live' : 'Tactical Sim Mode'}
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-sky-800 bg-sky-950/70 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-300">
                  <Database className="h-3 w-3" aria-hidden="true" />
                  {health?.database?.connected ? 'MongoDB Atlas' : 'Memory Fallback'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Autonomous Emergency Response &amp; Disaster Supply Chain Command
              </p>
            </div>
          </div>

          {/* Live Telemetry Pills */}
          <div
            aria-label="Live meteorological telemetry"
            className="hidden xl:flex items-center gap-2 text-xs font-semibold"
          >
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-sky-300">
              <CloudRain className="h-3.5 w-3.5" aria-hidden="true" />
              {telemetry.rainfallMmHr ?? 94} mm/hr
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-amber-300">
              <Wind className="h-3.5 w-3.5" aria-hidden="true" />
              {telemetry.windSpeedKmh ?? 118} km/h
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-red-300">
              <Waves className="h-3.5 w-3.5" aria-hidden="true" />
              Surge {telemetry.maxFloodDepthMeters ?? 1.9}m
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-slate-200">
              <ShieldAlert className="h-3.5 w-3.5 text-red-400" aria-hidden="true" />
              {openSosCount} Active SOS • {activeOrdersCount} En Route
            </span>
          </div>

          {/* Judge & Operator Command Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRunJudgeDemo}
              disabled={isOrchestrating}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs sm:text-sm font-extrabold text-slate-950 shadow-md hover:bg-emerald-400 disabled:opacity-60 transition-colors"
            >
              <Zap className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>Run Autonomous Disaster Simulation (Judge Demo)</span>
            </button>

            <button
              type="button"
              onClick={handleMidRouteCollapse}
              disabled={isOrchestrating}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-600/80 bg-amber-950/70 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-900/80 disabled:opacity-60 transition-colors"
            >
              <AlertOctagon className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <span>Trigger Mid-Route Road Collapse</span>
            </button>

            <button
              type="button"
              onClick={() => setIsSosDrawerOpen(true)}
              disabled={isOrchestrating}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-700 bg-sky-950/70 px-3 py-2 text-xs font-bold text-sky-200 hover:bg-sky-900/80 disabled:opacity-60 transition-colors"
            >
              <PlusCircle className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <span>Inject SOS / Weather</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              disabled={isOrchestrating}
              aria-label="Reset simulation state"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-60"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Tactical Command Workspace */}
      <main id="command-main" className="mx-auto w-full max-w-[1600px] flex-1 p-4 space-y-4">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-red-700 bg-red-950/70 px-4 py-3 text-sm font-semibold text-red-200"
          >
            {errorMsg}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-12 text-center text-sm text-slate-300">
            Initializing Tactical Command Center &amp; Telemetry...
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
              <div className="lg:col-span-7 xl:col-span-8">
                <TacticalMap
                  state={missionState}
                  highlightedOrderId={highlightedOrderId}
                  onSelectEntity={setSelectedEntity}
                />
              </div>

              <div className="lg:col-span-5 xl:col-span-4">
                <AgentPipelinePanel
                  trace={missionState?.lastTrace}
                  isRunning={isOrchestrating}
                  activeStageIndex={activeStageIndex}
                  statusMessage={statusMessage}
                  totalDurationMs={totalDurationMs}
                />
              </div>
            </div>

            <DispatchLedger
              orders={missionState?.orders || []}
              highlightedOrderId={highlightedOrderId}
              onFocusOrder={setHighlightedOrderId}
              onMarkDelivered={handleMarkDelivered}
            />
          </>
        )}
      </main>

      <DepotInventoryModal
        entity={selectedEntity}
        onClose={() => setSelectedEntity(null)}
      />

      <SosRequestForm
        isOpen={isSosDrawerOpen}
        weatherTelemetry={telemetry}
        isSubmitting={isOrchestrating}
        onClose={() => setIsSosDrawerOpen(false)}
        onSubmitSos={handleSubmitSos}
      />
    </div>
  );
}
