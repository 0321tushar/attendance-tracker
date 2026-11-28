# TrackDesk — Field & Office Staff Attendance Tracker

A client-ready workforce attendance tracker built with **React, Vite, Tailwind CSS, Leaflet (OpenStreetMap), Express, and SQLite**. Supports both **office check-ins** (with headquarters geofence verification) and **field staff tracking** (planned destinations, live GPS checkpoints, daily route trails, and end-of-shift clock-out + logout).

## Core Capabilities

- **Role-Based Access Control (JWT):**
  - **Admin:** Live map across all staff, full attendance logs & CSV/PDF reports, staff directory CRUD, and headquarters geofence/shift policy settings.
  - **Manager:** Live map and field route tracking for their department, attendance logs, and team roster view.
  - **Employee (Office / Field):** Clock in (`In Office` or `On Field`), enter planned destination, log field stops/locations throughout the day, and **Clock Out** or **Clock Out & Logout** when work is over.
- **Live Field & Office Map:** Interactive OpenStreetMap view showing HQ geofence perimeter, active field vs. office markers, and numbered route polylines (`1 -> 2 -> 3`) for field visits.

## Run Locally

```bash
npm run install:all
npm run dev
```

- Web App: `http://localhost:5173`
- API Server: `http://localhost:4000`

### Demo Accounts (`Password123!`)
- **Admin:** `admin@meridian.demo`
- **Manager:** `manager@meridian.demo`
- **Field Staff:** `field@meridian.demo`
- **Office Staff:** `office@meridian.demo`
