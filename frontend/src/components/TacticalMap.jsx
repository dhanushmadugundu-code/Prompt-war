import L from 'leaflet';
import React, { useEffect, useRef, useState } from 'react';
import { CloudRain, Crosshair, Layers, ShieldAlert, Truck, Warehouse } from 'lucide-react';

const SUPPLY_KEYS = [
  'medicalKits',
  'waterLiters',
  'foodRations',
  'bloodUnits',
  'solarGenerators',
  'tarpaulins',
];

function hasLowStock(depot) {
  const threshold = depot.lowStockThreshold ?? 20;
  return SUPPLY_KEYS.some((k) => (depot.inventory?.[k] ?? 0) <= threshold);
}

function createDepotIcon(depot) {
  const low = hasLowStock(depot);
  const border = low ? '#f59e0b' : '#bae6fd';
  return L.divIcon({
    className: 'aegis-depot-marker',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `<div style="width:34px;height:34px;border-radius:10px;background:#0284c7;border:2.5px solid ${border};display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:11px;box-shadow:0 4px 12px rgba(2,132,199,0.55);" title="${depot.name}">HUB</div>`,
  });
}

function createSosIcon(sos) {
  const covered = sos.status === 'IN_TRANSIT' || sos.status === 'FULFILLED';
  const bg = sos.status === 'FULFILLED' ? '#059669' : covered ? '#0284c7' : '#dc2626';
  const border = covered ? '#bae6fd' : '#fecaca';
  const pulse = covered ? '' : 'sos-pulse-ring';

  return L.divIcon({
    className: 'aegis-sos-marker',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    html: `<div class="${pulse}" style="width:36px;height:36px;border-radius:9999px;background:${bg};border:2.5px solid ${border};display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:10px;" title="${sos.locationName}">${sos.status === 'FULFILLED' ? 'OK' : 'SOS'}</div>`,
  });
}

function createVehicleIcon(vehicle) {
  const active = vehicle.status === 'EN_ROUTE' || vehicle.status === 'DELIVERING';
  const bg = active ? '#10b981' : '#334155';
  const badge =
    vehicle.vehicleType === 'MEDICAL_DRONE'
      ? 'AIR'
      : vehicle.vehicleType === 'AMPHIBIOUS_VAN'
        ? 'AMP'
        : vehicle.vehicleType === 'AMBULANCE'
          ? 'AMB'
          : '4x4';

  return L.divIcon({
    className: 'aegis-vehicle-marker',
    iconSize: [36, 24],
    iconAnchor: [18, 12],
    html: `<div style="width:36px;height:24px;border-radius:6px;background:${bg};border:1.5px solid #f8fafc;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:10px;box-shadow:0 2px 8px rgba(0,0,0,0.65);" title="${vehicle.callsign}">${badge}</div>`,
  });
}

export default function TacticalMap({
  state,
  highlightedOrderId,
  onSelectEntity,
}) {
  const mapRef = useRef(null);
  const mapContainerRef = useRef(null);
  const layersRef = useRef(null);
  const [showFallbacks, setShowFallbacks] = useState(true);

  const {
    hazards = [],
    depots = [],
    sosRequests = [],
    vehicles = [],
    orders = [],
    weatherTelemetry = {},
  } = state || {};

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return undefined;

    const map = L.map(mapContainerRef.current, {
      center: [27.88, -82.48],
      zoom: 10,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    layersRef.current = {
      hazards: L.layerGroup().addTo(map),
      routes: L.layerGroup().addTo(map),
      nodes: L.layerGroup().addTo(map),
      vehicles: L.layerGroup().addTo(map),
    };
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
  }, []);

  useEffect(() => {
    const layers = layersRef.current;
    if (!layers) return;

    layers.hazards.clearLayers();
    layers.routes.clearLayers();
    layers.nodes.clearLayers();
    layers.vehicles.clearLayers();

    // 1. Active HazardZone polygons & radius circles
    hazards.forEach((h) => {
      if (h.active === false) return;
      const isCrit = h.severity === 'CRITICAL';
      const color = isCrit ? '#ef4444' : '#f59e0b';
      if (Array.isArray(h.polygonCoords) && h.polygonCoords.length >= 3) {
        const poly = L.polygon(h.polygonCoords, {
          color,
          weight: 2.5,
          fillColor: color,
          fillOpacity: isCrit ? 0.25 : 0.16,
          dashArray: h.type === 'BRIDGE_COLLAPSE' ? '6 6' : undefined,
        });
        poly.bindTooltip(
          `<div class="text-xs"><strong>${h.title}</strong><br/>${h.type} • ${h.severity} (${h.reportedBy})</div>`,
        );
        poly.addTo(layers.hazards);
      }
    });

    // 2. OSRM Road Routes & Pending Recommendations
    orders.forEach((order) => {
      if (order.status === 'DELIVERED') return;
      const waypoints = order.routeGeometry?.waypoints || [];
      const fallback = order.routeGeometry?.fallbackWaypoints || [];
      const isHighlighted = highlightedOrderId === order.orderId;

      const color =
        order.status === 'PENDING_APPROVAL'
          ? '#a855f7'
          : order.status === 'REROUTED'
            ? '#f59e0b'
            : '#10b981';

      if (waypoints.length > 1) {
        const line = L.polyline(waypoints, {
          color,
          weight: isHighlighted ? 5.5 : 3.5,
          dashArray: order.status === 'PENDING_APPROVAL' ? '6 6' : undefined,
          opacity: isHighlighted ? 1 : 0.85,
        });
        line.bindTooltip(
          `<div class="text-xs"><strong>${order.orderId} (${order.status})</strong><br/>${order.routeGeometry?.corridorName || 'OSRM Route'}<br/>${order.distanceKm} km • ETA ${order.etaMinutes}m • Risk ${order.riskScore}/100</div>`,
        );
        line.addTo(layers.routes);
      }

      if (showFallbacks && fallback.length > 1) {
        L.polyline(fallback, {
          color: '#38bdf8',
          weight: 2,
          dashArray: '4 6',
          opacity: isHighlighted ? 0.8 : 0.35,
        }).addTo(layers.routes);
      }
    });

    // 3. Depots
    depots.forEach((depot) => {
      const marker = L.marker([depot.lat, depot.lng], { icon: createDepotIcon(depot) });
      marker.bindTooltip(
        `<div class="text-xs"><strong>${depot.name}</strong><br/>${hasLowStock(depot) ? '⚠ Low Stock Alert — ' : ''}Click to manage inventory</div>`,
      );
      marker.on('click', () => onSelectEntity?.({ kind: 'depot', data: depot }));
      marker.addTo(layers.nodes);
    });

    // 4. SOS Requests
    sosRequests.forEach((sos) => {
      const marker = L.marker([sos.lat, sos.lng], { icon: createSosIcon(sos) });
      marker.bindTooltip(
        `<div class="text-xs"><strong>${sos.locationName}</strong> (${sos.sosId})<br/>${sos.disasterType} • ${sos.urgency} • ${sos.affectedPeople} people</div>`,
      );
      marker.on('click', () => onSelectEntity?.({ kind: 'sos', data: sos }));
      marker.addTo(layers.nodes);
    });

    // 5. Live Fleet Vehicles (positioned via real telemetry lat/lng)
    vehicles.forEach((v) => {
      const order = orders.find(
        (o) => o.orderId === v.activeOrderId && o.status !== 'DELIVERED',
      );
      const marker = L.marker([v.lat, v.lng], {
        icon: createVehicleIcon(v),
        zIndexOffset: 600,
      });
      marker.bindTooltip(
        `<div class="text-xs"><strong>${v.callsign}</strong> (${v.vehicleType})<br/>Status: ${v.status} • Speed: ${v.speedKmh} km/h • Fuel: ${v.fuelPercent}%</div>`,
      );
      marker.on('click', () =>
        onSelectEntity?.({ kind: 'vehicle', data: v, order: order || null }),
      );
      marker.addTo(layers.vehicles);
    });
  }, [
    hazards,
    depots,
    sosRequests,
    vehicles,
    orders,
    highlightedOrderId,
    showFallbacks,
    onSelectEntity,
  ]);

  return (
    <section
      aria-labelledby="tactical-map-heading"
      className="rounded-2xl border border-slate-800 bg-slate-900/90 overflow-hidden shadow-lg flex flex-col"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3 bg-slate-900">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <h2 id="tactical-map-heading" className="text-sm font-bold text-slate-100">
            Live Tactical OSRM &amp; Hazard Map
          </h2>
          <span className="hidden sm:inline-flex items-center gap-1 rounded-md border border-sky-800 bg-sky-950/70 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
            <CloudRain className="h-3 w-3" aria-hidden="true" />
            {weatherTelemetry.rainfallMm ?? 0}mm • {weatherTelemetry.windSpeedKmh ?? 18} km/h (
            {weatherTelemetry.source || 'ready'})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-medium text-slate-300">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" aria-hidden="true" />
            SOS / Hazard
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" aria-hidden="true" />
            Depot
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-0.5 w-3.5 bg-emerald-400" aria-hidden="true" />
            OSRM Active
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-0.5 w-3.5 border-t-2 border-dashed border-purple-400" aria-hidden="true" />
            Pending Approval
          </span>

          <button
            type="button"
            onClick={() => setShowFallbacks((s) => !s)}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
          >
            {showFallbacks ? 'Hide Fallbacks' : 'Show Fallbacks'}
          </button>

          <button
            type="button"
            onClick={() => mapRef.current?.setView([27.88, -82.48], 10)}
            aria-label="Recenter tactical map"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
          >
            <Crosshair className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            Recenter
          </button>
        </div>
      </div>

      <div
        ref={mapContainerRef}
        role="region"
        aria-label="Interactive tactical map displaying OSRM routes, active hazards, supply depots, SOS locations, and live vehicles"
        className="tactical-map-tiles tactical-map-container h-[400px] sm:h-[450px] w-full relative z-10"
      />

      {/* Quick-Inspect Accessibility Strip */}
      <div className="border-t border-slate-800 bg-slate-950/90 px-4 py-2.5 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Inspect:
        </span>
        {depots.map((d) => (
          <button
            key={d.depotId}
            type="button"
            onClick={() => onSelectEntity?.({ kind: 'depot', data: d })}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
              hasLowStock(d)
                ? 'border-amber-700 bg-amber-950/50 text-amber-200'
                : 'border-sky-900 bg-sky-950/50 text-sky-200'
            }`}
          >
            <Warehouse className="h-3 w-3" aria-hidden="true" />
            {d.name.split('(')[0].trim()}
          </button>
        ))}
        {sosRequests.slice(0, 3).map((s) => (
          <button
            key={s.sosId}
            type="button"
            onClick={() => onSelectEntity?.({ kind: 'sos', data: s })}
            className="inline-flex items-center gap-1 rounded-lg border border-red-900/70 bg-red-950/50 px-2 py-1 text-[11px] font-semibold text-red-200"
          >
            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
            {s.sosId}
          </button>
        ))}
        {vehicles.slice(0, 3).map((v) => (
          <button
            key={v.vehicleId}
            type="button"
            onClick={() =>
              onSelectEntity?.({
                kind: 'vehicle',
                data: v,
                order: orders.find((o) => o.orderId === v.activeOrderId) || null,
              })
            }
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-900/70 bg-emerald-950/50 px-2 py-1 text-[11px] font-semibold text-emerald-200"
          >
            <Truck className="h-3 w-3" aria-hidden="true" />
            {v.callsign}
          </button>
        ))}
      </div>
    </section>
  );
}
