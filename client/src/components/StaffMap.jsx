import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { VISIT_TYPE_LABELS, formatTime, getInitials } from '../lib/format';

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function StaffMap({
  office,
  staff = [],
  selectedUserId,
  onSelectStaff,
  heightClass = 'h-[480px]',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialLat = Number.isFinite(office?.lat) ? office.lat : 28.6315;
    const initialLng = Number.isFinite(office?.lng) ? office.lng : 77.2167;

    const map = L.map(containerRef.current, {
      center: [initialLat, initialLng],
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints = [];

    // 1. Office HQ marker + geofence perimeter
    if (office && Number.isFinite(office.lat) && Number.isFinite(office.lng)) {
      const hqLatLng = [office.lat, office.lng];
      boundsPoints.push(hqLatLng);

      L.circle(hqLatLng, {
        radius: office.radiusMeters || 500,
        color: '#0f172a',
        weight: 1.5,
        opacity: 0.45,
        fillColor: '#0f172a',
        fillOpacity: 0.06,
      }).addTo(group);

      const hqIcon = L.divIcon({
        className: '',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: `<div style="width:28px;height:28px;border-radius:8px;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 6px rgba(15,23,42,0.28);">HQ</div>`,
      });

      L.marker(hqLatLng, { icon: hqIcon })
        .bindPopup(
          `<div style="font-size:12px;line-height:1.4;">
            <strong>${escapeHtml(office.name || 'Office HQ')}</strong><br/>
            <span style="color:#64748b;">Geofence radius: ${office.radiusMeters || 500}m</span>
          </div>`
        )
        .addTo(group);
    }

    // 2. Selected staff trail polyline & numbered checkpoints
    const selectedStaff = staff.find((s) => s.user_id === selectedUserId);
    if (selectedStaff?.trail?.length > 0) {
      const trailCoords = selectedStaff.trail.map((stop) => [stop.latitude, stop.longitude]);
      if (trailCoords.length > 1) {
        L.polyline(trailCoords, {
          color: '#2563eb',
          weight: 3,
          opacity: 0.85,
          dashArray: '6 6',
        }).addTo(group);
      }

      selectedStaff.trail.forEach((stop, index) => {
        const pt = [stop.latitude, stop.longitude];
        boundsPoints.push(pt);
        const stopIcon = L.divIcon({
          className: '',
          iconSize: [24, 24],
          iconAnchor: [12, 12],
          html: `<div style="width:24px;height:24px;border-radius:9999px;background:#ffffff;color:#1d4ed8;border:2px solid #2563eb;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;box-shadow:0 1px 4px rgba(15,23,42,0.2);">${index + 1
            }</div>`,
        });

        L.marker(pt, { icon: stopIcon })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.45;min-width:190px;">
              <div style="font-weight:600;color:#0f172a;">Stop ${index + 1}: ${escapeHtml(
              VISIT_TYPE_LABELS[stop.visit_type] || stop.visit_type
            )}</div>
              <div style="color:#1e293b;margin-top:2px;font-weight:500;">${escapeHtml(stop.destination_name)}</div>
              ${stop.customer_name
              ? `<div style="color:#334155;margin-top:2px;">Contact: ${escapeHtml(stop.customer_name)}${stop.customer_phone ? ` (${escapeHtml(stop.customer_phone)})` : ''
              }</div>`
              : ''
            }
              ${stop.customer_address
              ? `<div style="color:#64748b;margin-top:2px;font-size:11px;">${escapeHtml(
                stop.customer_address
              )}</div>`
              : ''
            }
              ${stop.purpose
              ? `<div style="color:#64748b;margin-top:2px;">${escapeHtml(stop.purpose)}</div>`
              : ''
            }
              <div style="color:#64748b;margin-top:4px;font-size:11px;">${escapeHtml(
              formatTime(stop.recorded_at)
            )}</div>
            </div>`
          )
          .addTo(group);
      });
    }

    // 3. Staff current position markers
    staff.forEach((person) => {
      if (!Number.isFinite(person.currentLat) || !Number.isFinite(person.currentLng)) return;
      const pt = [person.currentLat, person.currentLng];
      boundsPoints.push(pt);

      const isSelected = person.user_id === selectedUserId;
      const bgColor =
        person.dutyState === 'in_field'
          ? '#2563eb'
          : person.dutyState === 'in_office'
            ? '#059669'
            : '#475569';

      const ringStyle = isSelected
        ? 'box-shadow:0 0 0 4px rgba(37,99,235,0.28), 0 3px 8px rgba(15,23,42,0.3);'
        : 'box-shadow:0 2px 6px rgba(15,23,42,0.25);';

      const staffIcon = L.divIcon({
        className: '',
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        html: `<div style="width:32px;height:32px;border-radius:9999px;background:${bgColor};color:#fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;border:2px solid #fff;${ringStyle}">${escapeHtml(
          getInitials(person.name)
        )}</div>`,
      });

      const marker = L.marker(pt, { icon: staffIcon, zIndexOffset: isSelected ? 500 : 100 });
      marker.bindPopup(
        `<div style="font-size:12px;line-height:1.45;min-width:190px;">
          <div style="font-weight:600;color:#0f172a;">${escapeHtml(person.name)}</div>
          <div style="color:#64748b;font-size:11px;">${escapeHtml(person.job_title)}</div>
          <div style="margin-top:4px;color:#1e293b;font-weight:500;">${escapeHtml(
          person.currentPlace || 'Checked in'
        )}</div>
          ${person.currentCustomerName
          ? `<div style="margin-top:2px;color:#334155;">Contact: ${escapeHtml(
            person.currentCustomerName
          )}${person.currentCustomerPhone ? ` (${escapeHtml(person.currentCustomerPhone)})` : ''
          }</div>`
          : ''
        }
          ${person.currentCustomerAddress
          ? `<div style="margin-top:2px;color:#64748b;font-size:11px;">${escapeHtml(
            person.currentCustomerAddress
          )}</div>`
          : ''
        }
          ${person.check_in_at
          ? `<div style="margin-top:3px;color:#64748b;font-size:11px;">In: ${escapeHtml(
            formatTime(person.check_in_at)
          )}${person.check_out_at ? ` · Out: ${escapeHtml(formatTime(person.check_out_at))}` : ''}</div>`
          : ''
        }
        </div>`
      );

      marker.on('click', () => {
        if (onSelectStaff) onSelectStaff(person.user_id);
      });

      marker.addTo(group);
    });

    if (selectedStaff?.trail?.length > 0) {
      const focusPoints = selectedStaff.trail.map((s) => [s.latitude, s.longitude]);
      map.fitBounds(L.latLngBounds(focusPoints), { padding: [48, 48], maxZoom: 14 });
    } else if (selectedStaff && Number.isFinite(selectedStaff.currentLat)) {
      map.setView([selectedStaff.currentLat, selectedStaff.currentLng], 14);
    } else if (boundsPoints.length > 1) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [40, 40], maxZoom: 13 });
    }
  }, [office, staff, selectedUserId, onSelectStaff]);

  return (
    <div
      ref={containerRef}
      className={`w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100 ${heightClass}`}
    />
  );
}
