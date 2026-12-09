import mongoose from 'mongoose';
import {
  Depot,
  DispatchOrder,
  HazardZone,
  SosRequest,
  Vehicle,
} from '../models/DisasterModels.js';

const DB_NAME = 'aegis_relief';

let dbConnected = false;
let lastDbError = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isMongoConnected() {
  return dbConnected && mongoose.connection.readyState === 1;
}

export function getDbHealth({ activeVehicles = 0, openSosCount = 0 } = {}) {
  return {
    dbConnected: isMongoConnected(),
    dbName: DB_NAME,
    lastDbError,
    activeVehicles,
    openSosCount,
  };
}

/**
 * Connects strictly to process.env.MONGODB_URI (database: aegis_relief) with bounded retry logic.
 * Seeds baseline Depots and Rescue Vehicles ONLY if both collections are completely empty.
 * Automatically degrades to in-memory fallback if MONGODB_URI is absent or unreachable.
 */
export async function connectAndSeedMongo(baselineState, options = {}) {
  const uri = process.env.MONGODB_URI?.trim();
  const maxRetries = options.maxRetries ?? 3;

  if (!uri || process.env.USE_MEMORY_STORE === 'true') {
    dbConnected = false;
    lastDbError = uri ? 'In-memory fallback forced' : 'MONGODB_URI not configured';
    return {
      dbConnected: false,
      hydratedState: baselineState,
    };
  }

  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    try {
      if (mongoose.connection.readyState !== 1) {
        await mongoose.connect(uri, {
          dbName: DB_NAME,
          serverSelectionTimeoutMS: 3500,
          connectTimeoutMS: 3500,
        });
      }
      dbConnected = true;
      lastDbError = null;

      await seedBaselineIfEmpty(baselineState);
      const hydratedState = await loadStateFromDb(baselineState);
      return {
        dbConnected: true,
        hydratedState,
      };
    } catch (error) {
      dbConnected = false;
      lastDbError = error?.message || 'MongoDB connection failed';
      if (attempt < maxRetries) {
        await sleep(350 * attempt);
      }
    }
  }

  console.warn(
    `[mongoPersistence] MongoDB Atlas unavailable after ${maxRetries} attempts (${lastDbError}); running in-memory fallback.`,
  );
  return {
    dbConnected: false,
    hydratedState: baselineState,
  };
}

/**
 * Seeds regional depots and rescue vehicles ONLY if both collections are empty.
 */
export async function seedBaselineIfEmpty(baselineState) {
  const [depotCount, vehicleCount] = await Promise.all([
    Depot.countDocuments(),
    Vehicle.countDocuments(),
  ]);

  if (depotCount === 0 && vehicleCount === 0) {
    const tasks = [];
    if (baselineState.depots?.length > 0) {
      tasks.push(Depot.insertMany(baselineState.depots));
    }
    if (baselineState.vehicles?.length > 0) {
      tasks.push(Vehicle.insertMany(baselineState.vehicles));
    }
    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
  }
}

export async function loadStateFromDb(fallbackState) {
  if (!isMongoConnected()) {
    return fallbackState;
  }

  try {
    const [depots, vehicles, sosRequests, hazards, orders] = await Promise.all([
      Depot.find().lean(),
      Vehicle.find().lean(),
      SosRequest.find().sort({ createdAt: -1 }).lean(),
      HazardZone.find({ active: true }).sort({ createdAt: -1 }).lean(),
      DispatchOrder.find().sort({ createdAt: -1 }).lean(),
    ]);

    const latestTrace =
      orders.length > 0 && Array.isArray(orders[0].agentReasoningTrace)
        ? orders[0].agentReasoningTrace
        : fallbackState.lastTrace || [];

    return {
      ...fallbackState,
      depots: depots.length > 0 ? depots : fallbackState.depots,
      vehicles: vehicles.length > 0 ? vehicles : fallbackState.vehicles,
      sosRequests,
      hazards,
      orders,
      lastTrace,
    };
  } catch (error) {
    lastDbError = error?.message || 'Read error';
    return fallbackState;
  }
}

export async function persistSosRequest(sos) {
  if (!isMongoConnected() || !sos) return false;
  try {
    await SosRequest.findOneAndUpdate(
      { sosId: sos.sosId },
      { $set: sos },
      { upsert: true, returnDocument: 'after' },
    );
    return true;
  } catch (error) {
    lastDbError = error?.message;
    return false;
  }
}

export async function persistHazardZone(hazard) {
  if (!isMongoConnected() || !hazard) return false;
  try {
    await HazardZone.findOneAndUpdate(
      { hazardId: hazard.hazardId },
      { $set: hazard },
      { upsert: true, returnDocument: 'after' },
    );
    return true;
  } catch (error) {
    lastDbError = error?.message;
    return false;
  }
}

export async function persistDepotUpdate(depot) {
  if (!isMongoConnected() || !depot) return false;
  try {
    await Depot.findOneAndUpdate(
      { depotId: depot.depotId },
      { $set: depot },
      { upsert: true, returnDocument: 'after' },
    );
    return true;
  } catch (error) {
    lastDbError = error?.message;
    return false;
  }
}

export async function persistVehicleUpdate(vehicle) {
  if (!isMongoConnected() || !vehicle) return false;
  try {
    await Vehicle.findOneAndUpdate(
      { vehicleId: vehicle.vehicleId },
      { $set: vehicle },
      { upsert: true, returnDocument: 'after' },
    );
    return true;
  } catch (error) {
    lastDbError = error?.message;
    return false;
  }
}

export async function persistDispatchOrders(orders = []) {
  if (!isMongoConnected() || orders.length === 0) return false;
  try {
    await DispatchOrder.bulkWrite(
      orders.map((order) => ({
        updateOne: {
          filter: { orderId: order.orderId },
          update: { $set: order },
          upsert: true,
        },
      })),
    );
    return true;
  } catch (error) {
    lastDbError = error?.message;
    return false;
  }
}

export async function persistFullOperationalState(state) {
  if (!isMongoConnected() || !state) return false;
  try {
    const tasks = [];
    if (state.depots?.length > 0) {
      tasks.push(
        Depot.bulkWrite(
          state.depots.map((d) => ({
            updateOne: { filter: { depotId: d.depotId }, update: { $set: d }, upsert: true },
          })),
        ),
      );
    }
    if (state.vehicles?.length > 0) {
      tasks.push(
        Vehicle.bulkWrite(
          state.vehicles.map((v) => ({
            updateOne: { filter: { vehicleId: v.vehicleId }, update: { $set: v }, upsert: true },
          })),
        ),
      );
    }
    if (state.sosRequests?.length > 0) {
      tasks.push(
        SosRequest.bulkWrite(
          state.sosRequests.map((s) => ({
            updateOne: { filter: { sosId: s.sosId }, update: { $set: s }, upsert: true },
          })),
        ),
      );
    }
    if (state.hazards?.length > 0) {
      tasks.push(
        HazardZone.bulkWrite(
          state.hazards.map((h) => ({
            updateOne: { filter: { hazardId: h.hazardId }, update: { $set: h }, upsert: true },
          })),
        ),
      );
    }
    if (state.orders?.length > 0) {
      tasks.push(persistDispatchOrders(state.orders));
    }
    await Promise.all(tasks);
    return true;
  } catch (error) {
    lastDbError = error?.message;
    return false;
  }
}

export async function clearSimulationRecordsFromDb(freedVehicles = []) {
  if (!isMongoConnected()) return false;
  try {
    const tasks = [
      SosRequest.deleteMany({ isSimulation: true }),
      HazardZone.deleteMany({ isSimulation: true }),
      DispatchOrder.deleteMany({ isSimulation: true }),
    ];
    if (freedVehicles.length > 0) {
      tasks.push(
        Vehicle.bulkWrite(
          freedVehicles.map((v) => ({
            updateOne: { filter: { vehicleId: v.vehicleId }, update: { $set: v } },
          })),
        ),
      );
    }
    await Promise.all(tasks);
    return true;
  } catch (error) {
    lastDbError = error?.message;
    return false;
  }
}
