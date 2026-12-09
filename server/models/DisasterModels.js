import mongoose from 'mongoose';

const { Schema } = mongoose;

const supplyBreakdownSchema = new Schema(
  {
    medicalKits: { type: Number, default: 0, min: 0 },
    waterLiters: { type: Number, default: 0, min: 0 },
    foodRations: { type: Number, default: 0, min: 0 },
    bloodUnits: { type: Number, default: 0, min: 0 },
    generators: { type: Number, default: 0, min: 0 },
  },
  { _id: false },
);

const depotSchema = new Schema(
  {
    depotId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    supplies: { type: supplyBreakdownSchema, required: true },
    status: { type: String, default: 'OPERATIONAL' },
    elevationMeters: { type: Number, default: 15 },
  },
  { timestamps: true },
);

const vehicleSchema = new Schema(
  {
    vehicleId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, required: true },
    payloadCapacity: { type: Number, required: true, min: 1 },
    terrainRating: { type: String, required: true },
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    status: { type: String, default: 'AVAILABLE' },
    assignedOrderId: { type: String, default: null },
    fuelMarginPct: { type: Number, default: 85 },
    speedKmh: { type: Number, default: 50 },
    homeDepotId: { type: String, default: null },
    driver: { type: String, default: 'Autonomous Relief Crew' },
    activeWaypoints: { type: [[Number]], default: [] },
  },
  { timestamps: true },
);

const sosRequestSchema = new Schema(
  {
    sosId: { type: String, required: true, unique: true, index: true },
    locationName: { type: String, required: true, trim: true },
    disasterType: { type: String, required: true, trim: true },
    type: { type: String, default: 'Emergency Shelter' },
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    severity: {
      type: String,
      enum: ['CRITICAL', 'HIGH', 'MODERATE'],
      default: 'CRITICAL',
    },
    evacuees: { type: Number, default: 0, min: 0 },
    requiredSupplies: { type: supplyBreakdownSchema, required: true },
    fulfilledSupplies: { type: supplyBreakdownSchema, default: () => ({}) },
    status: { type: String, default: 'SOS_CRITICAL' },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: false },
);

const dispatchOrderSchema = new Schema(
  {
    orderId: { type: String, required: true, unique: true, index: true },
    depotId: { type: String, required: true },
    sosId: { type: String, required: true },
    vehicleId: { type: String, required: true },
    cargo: { type: supplyBreakdownSchema, required: true },
    routeWaypoints: { type: [[Number]], default: [] },
    riskScore: { type: Number, required: true, min: 0, max: 100 },
    etaMinutes: { type: Number, required: true, min: 1 },
    agentLogs: { type: [Schema.Types.Mixed], default: [] },
    status: {
      type: String,
      enum: ['DISPATCHED', 'IN_TRANSIT', 'REROUTED', 'DELIVERED'],
      default: 'IN_TRANSIT',
    },
    createdAt: { type: Date, default: Date.now },
    depotName: { type: String, default: '' },
    shelterName: { type: String, default: '' },
    vehicleCallsign: { type: String, default: '' },
    vehicleType: { type: String, default: '' },
    driver: { type: String, default: '' },
    corridorName: { type: String, default: '' },
    fallbackWaypoints: { type: [[Number]], default: [] },
    waypointsDirections: { type: [String], default: [] },
    distanceKm: { type: Number, default: 0 },
    fuelOrBatteryMarginPct: { type: Number, default: 80 },
    driverInstructions: { type: String, default: '' },
    receivingProtocol: { type: String, default: '' },
  },
  { timestamps: false },
);

export const Depot = mongoose.models.Depot || mongoose.model('Depot', depotSchema);
export const Vehicle = mongoose.models.Vehicle || mongoose.model('Vehicle', vehicleSchema);
export const SosRequest =
  mongoose.models.SosRequest || mongoose.model('SosRequest', sosRequestSchema);
export const DispatchOrder =
  mongoose.models.DispatchOrder || mongoose.model('DispatchOrder', dispatchOrderSchema);

// --- Bidirectional Schema <-> Runtime Tactical State Mappers ---

export function toDbSupplies(inv = {}) {
  return {
    medicalKits: Number(inv.medicalKits) || 0,
    waterLiters: Number(inv.potableWaterLiters ?? inv.waterLiters) || 0,
    foodRations: Number(inv.foodRations) || 0,
    bloodUnits: Number(inv.traumaBloodUnits ?? inv.bloodUnits) || 0,
    generators: Number(inv.portableGenerators ?? inv.generators) || 0,
  };
}

export function fromDbSupplies(supplies = {}) {
  return {
    medicalKits: Number(supplies.medicalKits) || 0,
    potableWaterLiters: Number(supplies.waterLiters ?? supplies.potableWaterLiters) || 0,
    foodRations: Number(supplies.foodRations) || 0,
    traumaBloodUnits: Number(supplies.bloodUnits ?? supplies.traumaBloodUnits) || 0,
    portableGenerators: Number(supplies.generators ?? supplies.portableGenerators) || 0,
  };
}

export function toDepotDoc(depot) {
  return {
    depotId: depot.id,
    name: depot.name,
    lat: depot.lat,
    lng: depot.lng,
    supplies: toDbSupplies(depot.inventory),
    status: depot.status || 'OPERATIONAL',
    elevationMeters: depot.elevationMeters ?? 15,
  };
}

export function fromDepotDoc(doc) {
  return {
    id: doc.depotId,
    name: doc.name,
    lat: doc.lat,
    lng: doc.lng,
    status: doc.status || 'OPERATIONAL',
    elevationMeters: doc.elevationMeters ?? 15,
    inventory: fromDbSupplies(doc.supplies),
  };
}

export function toVehicleDoc(vehicle) {
  return {
    vehicleId: vehicle.id,
    name: vehicle.callsign || vehicle.name,
    type: vehicle.type,
    payloadCapacity: vehicle.capacityScore ?? vehicle.payloadCapacity ?? 75,
    terrainRating: vehicle.terrainRating,
    lat: vehicle.lat,
    lng: vehicle.lng,
    status: vehicle.status || 'AVAILABLE',
    assignedOrderId: vehicle.assignedOrderId || null,
    fuelMarginPct: vehicle.fuelMarginPct ?? 85,
    speedKmh: vehicle.speedKmh ?? 50,
    homeDepotId: vehicle.homeDepotId || null,
    driver: vehicle.driver || 'Autonomous Relief Crew',
    activeWaypoints: vehicle.activeWaypoints || [],
  };
}

export function fromVehicleDoc(doc) {
  return {
    id: doc.vehicleId,
    callsign: doc.name,
    type: doc.type,
    terrainRating: doc.terrainRating,
    capacityScore: doc.payloadCapacity,
    fuelMarginPct: doc.fuelMarginPct ?? 85,
    speedKmh: doc.speedKmh ?? 50,
    lat: doc.lat,
    lng: doc.lng,
    homeDepotId: doc.homeDepotId || null,
    status: doc.status || 'AVAILABLE',
    driver: doc.driver || 'Autonomous Relief Crew',
    assignedOrderId: doc.assignedOrderId || null,
    ...(Array.isArray(doc.activeWaypoints) && doc.activeWaypoints.length > 0
      ? { activeWaypoints: doc.activeWaypoints }
      : {}),
  };
}

export function toSosDoc(shelter) {
  return {
    sosId: shelter.id,
    locationName: shelter.name,
    disasterType: shelter.disasterType || 'Coastal Storm Surge',
    type: shelter.type || 'Emergency Shelter',
    lat: shelter.lat,
    lng: shelter.lng,
    severity: shelter.severity || 'CRITICAL',
    evacuees: shelter.evacuees ?? 0,
    requiredSupplies: toDbSupplies(shelter.demand),
    fulfilledSupplies: toDbSupplies(shelter.fulfilled),
    status: shelter.status || 'SOS_CRITICAL',
    createdAt: shelter.reportedAt ? new Date(shelter.reportedAt) : new Date(),
  };
}

export function fromSosDoc(doc) {
  return {
    id: doc.sosId,
    name: doc.locationName,
    type: doc.type || 'Emergency Shelter',
    lat: doc.lat,
    lng: doc.lng,
    severity: doc.severity || 'CRITICAL',
    evacuees: doc.evacuees ?? 0,
    status: doc.status || 'SOS_CRITICAL',
    disasterType: doc.disasterType,
    demand: fromDbSupplies(doc.requiredSupplies),
    fulfilled: fromDbSupplies(doc.fulfilledSupplies),
    reportedAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
  };
}

export function toOrderDoc(order, agentLogs = []) {
  return {
    orderId: order.orderId,
    depotId: order.depotId,
    sosId: order.shelterId || order.sosId,
    vehicleId: order.vehicleId,
    cargo: toDbSupplies(order.cargo),
    routeWaypoints: order.routeWaypoints || [],
    riskScore: Number(order.hazardRiskIndex ?? order.riskScore ?? 15),
    etaMinutes: Number(order.etaMinutes ?? 20),
    agentLogs,
    status: order.status || 'IN_TRANSIT',
    createdAt: order.createdAt ? new Date(order.createdAt) : new Date(),
    depotName: order.depotName || '',
    shelterName: order.shelterName || '',
    vehicleCallsign: order.vehicleCallsign || '',
    vehicleType: order.vehicleType || '',
    driver: order.driver || '',
    corridorName: order.corridorName || '',
    fallbackWaypoints: order.fallbackWaypoints || [],
    waypointsDirections: order.waypointsDirections || [],
    distanceKm: Number(order.distanceKm || 0),
    fuelOrBatteryMarginPct: Number(order.fuelOrBatteryMarginPct || 80),
    driverInstructions: order.driverInstructions || '',
    receivingProtocol: order.receivingProtocol || '',
  };
}

export function fromOrderDoc(doc) {
  return {
    orderId: doc.orderId,
    depotId: doc.depotId,
    depotName: doc.depotName || doc.depotId,
    shelterId: doc.sosId,
    shelterName: doc.shelterName || doc.sosId,
    vehicleId: doc.vehicleId,
    vehicleCallsign: doc.vehicleCallsign || doc.vehicleId,
    vehicleType: doc.vehicleType || '',
    driver: doc.driver || '',
    cargo: fromDbSupplies(doc.cargo),
    corridorName: doc.corridorName || '',
    routeWaypoints: doc.routeWaypoints || [],
    fallbackWaypoints: doc.fallbackWaypoints || [],
    waypointsDirections: doc.waypointsDirections || [],
    distanceKm: doc.distanceKm || 0,
    etaMinutes: doc.etaMinutes,
    fuelOrBatteryMarginPct: doc.fuelOrBatteryMarginPct ?? 80,
    hazardRiskIndex: doc.riskScore,
    status: doc.status,
    agentLogs: doc.agentLogs || [],
    driverInstructions: doc.driverInstructions || '',
    receivingProtocol: doc.receivingProtocol || '',
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
  };
}
