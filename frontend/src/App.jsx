import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  CloudRain,
  Database,
  FlaskConical,
  KeyRound,
  Lock,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Truck,
  Unlock,
  X,
  Zap,
} from 'lucide-react';
import { api } from './api.js';
import AgentPipelinePanel from './components/AgentPipelinePanel.jsx';
import CitizenSosPortal from './components/CitizenSosPortal.jsx';
import DepotInventoryModal from './components/DepotInventoryModal.jsx';
import DispatchLedger from './components/DispatchLedger.jsx';
import DriverConsole from './components/DriverConsole.jsx';
import HumanApprovalPanel from './components/HumanApprovalPanel.jsx';
import TacticalMap from './components/TacticalMap.jsx';

const MODE_TABS = [
  { id: 'command', path: '/', label: 'Command Center', Icon: Radio },
  { id: 'sos', path: '/sos', label: 'Citizen SOS Portal', Icon: ShieldAlert },
  { id: 'driver', path: '/driver', label: 'Field Driver Console', Icon: Truck },
];

function resolveInitialMode() {
  if (typeof window === 'undefined') return 'command';
  const path = window.location.pathname;
  if (path.startsWith('/sos')) return 'sos';
  if (path.startsWith('/driver')) return 'driver';
  return 'command';
}

export default function App() {
  const [activeMode, setActiveMode] = useState(resolveInitialMode);
  const [missionState, setMissionState] = useState(null);
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [operatorSession, setOperatorSession] = useState(() => {
    try {
      const saved = sessionStorage.getItem('aegis_operator');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [authError, setAuthError] = useState('');

  const [isOrchestrating, setIsOrchestrating] = useState(false);
  const [activeStageIndex, setActiveStageIndex] = useState(0);
  const [statusMessage, setStatusMessage] = useState('Operational telemetry ready.');
  const [totalDurationMs, setTotalDurationMs] = useState(0);
  const [selectedEntity, setSelectedEntity] = useState(null);
  const [highlightedOrderId, setHighlightedOrderId] = useState(null);

  const switchMode = (tab) => {
    setActiveMode(tab.id);
    if (typeof window !== 'undefined' && window.location.pathname !== tab.path) {
      window.history.pushState({}, '', tab.path);
    }
  };

  useEffect(() => {
    const onPopState = () => setActiveMode(resolveInitialMode());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshAll = useCallback(async () => {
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
    refreshAll();
  }, [refreshAll]);

  const saveSession = (session) => {
    setOperatorSession(session);
    try {
      if (session) {
        sessionStorage.setItem('aegis_operator', JSON.stringify(session));
      } else {
        sessionStorage.removeItem('aegis_operator');
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
  };

  const handlePinLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await api.loginOperator({ pin: pinInput });
      saveSession(res);
      setPinInput('');
      setShowAuthModal(false);
    } catch (err) {
      setAuthError(err.message || 'Invalid operator PIN.');
    }
  };

  const handleDemoOperatorToggle = async () => {
    if (operatorSession?.token) {
      saveSession(null);
      return;
    }
    try {
      const res = await api.loginOperator({
        demoAccess: true,
        operatorName: 'Demo EOC Commander',
      });
      saveSession(res);
      setShowAuthModal(false);
    } catch (err) {
      setErrorMsg(err.message || 'Demo operator access failed.');
    }
  };

  const ensureOperatorAuth = () => {
    if (operatorSession?.token) return true;
    setShowAuthModal(true);
    return false;
  };

  const runWithStageProgress = async (actionFn, startMsg, fallbackDoneMsg) => {
    setIsOrchestrating(true);
    setErrorMsg('');
    setActiveStageIndex(0);
    setStatusMessage(startMsg);

    const timer = window.setInterval(() => {
      setActiveStageIndex((p) => (p < 3 ? p + 1 : p));
    }, 300);

    try {
      const res = await actionFn();
      window.clearInterval(timer);
      setActiveStageIndex(4);
      setMissionState(res.state);
      setTotalDurationMs(res.totalDurationMs || 0);
      if (res.newOrders?.length > 0) {
        setHighlightedOrderId(res.newOrders[0].orderId);
      }
      setStatusMessage(res.emergencyBroadcastText || fallbackDoneMsg);
      const h = await api.getHealth();
      setHealth(h);
      return res;
    } catch (err) {
      window.clearInterval(timer);
      setErrorMsg(err.message || 'Action failed.');
      setStatusMessage('Operation failed.');
      return null;
    } finally {
      setIsOrchestrating(false);
    }
  };

  const handleRunProductionDispatch = () => {
    if (!ensureOperatorAuth()) return;
    runWithStageProgress(
      () => api.orchestrate({ isSimulation: false, autoApprove: false }, operatorSession.token),
      'Ingesting Open-Meteo telemetry and computing OSRM routes for open production SOS...',
      'AI recommendations queued for operator approval.',
    );
  };

  const handleRunSimulationSandbox = () => {
    if (!ensureOperatorAuth()) return;
    runWithStageProgress(
      () => api.orchestrate({ isSimulation: true, autoApprove: false }, operatorSession.token),
      'Running Simulation Sandbox (isSimulation: true) across 4 Gemini agents + OSRM...',
      'Sandbox recommendations ready for Human-in-the-Loop approval.',
    );
  };

  const handleClearSimulation = async () => {
    if (!ensureOperatorAuth()) return;
    setIsOrchestrating(true);
    try {
      const res = await api.clearSimulation(operatorSession.token);
      setMissionState(res.state);
      setHighlightedOrderId(null);
      setStatusMessage('Simulation Sandbox cleared; production records preserved.');
      setHealth(await api.getHealth());
    } catch (err) {
      setErrorMsg(err.message || 'Failed to clear simulation records.');
    } finally {
      setIsOrchestrating(false);
    }
  };

  const handleTriggerMidRouteHazard = async () => {
    const activeOrder = (missionState?.orders || []).find(
      (o) => o.status === 'IN_TRANSIT' || o.status === 'DISPATCHED' || o.status === 'REROUTED',
    );
    const pt = activeOrder?.routeGeometry?.waypoints?.[1] || [27.91, -82.55];
    setIsOrchestrating(true);
    try {
      const res = await api.reportHazard({
        title: 'Live Bridge Culvert Washout (Command Triggered)',
        type: 'BRIDGE_COLLAPSE',
        severity: 'CRITICAL',
        lat: pt[0],
        lng: pt[1],
        reportedBy: operatorSession?.operatorName || 'Command Center Sensor',
        isSimulation: Boolean(activeOrder?.isSimulation),
      });
      setMissionState(res.state);
      setStatusMessage(
        `Hazard ${res.hazard.hazardId} recorded. Recalculated ${res.reroutedOrders?.length || 0} active OSRM route(s).`,
      );
      setHealth(await api.getHealth());
    } catch (err) {
      setErrorMsg(err.message || 'Failed to inject hazard.');
    } finally {
      setIsOrchestrating(false);
    }
  };

  const handleApproveOrder = async (orderId, payload) => {
    const res = await api.approveOrder(orderId, payload, operatorSession?.token);
    setMissionState(res.state);
    setHighlightedOrderId(orderId);
    setStatusMessage(`Order ${orderId} approved by ${payload.humanApprovedBy} and dispatched!`);
    setHealth(await api.getHealth());
  };

  const handleRecalculateOrder = async (orderId) => {
    if (!ensureOperatorAuth()) return;
    try {
      const res = await api.recalculateOrder(
        orderId,
        { operatorName: operatorSession.operatorName },
        operatorSession.token,
      );
      setMissionState(res.state);
      setHighlightedOrderId(orderId);
      setStatusMessage(`Order ${orderId} recalculated via OSRM detour.`);
    } catch (err) {
      setErrorMsg(err.message || 'Route recalculation failed.');
    }
  };

  const handleRestockDepot = async (depotId, additions) => {
    const res = await api.restockDepot(depotId, { additions }, operatorSession?.token);
    setMissionState(res.state);
    setSelectedEntity({ kind: 'depot', data: res.depot });
  };

  const pendingOrders = (missionState?.orders || []).filter(
    (o) => o.status === 'PENDING_APPROVAL',
  );
  const hasSimulationData =
    (missionState?.orders || []).some((o) => o.isSimulation) ||
    (missionState?.sosRequests || []).some((s) => s.isSimulation) ||
    (missionState?.hazards || []).some((h) => h.isSimulation);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <a
        href="#workspace-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-sky-500 focus:px-4 focus:py-2 focus:text-sm focus:font-extrabold focus:text-slate-950"
      >
        Skip to operational workspace
      </a>

      {/* Header & Top-Bar Mode Switcher */}
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950/95 backdrop-blur">
        <div className="mx-auto max-w-[1600px] px-4 py-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Brand + Status Badges */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-600/20 border border-red-500/50 text-red-400">
                <Radio className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white leading-none">
                  AegisRelief AI
                </h1>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Field-Ready Emergency Logistics &amp; Multi-Agent Dispatch
                </p>
              </div>

              {/* Database, Weather & Gemini API Status Badges */}
              <div
                aria-label="System connectivity status"
                className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase"
              >
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 ${
                    health?.dbConnected
                      ? 'border-emerald-700 bg-emerald-950 text-emerald-300'
                      : 'border-amber-700 bg-amber-950 text-amber-300'
                  }`}
                >
                  <Database className="h-3 w-3" aria-hidden="true" />
                  {health?.dbConnected ? 'Atlas Connected' : 'Memory Fallback'}
                </span>

                <span className="inline-flex items-center gap-1 rounded-full border border-sky-800 bg-sky-950 text-sky-300 px-2.5 py-0.5">
                  <CloudRain className="h-3 w-3" aria-hidden="true" />
                  {health?.weatherFeed?.liveAvailable ? 'Open-Meteo Live' : 'Weather Ready'}
                </span>

                <span className="inline-flex items-center gap-1 rounded-full border border-purple-800 bg-purple-950 text-purple-300 px-2.5 py-0.5">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  {health?.ai?.geminiConfigured ? 'Gemini 2.5 Flash' : 'Gemini Fallback'}
                </span>
              </div>
            </div>

            {/* Role-Based Mode Switcher */}
            <nav aria-label="Operational mode switcher" className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
              {MODE_TABS.map((tab) => {
                const Icon = tab.Icon;
                const active = activeMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => switchMode(tab)}
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                      active
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Operator Auth Controls */}
            <div className="flex items-center gap-2">
              {operatorSession?.token ? (
                <button
                  type="button"
                  onClick={() => saveSession(null)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-950/70 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-900/70"
                >
                  <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{operatorSession.operatorName} (Sign Out)</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setShowAuthModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800"
                  >
                    <Lock className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                    <span>Operator PIN</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDemoOperatorToggle}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Demo Operator Access</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Command Center Action Ribbon */}
          {activeMode === 'command' && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2">
              <p className="text-xs text-slate-300">
                Active Fleet: <strong>{health?.activeVehicles ?? 5}</strong> • Open SOS:{' '}
                <strong className="text-red-300">{health?.openSosCount ?? 0}</strong> • Pending
                Approvals: <strong className="text-purple-300">{pendingOrders.length}</strong>
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isOrchestrating}
                  onClick={handleRunProductionDispatch}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                >
                  <Zap className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  Run AI Dispatch (Open SOS)
                </button>

                <button
                  type="button"
                  disabled={isOrchestrating}
                  onClick={handleRunSimulationSandbox}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-700 bg-sky-950/70 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-900/80 disabled:opacity-60"
                >
                  <FlaskConical className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                  Run Simulation Sandbox
                </button>

                {hasSimulationData && (
                  <button
                    type="button"
                    disabled={isOrchestrating}
                    onClick={handleClearSimulation}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-700 bg-rose-950/70 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-900/80 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Clear Simulation Data
                  </button>
                )}

                <button
                  type="button"
                  disabled={isOrchestrating}
                  onClick={handleTriggerMidRouteHazard}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-600/80 bg-amber-950/70 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-900/80 disabled:opacity-60"
                >
                  <AlertOctagon className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  Trigger Mid-Route Hazard
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Main Role-Based Workspace */}
      <main id="workspace-main" className="mx-auto w-full max-w-[1600px] flex-1 p-4 space-y-4">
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
            Connecting to AegisRelief AI &amp; MongoDB Atlas persistence...
          </div>
        ) : activeMode === 'command' ? (
          <>
            <HumanApprovalPanel
              pendingOrders={pendingOrders}
              operatorSession={operatorSession}
              onRequireAuth={() => setShowAuthModal(true)}
              onApproveOrder={handleApproveOrder}
            />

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
              operatorAuthenticated={Boolean(operatorSession?.token)}
              onFocusOrder={setHighlightedOrderId}
              onRecalculateOrder={handleRecalculateOrder}
            />
          </>
        ) : activeMode === 'sos' ? (
          <CitizenSosPortal
            onSosSubmitted={async (updated) => {
              setMissionState(updated);
              setHealth(await api.getHealth());
            }}
          />
        ) : (
          <DriverConsole
            state={missionState}
            onStateUpdate={async (updated) => {
              setMissionState(updated);
              setHealth(await api.getHealth());
            }}
          />
        )}
      </main>

      {/* Node & Depot Inventory Manager Modal */}
      <DepotInventoryModal
        entity={selectedEntity}
        operatorSession={operatorSession}
        onRestockDepot={handleRestockDepot}
        onRequireAuth={() => setShowAuthModal(true)}
        onClose={() => setSelectedEntity(null)}
      />

      {/* Operator PIN Authentication Modal */}
      {showAuthModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAuthModal(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-modal-title"
            className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-amber-400" aria-hidden="true" />
                <h2 id="auth-modal-title" className="text-base font-bold text-white">
                  Command Operator Access
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close operator login dialog"
                onClick={() => setShowAuthModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handlePinLogin} className="space-y-3">
              <div>
                <label htmlFor="operator-pin" className="block text-xs font-semibold text-slate-300">
                  Operator PIN (Default: <code className="font-mono text-amber-300">2026</code>)
                </label>
                <input
                  id="operator-pin"
                  type="password"
                  required
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Enter Operator PIN"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>

              {authError && (
                <p role="alert" className="text-xs text-red-300">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                className="w-full rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-500"
              >
                Authenticate with PIN
              </button>
            </form>

            <div className="border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={handleDemoOperatorToggle}
                className="w-full rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
              >
                One-Click Demo Operator Access
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
