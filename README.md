# TrackDesk — Field & Office Staff Attendance Tracker

A client-ready workforce attendance tracker built with **React, Vite, Tailwind CSS, Leaflet (OpenStreetMap), Express, and SQLite**. Supports both **office check-ins** (with headquarters geofence verification) and **field staff tracking** (contact person name, phone, address, customer location, live GPS checkpoints, daily route trails, and end-of-shift clock-out + logout).

## Roles

- **Employee:** Clock in (`In Office` or `On Field`), enter customer contact name, phone, address, and location where to go, log field stops throughout the day, view personal attendance logs, and **Clock Out** or **Clock Out & Logout** when work is over.
- **Admin:** Live Field & Office Map across all staff, full attendance logs & CSV/PDF reports, staff directory management (`Employee` or `Admin`), and headquarters geofence & shift policy settings.

## Run Locally

```bash
npm run install:all
npm run dev
```

- Web App: `http://localhost:5173`
- API Server: `http://localhost:4000`

### Demo Accounts (`Password123!`)
- **Employee:** `employee@meridian.demo`
- **Admin:** `admin@meridian.demo`
