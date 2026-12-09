/**
 * Realistic multi-zone coastal cyclone & flash-flood seed dataset for AegisRelief AI.
 * Models 3 critical SOS shelters, 4 regional supply depots, 5 GPS-tracked relief vehicles,
 * 3 hazard polygons, and 2 blocked highway corridors across the Tampa Bay coastal region.
 */

export const BASE_WEATHER_TELEMETRY = {
  stormName: 'Cyclone Nadia (Category 3 Landfall)',
  updatedAt: new Date().toISOString(),
  rainfallMmHr: 94,
  windSpeedKmh: 118,
  maxFloodDepthMeters: 1.9,
  landslideRisk: 'HIGH',
  advisory:
    'Severe coastal storm surge and flash flooding across Old Tampa Bay causeways; I-275 Howard Frankland & Gandy Bridge corridors impassable.',
};

export function createInitialSeedState() {
  const now = new Date().toISOString();

  const shelters = [
    {
      id: 'shelter-mercy-01',
      name: 'St. Jude Coastal Medical Center (Trauma & ICU)',
      type: 'Hospital / Trauma Center',
      lat: 27.771,
      lng: -82.638,
      severity: 'CRITICAL',
      evacuees: 420,
      status: 'SOS_CRITICAL',
      disasterType: 'Coastal Storm Surge & Power Grid Loss',
      demand: {
        medicalKits: 60,
        potableWaterLiters: 1800,
        foodRations: 900,
        traumaBloodUnits: 45,
        portableGenerators: 3,
      },
      fulfilled: {
        medicalKits: 0,
        potableWaterLiters: 0,
        foodRations: 0,
        traumaBloodUnits: 0,
        portableGenerators: 0,
      },
      reportedAt: now,
    },
    {
      id: 'shelter-bayfront-02',
      name: 'Bayfront Civic Evacuation Shelter',
      type: 'Emergency Shelter',
      lat: 27.895,
      lng: -82.512,
      severity: 'CRITICAL',
      evacuees: 680,
      status: 'SOS_CRITICAL',
      disasterType: 'Flash Flood Isolation',
      demand: {
        medicalKits: 40,
        potableWaterLiters: 2600,
        foodRations: 1400,
        traumaBloodUnits: 10,
        portableGenerators: 2,
      },
      fulfilled: {
        medicalKits: 0,
        potableWaterLiters: 0,
        foodRations: 0,
        traumaBloodUnits: 0,
        portableGenerators: 0,
      },
      reportedAt: now,
    },
    {
      id: 'shelter-harbor-03',
      name: 'North Harbor Community Field Hospital',
      type: 'Field Hospital',
      lat: 27.968,
      lng: -82.585,
      severity: 'HIGH',
      evacuees: 290,
      status: 'SOS_HIGH',
      disasterType: 'Wind Shear & Road Washout',
      demand: {
        medicalKits: 35,
        potableWaterLiters: 1200,
        foodRations: 650,
        traumaBloodUnits: 20,
        portableGenerators: 2,
      },
      fulfilled: {
        medicalKits: 0,
        potableWaterLiters: 0,
        foodRations: 0,
        traumaBloodUnits: 0,
        portableGenerators: 0,
      },
      reportedAt: now,
    },
  ];

  const depots = [
    {
      id: 'depot-central-01',
      name: 'Tampa Inland Logistics Hub (Central)',
      lat: 28.018,
      lng: -82.392,
      status: 'OPERATIONAL',
      elevationMeters: 18,
      inventory: {
        medicalKits: 75,
        potableWaterLiters: 3200,
        foodRations: 1800,
        traumaBloodUnits: 30,
        portableGenerators: 4,
      },
    },
    {
      id: 'depot-north-02',
      name: 'Northside Medical & Cold-Chain Warehouse',
      lat: 28.055,
      lng: -82.485,
      status: 'OPERATIONAL',
      elevationMeters: 21,
      inventory: {
        medicalKits: 90,
        potableWaterLiters: 1500,
        foodRations: 900,
        traumaBloodUnits: 55,
        portableGenerators: 2,
      },
    },
    {
      id: 'depot-east-03',
      name: 'Brandon Regional Reserve Staging Yard',
      lat: 27.938,
      lng: -82.295,
      status: 'OPERATIONAL',
      elevationMeters: 24,
      inventory: {
        medicalKits: 50,
        potableWaterLiters: 4000,
        foodRations: 2400,
        traumaBloodUnits: 15,
        portableGenerators: 5,
      },
    },
    {
      id: 'depot-south-04',
      name: 'Manatee Heli-Port & Coastal Airfield',
      lat: 27.585,
      lng: -82.555,
      status: 'OPERATIONAL',
      elevationMeters: 15,
      inventory: {
        medicalKits: 45,
        potableWaterLiters: 1100,
        foodRations: 700,
        traumaBloodUnits: 25,
        portableGenerators: 2,
      },
    },
  ];

  const vehicles = [
    {
      id: 'veh-truck-01',
      callsign: 'Atlas-4 Heavy 4x4 Convoy',
      type: '4x4 Heavy Truck',
      terrainRating: 'high-clearance-flood',
      capacityScore: 100,
      fuelMarginPct: 84,
      speedKmh: 58,
      lat: 28.015,
      lng: -82.395,
      homeDepotId: 'depot-central-01',
      status: 'AVAILABLE',
      driver: 'Capt. Elena Rostova',
      assignedOrderId: null,
    },
    {
      id: 'veh-amphib-02',
      callsign: 'Triton-2 Amphibious Rescue Van',
      type: 'Amphibious Rescue Van',
      terrainRating: 'amphibious',
      capacityScore: 75,
      fuelMarginPct: 79,
      speedKmh: 46,
      lat: 27.939,
      lng: -82.297,
      homeDepotId: 'depot-east-03',
      status: 'AVAILABLE',
      driver: 'Sgt. Marcus Vance',
      assignedOrderId: null,
    },
    {
      id: 'veh-drone-03',
      callsign: 'MedWing-X1 Autonomous Medical Drone',
      type: 'Medical Drone',
      terrainRating: 'aerial-all-weather',
      capacityScore: 35,
      fuelMarginPct: 92,
      speedKmh: 95,
      lat: 28.053,
      lng: -82.482,
      homeDepotId: 'depot-north-02',
      status: 'AVAILABLE',
      driver: 'Autonomous Flight AI',
      assignedOrderId: null,
    },
    {
      id: 'veh-truck-04',
      callsign: 'Vanguard-7 All-Terrain Supply Rig',
      type: '4x4 Heavy Truck',
      terrainRating: 'high-clearance-flood',
      capacityScore: 95,
      fuelMarginPct: 88,
      speedKmh: 56,
      lat: 28.057,
      lng: -82.487,
      homeDepotId: 'depot-north-02',
      status: 'AVAILABLE',
      driver: 'Lt. Priya Nair',
      assignedOrderId: null,
    },
    {
      id: 'veh-amphib-05',
      callsign: 'Osprey-5 Amphibious Carrier',
      type: 'Amphibious Rescue Van',
      terrainRating: 'amphibious',
      capacityScore: 70,
      fuelMarginPct: 81,
      speedKmh: 48,
      lat: 27.586,
      lng: -82.553,
      homeDepotId: 'depot-south-04',
      status: 'AVAILABLE',
      driver: 'Cpl. Devon Brooks',
      assignedOrderId: null,
    },
  ];

  const hazards = [
    {
      id: 'haz-flood-01',
      name: 'Old Tampa Bay Storm Surge Zone',
      type: 'FLASH_FLOOD',
      severity: 'CRITICAL',
      rainfallMmHr: 94,
      windSpeedKmh: 118,
      floodDepthMeters: 1.9,
      advisory: '1.9m tidal surge flooding low-lying I-275 causeway decks.',
      polygon: [
        [27.962, -82.615],
        [27.962, -82.532],
        [27.892, -82.532],
        [27.892, -82.615],
      ],
    },
    {
      id: 'haz-storm-02',
      name: 'Gandy Corridor Wind Shear & Flooding',
      type: 'SEVERE_STORM',
      severity: 'HIGH',
      rainfallMmHr: 68,
      windSpeedKmh: 105,
      floodDepthMeters: 0.9,
      advisory: '105 km/h crosswinds; high-profile ground vehicles prohibited.',
      polygon: [
        [27.892, -82.628],
        [27.892, -82.548],
        [27.848, -82.548],
        [27.848, -82.628],
      ],
    },
    {
      id: 'haz-landslide-03',
      name: 'Courtney Campbell Embankment Washout',
      type: 'LANDSLIDE_WASHOUT',
      severity: 'CRITICAL',
      rainfallMmHr: 82,
      windSpeedKmh: 92,
      floodDepthMeters: 1.3,
      advisory: 'Roadbed collapse detected on SR-60 west approach.',
      polygon: [
        [27.984, -82.665],
        [27.984, -82.605],
        [27.958, -82.605],
        [27.958, -82.665],
      ],
    },
  ];

  const blockedCorridors = [
    {
      id: 'corridor-howard-frankland',
      name: 'I-275 Howard Frankland Causeway',
      severity: 'CRITICAL',
      reason: 'Storm surge inundation (1.9m depth) & bridge sensor alert',
      coordinates: [
        [27.946, -82.535],
        [27.916, -82.568],
        [27.878, -82.602],
        [27.852, -82.626],
      ],
    },
    {
      id: 'corridor-gandy-bridge',
      name: 'US-92 Gandy Bridge Corridor',
      severity: 'HIGH',
      reason: 'Severe 105+ km/h crosswinds & washed-out east approach',
      coordinates: [
        [27.891, -82.535],
        [27.876, -82.578],
        [27.861, -82.624],
      ],
    },
  ];

  return {
    weatherTelemetry: { ...BASE_WEATHER_TELEMETRY, updatedAt: now },
    shelters,
    depots,
    vehicles,
    hazards,
    blockedCorridors,
    orders: [],
    lastTrace: [],
  };
}

/**
 * Dynamic mid-transit road collapse hazard injected by the interactive Judge control.
 */
export function buildMidRouteCollapseEvent(activeOrder = null) {
  const targetPoint = activeOrder?.routeWaypoints?.[1] || [27.79, -82.42];
  const lat = Number(targetPoint[0]) || 27.79;
  const lng = Number(targetPoint[1]) || -82.42;

  return {
    hazard: {
      id: `haz-collapse-${Date.now().toString(36)}`,
      name: 'Sudden Arterial Bridge & Culvert Collapse',
      type: 'ROAD_COLLAPSE',
      severity: 'CRITICAL',
      rainfallMmHr: 112,
      windSpeedKmh: 126,
      floodDepthMeters: 2.2,
      advisory: 'Emergency structural collapse detected along primary bypass segment.',
      polygon: [
        [lat + 0.024, lng - 0.028],
        [lat + 0.024, lng + 0.028],
        [lat - 0.024, lng + 0.028],
        [lat - 0.024, lng - 0.028],
      ],
    },
    corridor: {
      id: `corridor-collapse-${Date.now().toString(36)}`,
      name: 'Primary Bypass Segment (Collapsed)',
      severity: 'CRITICAL',
      reason: 'Sudden culvert collapse & flash-flood surge mid-transit',
      coordinates: [
        [lat + 0.022, lng - 0.025],
        [lat, lng],
        [lat - 0.022, lng + 0.025],
      ],
    },
  };
}
