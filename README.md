# AegisRelief AI — Field-Ready Emergency Logistics & Multi-Agent Command Platform

**AegisRelief AI** is a production-grade disaster response and relief supply chain platform engineered for **Google Cloud Run** and **MongoDB Atlas**. It combines **4 collaborative Gemini 2.5 Flash agents**, live **Open-Meteo weather telemetry**, real **OSRM road routing**, **Human-in-the-Loop (HITL)** dispatch approval, and role-based interfaces for **Command Operators**, **Citizens (`/sos`)**, and **Field Drivers (`/driver`)**.

---

## System Architecture

```mermaid
flowchart TB
    subgraph Client["Role-Based React 18 + Leaflet UI (dist/)"]
        CC["Command Center (/) \n HITL Approval, Sandbox, Depot Manager"]
        SOS["Citizen SOS Portal (/sos)\nBrowser GPS + Live Ticket Tracker"]
        DRV["Field Driver Console (/driver)\nGPS Stream, Hazard Report, 4-Digit OTP"]
    end

    subgraph Server["Express 5 Operational Server (Port 8080)"]
        API["REST Gateway + Helmet + RateLimit + Operator PIN Auth"]
        Orch["4-Agent Orchestrator (server/agents/orchestrator.js)"]
        W["Weather Service (Open-Meteo)"]
        R["Routing Service (OSRM Driving API)"]
        DB["MongoDB Persistence (Mongoose: aegis_relief)"]
    end

    Client <-->|/api/*| API
    API --> Orch
    Orch --> W
    Orch --> R
    Orch <--> DB
    DB <-->|Retry + Fallback| Atlas[(MongoDB Atlas\nDepots, Vehicles, SOS, Hazards, Orders)]
    Orch -.->|Structured JSON| Gemini["Google Gemini 2.5 Flash"]
```

---

## MongoDB Atlas Collections (`server/models/DisasterModels.js`)

1. **`Depot`:** `depotId`, `name`, `region`, `lat`, `lng`, `contactPhone`, `inventory` (`medicalKits`, `waterLiters`, `foodRations`, `bloodUnits`, `solarGenerators`, `tarpaulins`), `lowStockThreshold`, `updatedAt`.
2. **`Vehicle`:** `vehicleId`, `callsign`, `driverName`, `driverPhone`, `vehicleType` (`4x4_TRUCK`, `AMPHIBIOUS_VAN`, `MEDICAL_DRONE`, `AMBULANCE`), `payloadCapacityKg`, `terrainRating`, `lat`, `lng`, `heading`, `speedKmh`, `fuelPercent`, `status`, `activeOrderId`, `lastPingAt`.
3. **`SosRequest`:** `sosId`, `reporterName`, `reporterPhone`, `locationName`, `lat`, `lng`, `disasterType`, `affectedPeople`, `urgency`, `requestedSupplies`, `verified`, `status`, `createdAt`.
4. **`HazardZone`:** `hazardId`, `title`, `type` (`FLOODED_ROAD`, `BRIDGE_COLLAPSE`, `STORM_SURGE`, `LANDSLIDE`), `severity`, `polygonCoords`, `radiusMeters`, `active`, `reportedBy`, `createdAt`.
5. **`DispatchOrder`:** `orderId`, `sosId`, `depotId`, `vehicleId`, `allocatedCargo`, `routeGeometry`, `distanceKm`, `etaMinutes`, `riskScore`, `agentReasoningTrace`, `humanApprovedBy`, `deliveryOtp`, `status`, `timelineLogs`.

*(Baseline depots and rescue vehicles are seeded automatically ONLY when the database is completely empty. Simulated records are strictly tagged `isSimulation: true`.)*

---

## Local Setup & Verification

```bash
cp .env.example .env
npm install
npm run build
npm test
npm start
# Open http://localhost:8080 (or /sos and /driver)
```

### Default Operator Testing Credentials
- **Operator PIN:** `2026` (or click **"Demo Operator Access"** in the top command bar)

---

## Google Cloud Run Deployment

```bash
gcloud run deploy aegis-relief-ai \
  --source . \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --port 8080 \
  --set-env-vars "NODE_ENV=production" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest,MONGODB_URI=MONGODB_URI:latest,OPERATOR_TOKEN=OPERATOR_TOKEN:latest"
```
