import mongoose from 'mongoose';
import {
  Depot,
  DispatchOrder,
  SosRequest,
  Vehicle,
  fromDepotDoc,
  fromOrderDoc,
  fromSosDoc,
  fromVehicleDoc,
  toDepotDoc,
  toOrderDoc,
  toSosDoc,
  toVehicleDoc,
} from '../models/DisasterModels.js';

const DB_NAME = 'aegis_relief';

let isConnected = false;
let lastDbError = null;

export function isMongoConnected() {
  return isConnected && mongoose.connection.readyState === 1;
}

export function getPersistenceStatus() {
  return {
    backend: isMongoConnected() ? 'mongodb-atlas' : 'in-memory-fallback',
    dbName: DB_NAME,
    connected: isMongoConnected(),
    uriConfigured: Boolean(process.env.MONGODB_URI?.trim()),
    lastError: lastDbError,
  };
}

/**
 * Connects to MongoDB Atlas using process.env.MONGODB_URI (database: aegis_relief).
 * Seeds Depot, Vehicle, and SosRequest collections ONLY when empty.
 * Falls back gracefully to in-memory seed data if URI is missing or unreachable.
 */
export async function connectAndSeedMongo(seedState) {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri || process.env.USE_MEMORY_STORE === 'true') {
    isConnected = false;
    lastDbError = uri ? 'Memory fallback forced' : 'MONGODB_URI not configured';
    return {
      connected: false,
      backend: 'in-memory-fallback',
      hydratedState: seedState,
    };
  }

  try {
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(uri, {
        dbName: DB_NAME,
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
      });
    }
    isConnected = true;
    lastDbError = null;

    await seedEmptyCollections(seedState);
    const hydratedState = await loadStateFromMongo(seedState);

    return {
      connected: true,
      backend: 'mongodb-atlas',
      hydratedState,
    };
  } catch (error) {
    isConnected = false;
    lastDbError = error?.message || 'MongoDB connection error';
    console.warn(
      `[mongoPersistence] MongoDB Atlas unavailable (${lastDbError}); continuing with in-memory fallback.`,
    );
    return {
      connected: false,
      backend: 'in-memory-fallback',
      hydratedState: seedState,
    };
  }
}

/**
 * Seeds initial depots, vehicles, and baseline SOS zones only when collections are empty.
 */
export async function seedEmptyCollections(seedState) {
  const [depotCount, vehicleCount, sosCount] = await Promise.all([
    Depot.countDocuments(),
    Vehicle.countDocuments(),
    SosRequest.countDocuments(),
  ]);

  const ops = [];
  if (depotCount === 0 && seedState.depots?.length > 0) {
    ops.push(Depot.insertMany(seedState.depots.map(toDepotDoc)));
  }
  if (vehicleCount === 0 && seedState.vehicles?.length > 0) {
    ops.push(Vehicle.insertMany(seedState.vehicles.map(toVehicleDoc)));
  }
  if (sosCount === 0 && seedState.shelters?.length > 0) {
    ops.push(SosRequest.insertMany(seedState.shelters.map(toSosDoc)));
  }

  if (ops.length > 0) {
    await Promise.all(ops);
  }
}

/**
 * Hydrates runtime tactical state from persisted MongoDB Atlas collections.
 */
export async function loadStateFromMongo(fallbackSeedState) {
  if (!isMongoConnected()) {
    return fallbackSeedState;
  }

  try {
    const [depotDocs, vehicleDocs, sosDocs, orderDocs] = await Promise.all([
      Depot.find().lean(),
      Vehicle.find().lean(),
      SosRequest.find().sort({ createdAt: -1 }).lean(),
      DispatchOrder.find().sort({ createdAt: -1 }).lean(),
    ]);

    const latestTrace =
      orderDocs.length > 0 && Array.isArray(orderDocs[0].agentLogs)
        ? orderDocs[0].agentLogs
        : fallbackSeedState.lastTrace || [];

    return {
      ...fallbackSeedState,
      depots: depotDocs.length > 0 ? depotDocs.map(fromDepotDoc) : fallbackSeedState.depots,
      vehicles:
        vehicleDocs.length > 0 ? vehicleDocs.map(fromVehicleDoc) : fallbackSeedState.vehicles,
      shelters: sosDocs.length > 0 ? sosDocs.map(fromSosDoc) : fallbackSeedState.shelters,
      orders: orderDocs.map(fromOrderDoc),
      lastTrace,
    };
  } catch (error) {
    console.warn('[mongoPersistence] Read failed, using fallback state:', error?.message);
    return fallbackSeedState;
  }
}

/**
 * Persists a newly submitted SOS request to MongoDB Atlas.
 */
export async function saveSosRequestToDb(shelter) {
  if (!isMongoConnected() || !shelter) return false;
  try {
    const doc = toSosDoc(shelter);
    await SosRequest.findOneAndUpdate(
      { sosId: doc.sosId },
      { $set: doc },
      { upsert: true, returnDocument: 'after' },
    );
    return true;
  } catch (error) {
    console.warn('[mongoPersistence] Failed to save SosRequest:', error?.message);
    return false;
  }
}

/**
 * Persists 4-agent orchestration results:
 * - Updated depot inventory deductions
 * - Vehicle assignments & coordinates
 * - Updated SOS shelter fulfillment & statuses
 * - Dispatch orders with embedded 4-agent reasoning logs (agentLogs)
 */
export async function saveOrchestrationResultsToDb({
  updatedState,
  newOrders = [],
  agentTrace = [],
}) {
  if (!isMongoConnected() || !updatedState) return false;

  try {
    const depotOps = (updatedState.depots || []).map((depot) => {
      const doc = toDepotDoc(depot);
      return {
        updateOne: {
          filter: { depotId: doc.depotId },
          update: { $set: doc },
          upsert: true,
        },
      };
    });

    const vehicleOps = (updatedState.vehicles || []).map((vehicle) => {
      const doc = toVehicleDoc(vehicle);
      return {
        updateOne: {
          filter: { vehicleId: doc.vehicleId },
          update: { $set: doc },
          upsert: true,
        },
      };
    });

    const sosOps = (updatedState.shelters || []).map((shelter) => {
      const doc = toSosDoc(shelter);
      return {
        updateOne: {
          filter: { sosId: doc.sosId },
          update: { $set: doc },
          upsert: true,
        },
      };
    });

    const orderOps = (newOrders || []).map((order) => {
      const doc = toOrderDoc(order, agentTrace);
      return {
        updateOne: {
          filter: { orderId: doc.orderId },
          update: { $set: doc },
          upsert: true,
        },
      };
    });

    const tasks = [];
    if (depotOps.length > 0) tasks.push(Depot.bulkWrite(depotOps));
    if (vehicleOps.length > 0) tasks.push(Vehicle.bulkWrite(vehicleOps));
    if (sosOps.length > 0) tasks.push(SosRequest.bulkWrite(sosOps));
    if (orderOps.length > 0) tasks.push(DispatchOrder.bulkWrite(orderOps));

    await Promise.all(tasks);
    return true;
  } catch (error) {
    console.warn('[mongoPersistence] Failed to persist orchestration batch:', error?.message);
    return false;
  }
}

/**
 * Marks a DispatchOrder as DELIVERED and returns the vehicle to AVAILABLE in MongoDB.
 */
export async function markOrderDeliveredInDb(orderId, updatedVehicle = null) {
  if (!isMongoConnected()) return false;
  try {
    const tasks = [
      DispatchOrder.findOneAndUpdate(
        { orderId },
        { $set: { status: 'DELIVERED' } },
      ),
    ];
    if (updatedVehicle) {
      const vDoc = toVehicleDoc(updatedVehicle);
      tasks.push(
        Vehicle.findOneAndUpdate(
          { vehicleId: vDoc.vehicleId },
          { $set: vDoc },
        ),
      );
    }
    await Promise.all(tasks);
    return true;
  } catch (error) {
    console.warn('[mongoPersistence] Failed to mark order delivered:', error?.message);
    return false;
  }
}

/**
 * Resets MongoDB collections cleanly back to baseline seed records for demo resets.
 */
export async function resetMongoToSeed(seedState) {
  if (!isMongoConnected()) return false;
  try {
    await Promise.all([
      Depot.deleteMany({}),
      Vehicle.deleteMany({}),
      SosRequest.deleteMany({}),
      DispatchOrder.deleteMany({}),
    ]);
    await seedEmptyCollections(seedState);
    return true;
  } catch (error) {
    console.warn('[mongoPersistence] Failed to reset MongoDB collections:', error?.message);
    return false;
  }
}
