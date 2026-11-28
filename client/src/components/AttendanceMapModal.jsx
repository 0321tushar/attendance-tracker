import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { MapPin, Navigation, Clock, User } from 'lucide-react';
import Modal from './Modal';
import { formatReadableDate, formatTime } from '../lib/format';

export default function AttendanceMapModal({ record, onClose }) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);

  const hasCoords =
    (record?.check_in_lat && record?.check_in_lng) ||
    (record?.check_out_lat && record?.check_out_lng) ||
    (record?.stops && record.stops.length > 0);

  useEffect(() => {
    if (!record || !mapContainerRef.current || mapInstanceRef.current) return;

    const inLat = record.check_in_lat ? Number(record.check_in_lat) : null;
    const inLng = record.check_in_lng ? Number(record.check_in_lng) : null;
    const outLat = record.check_out_lat ? Number(record.check_out_lat) : null;
    const outLng = record.check_out_lng ? Number(record.check_out_lng) : null;

    const initialLat = inLat || outLat || 28.6315;
    const initialLng = inLng || outLng || 77.2167;

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLng],
      zoom: 13,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    const latLngs = [];

    // 1. Punch-In Marker (Green)
    if (inLat && inLng) {
      const inMarker = L.circleMarker([inLat, inLng], {
        radius: 9,
        fillColor: '#10B981',
        color: '#065F46',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.9,
      }).addTo(layerGroup);

      inMarker.bindPopup(`
        <div style="font-family: sans-serif; font-size: 12px; line-height: 1.4;">
          <strong style="color: #065F46;">Punch-In Location</strong><br/>
          <strong>Time:</strong> ${record.check_in_at ? formatTime(record.check_in_at) : 'N/A'}<br/>
          <strong>Address:</strong> ${record.check_in_address || 'GPS Coordinates'}<br/>
          <small style="color: #64748B;">Lat: ${inLat.toFixed(5)}, Lng: ${inLng.toFixed(5)}</small>
        </div>
      `);
      latLngs.push([inLat, inLng]);
    }

    // 2. Field Stops Markers (Blue)
    if (record.stops && record.stops.length > 0) {
      record.stops.forEach((stop, idx) => {
        const sLat = Number(stop.latitude);
        const sLng = Number(stop.longitude);
        if (Number.isFinite(sLat) && Number.isFinite(sLng)) {
          const stopMarker = L.circleMarker([sLat, sLng], {
            radius: 7,
            fillColor: '#3B82F6',
            color: '#1E40AF',
            weight: 2,
            opacity: 1,
            fillOpacity: 0.85,
          }).addTo(layerGroup);

          stopMarker.bindPopup(`
            <div style="font-family: sans-serif; font-size: 12px; line-height: 1.4;">
              <strong style="color: #1E40AF;">Stop #${idx + 1}: ${stop.destination_name}</strong><br/>
              <strong>Purpose:</strong> ${stop.purpose || 'Field check'}<br/>
              <strong>Time:</strong> ${formatTime(stop.recorded_at)}<br/>
              <small style="color: #64748B;">Lat: ${sLat.toFixed(5)}, Lng: ${sLng.toFixed(5)}</small>
            </div>
          `);
          latLngs.push([sLat, sLng]);
        }
      });
    }

    // 3. Punch-Out Marker (Red)
    if (outLat && outLng) {
      const outMarker = L.circleMarker([outLat, outLng], {
        radius: 9,
        fillColor: '#EF4444',
        color: '#991B1B',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.9,
      }).addTo(layerGroup);

      outMarker.bindPopup(`
        <div style="font-family: sans-serif; font-size: 12px; line-height: 1.4;">
          <strong style="color: #991B1B;">Punch-Out Location</strong><br/>
          <strong>Time:</strong> ${record.check_out_at ? formatTime(record.check_out_at) : 'N/A'}<br/>
          <strong>Address:</strong> ${record.check_out_address || 'GPS Coordinates'}<br/>
          <small style="color: #64748B;">Lat: ${outLat.toFixed(5)}, Lng: ${outLng.toFixed(5)}</small>
        </div>
      `);
      latLngs.push([outLat, outLng]);
    }

    // Connect trail with dashed polyline
    if (latLngs.length > 1) {
      L.polyline(latLngs, {
        color: '#6366F1',
        weight: 3,
        dashArray: '6, 6',
      }).addTo(layerGroup);
    }

    // Fit map bounds
    if (latLngs.length > 0) {
      const bounds = L.latLngBounds(latLngs);
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
    }

    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
  }, [record]);

  if (!record) return null;

  return (
    <Modal
      open={Boolean(record)}
      onClose={onClose}
      title={`Live Attendance Map: ${record.user_name || 'Staff'}`}
      description={`${formatReadableDate(record.work_date)} · ${record.department || 'Field Services'}`}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Info Strip */}
        <div className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-2">
          <div>
            <span className="font-semibold text-emerald-700">● Punch-In: </span>
            <span className="text-slate-800">{record.check_in_at ? formatTime(record.check_in_at) : '—'}</span>
            <p className="mt-0.5 truncate text-[11px] text-slate-500" title={record.check_in_address}>
              {record.check_in_address || 'No GPS recorded'}
            </p>
          </div>
          <div>
            <span className="font-semibold text-rose-700">● Punch-Out: </span>
            <span className="text-slate-800">{record.check_out_at ? formatTime(record.check_out_at) : 'Active / Pending'}</span>
            <p className="mt-0.5 truncate text-[11px] text-slate-500" title={record.check_out_address}>
              {record.check_out_address || (record.check_out_at ? 'Recorded' : 'Shift still in progress')}
            </p>
          </div>
        </div>

        {record.work_out_note && (
          <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-700">
            <strong>Notes:</strong> {record.work_out_note}
          </div>
        )}

        {/* Leaflet Map Canvas */}
        {hasCoords ? (
          <div
            ref={mapContainerRef}
            className="h-[380px] w-full rounded-xl border border-slate-200 shadow-inner"
          />
        ) : (
          <div className="flex h-56 flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-400">
            <MapPin className="mb-2 h-8 w-8 text-slate-300" />
            <p>No GPS coordinates were captured for this shift.</p>
          </div>
        )}

        {/* Legend */}
        <div className="flex flex-wrap items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500"></span> Punch In
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-blue-500"></span> Field Stop
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500"></span> Punch Out
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-3.5 py-1.5 font-medium text-white hover:bg-slate-800"
          >
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}
