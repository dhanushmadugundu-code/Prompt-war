import mongoose from 'mongoose';

const { Schema } = mongoose;

const inventorySchema = new Schema(
  {
    medicalKits: { type: Number, default: 0, min: 0 },
    waterLiters: { type: Number, default: 0, min: 0 },
    foodRations: { type: Number, default: 0, min: 0 },
    bloodUnits: { type: Number, default: 0, min: 0 },
    solarGenerators: { type: Number, default: 0, min: 0 },
    tarpaulins: { type: Number, default: 0, min: 0 },
  },
  { _id: false },
);

const depotSchema = new Schema(
  {
    depotId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    region: { type: String, required: true, default: 'Tampa Bay Coastal' },
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    contactPhone: { type: String, default: '+1-813-555-0100' },
    inventory: { type: inventorySchema, required: true },
    lowStockThreshold: { type: Number, default: 20, min: 0 },
    isSimulation: { type: Boolean, default: false, index: true },
  },
  { timestamps: { createdAt: false, updatedAt: 'updatedAt' } },
);

const vehicleSchema = new Schema(
  {
    vehicleId: { type: String, required: true, unique: true, index: true },
    callsign: { type: String, required: true, trim: true },
    driverName: { type: String, required: true, trim: true },
    driverPhone: { type: String, default: '+1-813-555-0200' },
    vehicleType: {
      type: String,
      enum: ['4x4_TRUCK', 'AMPHIBIOUS_VAN', 'MEDICAL_DRONE', 'AMBULANCE'],
      required: true,
    },
    payloadCapacityKg: { type: Number, required: true, min: 10 },
    terrainRating: { type: String, required: true },
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    heading: { type: Number, default: 0, min: 0, max: 360 },
    speedKmh: { type: Number, default: 48, min: 0 },
    fuelPercent: { type: Number, default: 88, min: 0, max: 100 },
    status: {
      type: String,
      enum: ['AVAILABLE', 'EN_ROUTE', 'DELIVERING', 'MAINTENANCE'],
      default: 'AVAILABLE',
      index: true,
    },
    activeOrderId: { type: String, default: null },
    homeDepotId: { type: String, default: null },
    lastPingAt: { type: Date, default: Date.now },
    isSimulation: { type: Boolean, default: false, index: true },
  },
  { timestamps: false },
);

const sosRequestSchema = new Schema(
  {
    sosId: { type: String, required: true, unique: true, index: true },
    reporterName: { type: String, required: true, trim: true },
    reporterPhone: { type: String, default: '+1-813-555-0300' },
    locationName: { type: String, required: true, trim: true },
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    disasterType: {
      type: String,
      enum: ['FLOOD', 'CYCLONE', 'LANDSLIDE', 'EARTHQUAKE', 'MEDICAL_EMERGENCY'],
      required: true,
      default: 'FLOOD',
    },
    affectedPeople: { type: Number, required: true, min: 1, default: 50 },
    urgency: {
      type: String,
      enum: ['CRITICAL', 'HIGH', 'MODERATE'],
      default: 'CRITICAL',
    },
    requestedSupplies: { type: inventorySchema, required: true },
    fulfilledSupplies: { type: inventorySchema, default: () => ({}) },
    verified: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['OPEN', 'ASSIGNED', 'IN_TRANSIT', 'FULFILLED'],
      default: 'OPEN',
      index: true,
    },
    isSimulation: { type: Boolean, default: false, index: true },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: false },
);

const hazardZoneSchema = new Schema(
  {
    hazardId: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ['FLOODED_ROAD', 'BRIDGE_COLLAPSE', 'STORM_SURGE', 'LANDSLIDE'],
      required: true,
    },
    severity: {
      type: String,
      enum: ['CRITICAL', 'HIGH', 'MODERATE'],
      default: 'CRITICAL',
    },
    polygonCoords: { type: [[Number]], default: [] },
    radiusMeters: { type: Number, default: 1800, min: 50 },
    active: { type: Boolean, default: true, index: true },
    reportedBy: { type: String, default: 'Telemetry Grid' },
    isSimulation: { type: Boolean, default: false, index: true },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: false },
);

const timelineLogSchema = new Schema(
  {
    event: { type: String, required: true },
    actor: { type: String, required: true },
    detail: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false },
);

const dispatchOrderSchema = new Schema(
  {
    orderId: { type: String, required: true, unique: true, index: true },
    sosId: { type: String, required: true, index: true },
    depotId: { type: String, required: true },
    vehicleId: { type: String, required: true },
    allocatedCargo: { type: inventorySchema, required: true },
    routeGeometry: {
      type: {
        type: String,
        default: 'LineString',
      },
      coordinates: { type: [[Number]], default: [] },
      waypoints: { type: [[Number]], default: [] },
      fallbackWaypoints: { type: [[Number]], default: [] },
      instructions: { type: [String], default: [] },
      corridorName: { type: String, default: '' },
      routingSource: { type: String, default: 'osrm' },
    },
    distanceKm: { type: Number, required: true, min: 0 },
    etaMinutes: { type: Number, required: true, min: 1 },
    riskScore: { type: Number, required: true, min: 0, max: 100 },
    agentReasoningTrace: { type: [Schema.Types.Mixed], default: [] },
    humanApprovedBy: { type: String, default: null },
    deliveryOtp: { type: String, required: true },
    status: {
      type: String,
      enum: ['PENDING_APPROVAL', 'DISPATCHED', 'IN_TRANSIT', 'REROUTED', 'DELIVERED'],
      default: 'PENDING_APPROVAL',
      index: true,
    },
    timelineLogs: { type: [timelineLogSchema], default: [] },
    isSimulation: { type: Boolean, default: false, index: true },
    createdAt: { type: Date, default: Date.now },
    depotName: { type: String, default: '' },
    locationName: { type: String, default: '' },
    vehicleCallsign: { type: String, default: '' },
    vehicleType: { type: String, default: '' },
    driverName: { type: String, default: '' },
  },
  { timestamps: false },
);

export const Depot = mongoose.models.Depot || mongoose.model('Depot', depotSchema);
export const Vehicle = mongoose.models.Vehicle || mongoose.model('Vehicle', vehicleSchema);
export const SosRequest =
  mongoose.models.SosRequest || mongoose.model('SosRequest', sosRequestSchema);
export const HazardZone =
  mongoose.models.HazardZone || mongoose.model('HazardZone', hazardZoneSchema);
export const DispatchOrder =
  mongoose.models.DispatchOrder || mongoose.model('DispatchOrder', dispatchOrderSchema);

export const SUPPLY_KEYS = [
  'medicalKits',
  'waterLiters',
  'foodRations',
  'bloodUnits',
  'solarGenerators',
  'tarpaulins',
];

export function normalizeInventory(raw = {}) {
  return {
    medicalKits: Math.max(0, Math.round(Number(raw.medicalKits) || 0)),
    waterLiters: Math.max(
      0,
      Math.round(Number(raw.waterLiters ?? raw.potableWaterLiters) || 0),
    ),
    foodRations: Math.max(0, Math.round(Number(raw.foodRations) || 0)),
    bloodUnits: Math.max(
      0,
      Math.round(Number(raw.bloodUnits ?? raw.traumaBloodUnits) || 0),
    ),
    solarGenerators: Math.max(
      0,
      Math.round(Number(raw.solarGenerators ?? raw.portableGenerators) || 0),
    ),
    tarpaulins: Math.max(0, Math.round(Number(raw.tarpaulins) || 0)),
  };
}
