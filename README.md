# AegisRelief AI — Autonomous Multi-Agent Disaster Supply Chain Command

**AegisRelief AI** is a full-stack emergency response and disaster supply chain orchestration platform engineered for **Google Cloud Run**. It coordinates four sequential AI agents powered by the official `@google/genai` SDK (`gemini-2.5-flash` with structured JSON `responseSchema`) alongside an interactive dark-mode **Leaflet (OpenStreetMap)** tactical command map.

---

## Google Cloud & Multi-Agent Architecture

```mermaid
flowchart TB
    subgraph CloudRun["Google Cloud Run Container (Port 8080)"]
        UI["React 18 + Vite + Tailwind + Leaflet Map (dist/)"] -->|REST /api/*| API["Express 5 Security & API Server (server/index.js)"]
        API --> Orch["4-Agent Orchestrator (server/agents/orchestrator.js)"]
        API <-->|Mongoose ODM (db: aegis_relief)| DB["MongoDB Persistence (server/db/mongoPersistence.js)"]
        Orch --> A1["Agent 1: WeatherHazardAgent\nTelemetry, Hazard Polygons & SOS Prioritization"]
        A1 --> A2["Agent 2: InventoryAllocationAgent\nMulti-Depot Shortage Solver & Fleet Matching"]
        A2 --> A3["Agent 3: SafeRouteAgent\nFlood-Safe Primary/Fallback Corridors & Risk Score"]
        A3 --> A4["Agent 4: DispatchCoordinatorAgent\nREL-2026-XXXX Manifests, Protocols & Alerts"]
        Orch -.->|Structured JSON responseSchema| Gemini["Google Gemini API\n(gemini-2.5-flash)"]
        Orch -.->|Offline / Rate-Limit Fallback| Sim["Deterministic Tactical Simulator"]
    end
    DB <-->|Atlas URI or Memory Fallback| Atlas[(MongoDB Atlas\naegis_relief)]
    UI -->|Dark-Themed Map Tiles| OSM["OpenStreetMap Tile Servers"]
```

### Collaborative 4-Agent Workflow

1. **`WeatherHazardAgent` (`server/agents/weatherHazardAgent.js`):**
   Evaluates rainfall (mm/hr), wind speed (km/h), storm surge flood depth (m), hazard polygons, and blocked highways. Outputs severity (`CRITICAL`/`HIGH`/`MODERATE`), blocked road segments, and prioritized SOS shelters.
2. **`InventoryAllocationAgent` (`server/agents/inventoryAllocationAgent.js`):**
   Queries all regional relief depots (`medicalKits`, `potableWaterLiters`, `foodRations`, `traumaBloodUnits`, `portableGenerators`), resolves single-depot shortages via multi-depot split consignments, and assigns terrain-rated vehicles (`4x4 Heavy Truck`, `Amphibious Rescue Van`, `Medical Drone`).
3. **`SafeRouteAgent` (`server/agents/safeRouteAgent.js`):**
   Computes flood-avoiding primary and fallback delivery corridors around hazard polygons and collapsed bridges, returning turn-by-turn directions, distance, ETA, fuel/battery margin, and hazard risk index (`0–100`).
4. **`DispatchCoordinatorAgent` (`server/agents/dispatchCoordinatorAgent.js`):**
   Generates verifiable digital relief manifests (`REL-2026-XXXX`), driver briefings, shelter receiving protocols, and emergency broadcast alerts—and supports live mid-transit re-routing (`REROUTED`) upon sudden road collapse.

---

## Key Interactive Judge Features

- **⚡ Run Autonomous Disaster Simulation (Judge Demo):** Injects Cyclone Nadia coastal flooding (3 critical SOS shelters, 4 depots, 5 GPS-tracked vehicles, 2 blocked bridges) and runs all 4 agents sequentially with live reasoning logs and animated moving vehicles.
- **Trigger Mid-Route Road Collapse:** Dynamically injects an arterial culvert/bridge collapse along an active route mid-transit, forcing all 4 agents to re-evaluate hazards, re-allocate stock, and re-route the convoy in real time.
- **Interactive Tactical Map & Node Inspection:** Click any blue Supply Depot, pulsing red SOS Shelter, or moving vehicle marker (or use the keyboard-accessible quick-inspect bar) to examine live SKU stock levels, demand fulfillment bars, and driver manifests.
- **Crisis Injection & Weather Telemetry Drawer:** Submit custom Emergency SOS requests and adjust rainfall, wind speed, and flood surge sliders.
- **Multi-Agent Reasoning Console & JSON Inspector:** Inspect step latencies, confidence scores, plain-English tactical explanations, and raw input/output JSON payloads passed between Agent 1 → 2 → 3 → 4.

---

## Repository Structure

```text
├── frontend/
│   ├── index.html
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx
│       ├── api.js
│       └── components/
│           ├── TacticalMap.jsx
│           ├── AgentPipelinePanel.jsx
│           ├── DepotInventoryModal.jsx
│           ├── SosRequestForm.jsx
│           └── DispatchLedger.jsx
├── server/
│   ├── index.js
│   ├── db/
│   │   └── mongoPersistence.js
│   ├── models/
│   │   └── DisasterModels.js
│   ├── data/
│   │   └── disasterSeedData.js
│   └── agents/
│       ├── geminiClient.js
│       ├── weatherHazardAgent.js
│       ├── inventoryAllocationAgent.js
│       ├── safeRouteAgent.js
│       ├── dispatchCoordinatorAgent.js
│       └── orchestrator.js
├── tests/
│   └── aegis.test.js
├── Dockerfile
├── .dockerignore
├── .env.example
└── package.json
```

---

## Local Setup & Verification

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment (Optional)
```bash
cp .env.example .env
# Optional: set GEMINI_API_KEY=... and MONGODB_URI=... (aegis_relief database)
# If omitted or unreachable, AegisRelief AI automatically runs with deterministic tactical & in-memory seed fallbacks
```

### 3. Build, Test, and Start Server
```bash
npm run build
npm test
npm start
# Open http://localhost:8080
```

---

## Google Cloud Run Deployment

### Build & Deploy with Cloud Build / `gcloud`
```bash
gcloud run deploy aegis-relief-ai \
  --source . \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --port 8080 \
  --set-env-vars "NODE_ENV=production" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest"
```

### Local Docker Verification
```bash
docker build -t aegis-relief-ai .
docker run -p 8080:8080 -e GEMINI_API_KEY=your_key aegis-relief-ai
```
