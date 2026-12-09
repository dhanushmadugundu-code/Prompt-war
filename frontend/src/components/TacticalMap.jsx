import L from 'leaflet';
import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Layers, ShieldAlert, Truck, Warehouse } from 'lucide-react';

function interpolateWaypoints(waypoints, progress) {
  if (!Array.isArray(waypoints) || waypoints.length === 0) return null;
  if (waypoints.length === 1) return waypoints[0];

  const clamped = Math.max(0, Math.min(1, progress));
  const totalSegments = waypoints.length - 1;
  const scaled = clamped * totalSegments;
  const segIndex = Math.min(totalSegments - 1, Math.floor(scaled));
  const localT = scaled - segIndex;

  const p1 = waypoints[segIndex];
  const p2 = waypoints[segIndex + 1];
  return [p1[0] + (p2[0] - p1[0]) * localT, p1[1] + (p2[1] - p1[1]) * localT];
}

function createDepotIcon(depot) {
  return L.divIcon({
    className: 'aegis-depot-marker',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `<div style="width:34px;height:34px;border-radius:10px;background:#0284c7;border:2px solid #bae6fd;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:11px;box-shadow:0 4px 12px rgba(2,132,199,0.55);" title="${depot.name}">HUB</div>`,
  });
}

function createShelterIcon(shelter) {
  const isCovered =
    shelter.status === 'EN_ROUTE_COVERED' || shelter.status === 'SUPPLIED';
  const bg = isCovered ? '#059669' : '#dc2626';
  const border = isCovered ? '#a7f3d0' : '#fecaca';
  const pulseClass = isCovered ? '' : 'sos-pulse-ring';

  return L.divIcon({
    className: 'aegis-shelter-marker',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    html: `<div class="${pulseClass}" style="width:36px;height:36px;border-radius:9999px;background:${bg};border:2.5px solid ${border};display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:10px;letter-spacing:0.04em;" title="${shelter.name}">${isCovered ? 'AID' : 'SOS'}</div>`,
  });
}

function createVehicleIcon(vehicle) {
  const isRerouted = vehicle.status === 'REROUTED';
  const isMoving = vehicle.status === 'IN_TRANSIT' || isRerouted;
  const bg = isRerouted ? '#f59e0b' : isMoving ? '#10b981' : '#334155';
  const textColor = isRerouted ? '#020617' : '#ffffff';
  const badge =
    vehicle.type === 'Medical Drone'
      ? 'AIR'
      : vehicle.type === 'Amphibious Rescue Van'
        ? 'AMP'
        : '4x4';

  return L.divIcon({
    className: 'aegis-vehicle-marker',
    iconSize: [34, 24],
    iconAnchor: [17, 12],
    html: `<div style="width:34px;height:24px;border-radius:6px;background:${bg};border:1.5px solid #f8fafc;display:flex;align-items:center;justify-content:center;color:${textColor};font-weight:800;font-size:10px;box-shadow:0 2px 8px rgba(0,0,0,0.6);" title="${vehicle.callsign}">${badge}</div>`,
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
  const vehicleMarkersRef = useRef(new Map());
  const progressRef = useRef(0.15);
  const [showFallbackRoutes, setShowFallbackRoutes] = useState(true);

  const {
    hazards = [],
    blockedCorridors = [],
    depots = [],
    shelters = [],
    vehicles = [],
    orders = [],
  } = state || {};

  // Initialize Leaflet Map instance once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return undefined;

    const map = L.map(mapContainerRef.current, {
      center: [27.88, -82.48],
      zoom: 10,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    const layers = {
      hazards: L.layerGroup().addTo(map),
      blocked: L.layerGroup().addTo(map),
      routes: L.layerGroup().addTo(map),
      nodes: L.layerGroup().addTo(map),
      vehicles: L.layerGroup().addTo(map),
    };

    mapRef.current = map;
    layersRef.current = layers;

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
  }, []);

  // Render Hazards, Blocked Roads, Safe Routes, Depots, and Shelters
  useEffect(() => {
    const layers = layersRef.current;
    if (!layers) return;

    layers.hazards.clearLayers();
    layers.blocked.clearLayers();
    layers.routes.clearLayers();
    layers.nodes.clearLayers();

    // 1. Red/Amber Hazard Polygons
    hazards.forEach((h) => {
      const isCrit = h.severity === 'CRITICAL';
      const poly = L.polygon(h.polygon, {
        color: isCrit ? '#ef4444' : '#f59e0b',
        weight: 2,
        fillColor: isCrit ? '#ef4444' : '#f59e0b',
        fillOpacity: isCrit ? 0.24 : 0.16,
      });
      poly.bindTooltip(
        `<div class="text-xs"><strong>${h.name}</strong><br/>${h.type} • Surge ${h.floodDepthMeters}m • Wind ${h.windSpeedKmh} km/h</div>`,
      );
      poly.addTo(layers.hazards);
    });

    // 2. Dashed Red Blocked Corridors
    blockedCorridors.forEach((c) => {
      const line = L.polyline(c.coordinates, {
        color: '#f87171',
        weight: 4,
        dashArray: '8 8',
        opacity: 0.95,
      });
      line.bindTooltip(
        `<div class="text-xs"><strong>BLOCKED: ${c.name}</strong><br/>${c.reason}</div>`,
      );
      line.addTo(layers.blocked);
    });

    // 3. Green Safe Routes & Optional Fallback Corridors
    orders.forEach((order) => {
      if (order.status === 'DELIVERED') return;
      const isHighlighted = highlightedOrderId === order.orderId;
      const isRerouted = order.status === 'REROUTED';

      if (Array.isArray(order.routeWaypoints) && order.routeWaypoints.length > 1) {
        const line = L.polyline(order.routeWaypoints, {
          color: isRerouted ? '#f59e0b' : '#10b981',
          weight: isHighlighted ? 5.5 : 3.5,
          opacity: isHighlighted ? 1 : 0.85,
        });
        line.bindTooltip(
          `<div class="text-xs"><strong>${order.orderId} (${order.status})</strong><br/>${order.corridorName}<br/>ETA ${order.etaMinutes}m • Risk ${order.hazardRiskIndex}/100</div>`,
        );
        line.addTo(layers.routes);
      }

      if (
        showFallbackRoutes &&
        Array.isArray(order.fallbackWaypoints) &&
        order.fallbackWaypoints.length > 1
      ) {
        const fallback = L.polyline(order.fallbackWaypoints, {
          color: '#38bdf8',
          weight: 2,
          dashArray: '4 6',
          opacity: isHighlighted ? 0.85 : 0.38,
        });
        fallback.addTo(layers.routes);
      }
    });

    // 4. Blue Supply Depots
    depots.forEach((depot) => {
      const marker = L.marker([depot.lat, depot.lng], {
        icon: createDepotIcon(depot),
      });
      marker.bindTooltip(
        `<div class="text-xs"><strong>${depot.name}</strong><br/>Click to inspect SKU stock</div>`,
      );
      marker.on('click', () => onSelectEntity?.({ kind: 'depot', data: depot }));
      marker.addTo(layers.nodes);
    });

    // 5. Pulsing Red / Covered Shelters
    shelters.forEach((shelter) => {
      const marker = L.marker([shelter.lat, shelter.lng], {
        icon: createShelterIcon(shelter),
      });
      marker.bindTooltip(
        `<div class="text-xs"><strong>${shelter.name}</strong><br/>${shelter.severity} • ${shelter.evacuees} evacuees</div>`,
      );
      marker.on('click', () => onSelectEntity?.({ kind: 'shelter', data: shelter }));
      marker.addTo(layers.nodes);
    });
  }, [
    hazards,
    blockedCorridors,
    depots,
    shelters,
    orders,
    highlightedOrderId,
    showFallbackRoutes,
    onSelectEntity,
  ]);

  // Animate moving relief vehicles along active routeWaypoints
  useEffect(() => {
    const layers = layersRef.current;
    if (!layers) return undefined;

    layers.vehicles.clearLayers();
    vehicleMarkersRef.current.clear();

    const activeOrderByVehicle = new Map();
    orders.forEach((o) => {
      if (o.status !== 'DELIVERED') {
        activeOrderByVehicle.set(o.vehicleId, o);
      }
    });

    vehicles.forEach((v) => {
      const order = activeOrderByVehicle.get(v.id);
      const startPos =
        order && Array.isArray(order.routeWaypoints) && order.routeWaypoints.length > 0
          ? interpolateWaypoints(order.routeWaypoints, progressRef.current) || [v.lat, v.lng]
          : [v.lat, v.lng];

      const marker = L.marker(startPos, {
        icon: createVehicleIcon(v),
        zIndexOffset: 500,
      });
      marker.bindTooltip(
        `<div class="text-xs"><strong>${v.callsign}</strong> (${v.type})<br/>Status: ${v.status}</div>`,
      );
      marker.on('click', () =>
        onSelectEntity?.({ kind: 'vehicle', data: v, order: order || null }),
      );
      marker.addTo(layers.vehicles);
      vehicleMarkersRef.current.set(v.id, { marker, order, vehicle: v });
    });

    const interval = window.setInterval(() => {
      progressRef.current = (progressRef.current + 0.015) % 1;
      vehicleMarkersRef.current.forEach(({ marker, order }) => {
        if (order?.routeWaypoints?.length > 1) {
          const nextPos = interpolateWaypoints(order.routeWaypoints, progressRef.current);
          if (nextPos) marker.setLatLng(nextPos);
        }
      });
    }, 150);

    return () => window.clearInterval(interval);
  }, [vehicles, orders, onSelectEntity]);

  const handleRecenter = () => {
    mapRef.current?.setView([27.88, -82.48], 10);
  };

  return (
    <section
      aria-labelledby="tactical-map-heading"
      className="rounded-2xl border border-slate-800 bg-slate-900/90 overflow-hidden shadow-lg flex flex-col"
    >
      {/* Map Header & Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3 bg-slate-900">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <h2 id="tactical-map-heading" className="text-sm font-bold text-slate-100">
            Live Tactical Command Map
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" aria-hidden="true" />
            SOS / Hazard
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" aria-hidden="true" />
            Depot
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-emerald-400" aria-hidden="true" />
            Safe Route
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-red-400" aria-hidden="true" />
            Blocked
          </span>

          <button
            type="button"
            onClick={() => setShowFallbackRoutes((v) => !v)}
            aria-pressed={showFallbackRoutes}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
          >
            {showFallbackRoutes ? 'Hide Fallbacks' : 'Show Fallbacks'}
          </button>

          <button
            type="button"
            onClick={handleRecenter}
            aria-label="Recenter tactical map"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
          >
            <Crosshair className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            Recenter
          </button>
        </div>
      </div>

      {/* Leaflet Canvas */}
      <div
        ref={mapContainerRef}
        role="region"
        aria-label="Interactive disaster logistics map showing hazard zones, supply depots, shelters, and moving vehicles"
        className="tactical-map-tiles tactical-map-container h-[410px] sm:h-[460px] w-full relative z-10"
      />

      {/* Keyboard-Accessible Entity Quick-Inspect Bar */}
      <div className="border-t border-slate-800 bg-slate-950/90 px-4 py-2.5 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
          Inspect Node:
        </span>
        {shelters.slice(0, 3).map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onSelectEntity?.({ kind: 'shelter', data: s })}
            className="inline-flex items-center gap-1 rounded-lg border border-red-900/60 bg-red-950/50 px-2.5 py-1 text-[11px] font-semibold text-red-200 hover:bg-red-900/60"
          >
            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
            {s.name.split('(')[0].trim()}
          </button>
        ))}
        {depots.slice(0, 2).map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => onSelectEntity?.({ kind: 'depot', data: d })}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-900/60 bg-sky-950/50 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-900/60"
          >
            <Warehouse className="h-3 w-3" aria-hidden="true" />
            {d.name.split('(')[0].trim()}
          </button>
        ))}
        {vehicles.slice(0, 2).map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() =>
              onSelectEntity?.({
                kind: 'vehicle',
                data: v,
                order: orders.find((o) => o.vehicleId === v.id && o.status !== 'DELIVERED') || null,
              })
            }
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-900/60 bg-emerald-950/50 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-900/60"
          >
            <Truck className="h-3 w-3" aria-hidden="true" />
            {v.callsign.split(' ')[0]}
          </button>
        ))}
      </div>
    </section>
  );
}
