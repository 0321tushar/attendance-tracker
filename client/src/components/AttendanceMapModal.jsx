import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { MapPin, Navigation, Clock, User, CheckCircle2, Milestone, ArrowRight, Route } from 'lucide-react';
import Modal from './Modal';
import StatusBadge from './StatusBadge';
import { formatReadableDate, formatTime, formatDuration } from '../lib/format';

export default function AttendanceMapModal({ record, onClose }) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const [activeTab, setActiveTab] = useState('map'); // 'map' | 'timeline'
  const [previewPhoto, setPreviewPhoto] = useState(null);

  const hasCoords =
    (record?.check_in_lat && record?.check_in_lng) ||
    (record?.check_out_lat && record?.check_out_lng) ||
    (record?.stops && record.stops.length > 0);

  const totalKm = Number(record?.totalDistanceKm || record?.distance_km || 0).toFixed(1);
  const fuelRate = Number(record?.fuelRatePerKm ?? record?.fuel_rate_per_km ?? 6);
  const travelAllowance = record?.travelAllowance ?? record?.travel_allowance ?? Math.round(Number(totalKm) * fuelRate);

  useEffect(() => {
    if (!record || activeTab !== 'map' || !mapContainerRef.current || mapInstanceRef.current) return;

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
          <strong style="color: #065F46;">Shift Started (Office 1)</strong><br/>
          <strong>Time:</strong> ${record.check_in_at ? formatTime(record.check_in_at) : 'N/A'}<br/>
          <strong>Address:</strong> ${record.check_in_address || 'GPS Location'}<br/>
          <small style="color: #64748B;">Lat: ${inLat.toFixed(5)}, Lng: ${inLng.toFixed(5)}</small>
        </div>
      `);
      latLngs.push([inLat, inLng]);
    }

    // 2. Field / Office Stops Markers (Blue)
    if (record.stops && record.stops.length > 0) {
      record.stops.forEach((stop, idx) => {
        const sLat = Number(stop.latitude);
        const sLng = Number(stop.longitude);
        if (Number.isFinite(sLat) && Number.isFinite(sLng)) {
          const isCompleted = stop.visit_type === 'completed';
          const stopMarker = L.circleMarker([sLat, sLng], {
            radius: 8,
            fillColor: isCompleted ? '#F59E0B' : '#3B82F6',
            color: isCompleted ? '#B45309' : '#1E40AF',
            weight: 2,
            opacity: 1,
            fillOpacity: 0.85,
          }).addTo(layerGroup);

          stopMarker.bindPopup(`
            <div style="font-family: sans-serif; font-size: 12px; line-height: 1.4;">
              <strong style="color: ${isCompleted ? '#B45309' : '#1E40AF'};">
                ${isCompleted ? '✓ Office Work Completed' : `Stop #${idx + 1}`}: ${stop.destination_name}
              </strong><br/>
              <strong>Time:</strong> ${formatTime(stop.recorded_at)}<br/>
              ${stop.customer_name ? `<strong>Contact:</strong> ${stop.customer_name}<br/>` : ''}
              ${stop.purpose ? `<strong>Purpose:</strong> ${stop.purpose}<br/>` : ''}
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
          <strong style="color: #991B1B;">Final Clock-Out</strong><br/>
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
        weight: 3.5,
        dashArray: '6, 6',
      }).addTo(layerGroup);
    }

    if (latLngs.length > 0) {
      const bounds = L.latLngBounds(latLngs);
      if (bounds.isValid()) {
        if (bounds.getNorthEast().equals(bounds.getSouthWest())) {
          map.setView(latLngs[0], 14);
        } else {
          map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
        }
      }
    }

    mapInstanceRef.current = map;

    const resizeTimer = setTimeout(() => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.invalidateSize();
        if (latLngs.length > 0) {
          const b = L.latLngBounds(latLngs);
          if (b.isValid()) {
            if (b.getNorthEast().equals(b.getSouthWest())) {
              mapInstanceRef.current.setView(latLngs[0], 14);
            } else {
              mapInstanceRef.current.fitBounds(b, { padding: [50, 50], maxZoom: 15 });
            }
          }
        }
      }
    }, 200);

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapInstanceRef.current = null;
    };
  }, [record, activeTab]);

  if (!record) return null;

  return (
    <Modal
      open={Boolean(record)}
      onClose={onClose}
      title={`Day Journey & Timeline: ${record.user_name || 'Staff'}`}
      description={`${formatReadableDate(record.work_date)} · ${record.department || 'Field Services'}`}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        {/* 3 Key Metric Cards */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex items-center gap-1.5 text-slate-500 text-[11px] font-medium">
              <Clock className="h-3.5 w-3.5 text-indigo-500" />
              <span>Working Hours</span>
            </div>
            <p className="mt-1 text-base font-bold text-slate-900">
              {formatDuration(record.work_minutes)}
            </p>
            <p className="text-[10px] text-slate-400">
              {record.check_in_at ? formatTime(record.check_in_at) : '—'} – {record.check_out_at ? formatTime(record.check_out_at) : 'In Progress'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex items-center gap-1.5 text-slate-500 text-[11px] font-medium">
              <Route className="h-3.5 w-3.5 text-emerald-500" />
              <span>Distance Traveled</span>
            </div>
            <p className="mt-1 text-base font-bold text-slate-900">
              {totalKm} <span className="text-xs font-normal text-slate-500">km</span>
              {Number(totalKm) > 0 && (
                <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-bold text-emerald-700">
                  ₹{travelAllowance}
                </span>
              )}
            </p>
            <p className="text-[10px] text-slate-400">
              {Number(totalKm) > 0 ? `Shortest path @ ₹${fuelRate}/km` : 'Single location (No travel)'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 text-[11px] font-medium">Day Status</span>
              <StatusBadge value={record.status} />
            </div>
            <p className="mt-1 text-base font-bold text-slate-900">
              {(record.stops?.length || 0) + (record.check_in_at ? 1 : 0)} <span className="text-xs font-normal text-slate-500">Offices/Stops</span>
            </p>
            <p className="text-[10px] text-slate-400 truncate">
              {record.work_mode === 'field' ? 'Field Duty' : 'Office Mode'}
            </p>
          </div>
        </div>

        {/* View Toggle Tabs */}
        <div className="flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('map')}
            className={`flex-1 rounded-md py-1.5 transition ${
              activeTab === 'map' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            🗺️ Interactive Route Map
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('timeline')}
            className={`flex-1 rounded-md py-1.5 transition ${
              activeTab === 'timeline' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            📋 Complete Step-by-Step Timeline ({record.timeline?.length || (record.stops?.length || 0) + 1} Events)
          </button>
        </div>

        {/* Tab 1: Map View */}
        {activeTab === 'map' && (
          <div>
            {hasCoords ? (
              <div
                ref={mapContainerRef}
                className="h-[260px] sm:h-[320px] w-full rounded-xl border border-slate-200 shadow-inner"
              />
            ) : (
              <div className="flex h-56 flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-400">
                <MapPin className="mb-2 h-8 w-8 text-slate-300" />
                <p>No GPS coordinates were captured for this shift.</p>
              </div>
            )}

            {/* Map Legend */}
            <div className="mt-3 flex flex-wrap items-center justify-between text-[11px] text-slate-500">
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500"></span> 1st Office / Punch In
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-blue-500"></span> 2nd+ Office Work
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500"></span> Office Work Ended
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500"></span> Day Clock Out
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Structured Timeline View */}
        {activeTab === 'timeline' && (
          <div className="max-h-[380px] overflow-y-auto space-y-3 pr-1">
            {record.officeSessions && record.officeSessions.length > 0 && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-800 mb-2">
                  Office-wise Time &amp; Distance Summary
                </p>
                <div className="space-y-2">
                  {record.officeSessions.map((sess) => (
                    <div
                      key={sess.officeNumber}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-100 bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-slate-900 truncate">
                          Office {sess.officeNumber}: {sess.name}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {formatTime(sess.startTime)} &rarr;{' '}
                          {sess.endTime ? formatTime(sess.endTime) : 'Active now'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 border border-amber-200/70">
                          ⏱️ {formatDuration(sess.durationMinutes)}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800 border border-emerald-200/70">
                          🚗 {Number(sess.travelKm || 0).toFixed(1)} km
                        </span>
                        {sess.fromHqKm !== null && sess.fromHqKm !== undefined && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            🏢 {sess.fromHqKm} km from HQ
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {record.timeline && record.timeline.length > 0 ? (
              record.timeline.map((item, idx) => (
                <div key={idx} className="relative flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
                  <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    item.type === 'check_in' ? 'bg-emerald-100 text-emerald-800' :
                    item.type === 'completed' ? 'bg-amber-100 text-amber-800' :
                    item.type === 'check_out' ? 'bg-rose-100 text-rose-800' :
                    'bg-blue-100 text-blue-800'
                  }`}>
                    {idx + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900">{item.title}</p>
                      <span className="text-[11px] font-mono text-slate-500">{formatTime(item.time)}</span>
                    </div>
                    {item.subtitle && <p className="mt-0.5 text-xs text-slate-600">{item.subtitle}</p>}
                    <p className="mt-1 text-[11px] text-slate-400 truncate">{item.address}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {item.durationMinutes !== undefined && item.durationMinutes !== null && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-200/60">
                          ⏱️ {item.isOngoing ? `Ongoing: ${formatDuration(item.durationMinutes)}` : `Time spent: ${formatDuration(item.durationMinutes)}`}
                          {item.untilTime ? ` (${formatTime(item.time)} – ${formatTime(item.untilTime)})` : ''}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        {item.hopKm > 0 ? `🚗 Traveled: +${item.hopKm} km` : '📍 Step distance: 0.0 km'}
                      </span>
                      {item.fromHqKm !== null && item.fromHqKm !== undefined && (
                        <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                          🏢 {item.fromHqKm} km from HQ
                        </span>
                      )}
                    </div>
                  </div>
                  {item.photoUrl && (
                    <button
                      type="button"
                      onClick={() => setPreviewPhoto({ url: item.photoUrl, title: item.title })}
                      className="shrink-0 group relative overflow-hidden rounded-lg border border-slate-200 shadow-2xs hover:border-indigo-400 transition"
                      title="Click to view full photo"
                    >
                      <img
                        src={item.photoUrl}
                        alt={item.title}
                        className="h-14 w-16 object-cover group-hover:scale-105 transition"
                      />
                      <span className="absolute inset-x-0 bottom-0 bg-black/55 py-0.5 text-center text-[9px] font-medium text-white">
                        📸 Photo
                      </span>
                    </button>
                  )}
                </div>
              ))
            ) : (
              <div className="space-y-2">
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-emerald-700">1. Shift Started</span>
                    <span className="font-mono text-slate-500">{formatTime(record.check_in_at)}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{record.planned_destination || record.check_in_address}</p>
                </div>
                {record.stops?.map((s, i) => (
                  <div key={i} className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="flex justify-between text-xs">
                      <span className="font-bold text-blue-700">{i + 2}. {s.destination_name}</span>
                      <span className="font-mono text-slate-500">{formatTime(s.recorded_at)}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{s.purpose || s.customer_name || 'Office work logged'}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 pt-3">
          <p className="text-[11px] text-slate-400">
            Total Distance: <strong className="text-slate-700">{totalKm} km</strong> &bull; Total Time: <strong className="text-slate-700">{formatDuration(record.work_minutes)}</strong>
          </p>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-5 py-2 text-xs font-bold text-white hover:bg-slate-800 transition shadow-sm cursor-pointer"
          >
            ✕ Close Window
          </button>
        </div>
      </div>

      {previewPhoto && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="relative max-w-md w-full rounded-xl bg-white p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
              <p className="text-xs font-bold text-slate-900 truncate">{previewPhoto.title}</p>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200"
              >
                ✕ Close
              </button>
            </div>
            <img
              src={previewPhoto.url}
              alt={previewPhoto.title}
              className="w-full max-h-[70vh] rounded-lg object-contain bg-slate-900"
            />
          </div>
        </div>
      )}
    </Modal>
  );
}
