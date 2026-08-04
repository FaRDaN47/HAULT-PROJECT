import { useEffect } from 'react';
import { MapContainer, TileLayer, CircleMarker, Polyline, Tooltip, useMap } from 'react-leaflet';
import './leaflet-setup';

function FitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 14);
    } else {
      map.fitBounds(points, { padding: [32, 32] });
    }
  }, [points, map]);
  return null;
}

export function LiveTrackingMap({ pickup, dropoff, moverLocation, isLive }) {
  const points = [
    [pickup.lat, pickup.lng],
    [dropoff.lat, dropoff.lng],
    ...(moverLocation ? [[moverLocation.lat, moverLocation.lng]] : []),
  ];

  return (
    <div className="relative h-72 overflow-hidden rounded-xl border border-line">
      <MapContainer center={points[0]} zoom={13} className="h-full w-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitBounds points={points} />

        {/* Straight-line guide only — not a routed path, since there's no routing API in this build. */}
        <Polyline positions={points.slice(0, 2)} pathOptions={{ color: '#5b6670', weight: 2, dashArray: '6 8' }} />

        <CircleMarker center={[pickup.lat, pickup.lng]} radius={9} pathOptions={{ color: '#163a44', fillColor: '#163a44', fillOpacity: 1 }}>
          <Tooltip permanent direction="top" offset={[0, -8]} className="!font-sans !text-xs">
            Pickup
          </Tooltip>
        </CircleMarker>

        <CircleMarker center={[dropoff.lat, dropoff.lng]} radius={9} pathOptions={{ color: '#4c7a55', fillColor: '#4c7a55', fillOpacity: 1 }}>
          <Tooltip permanent direction="top" offset={[0, -8]} className="!font-sans !text-xs">
            Drop-off
          </Tooltip>
        </CircleMarker>

        {moverLocation && (
          <>
            <CircleMarker
              center={[moverLocation.lat, moverLocation.lng]}
              radius={16}
              pathOptions={{ color: '#e2661c', fillColor: '#e2661c', fillOpacity: isLive ? 0.25 : 0.08, weight: 0 }}
            />
            <CircleMarker
              center={[moverLocation.lat, moverLocation.lng]}
              radius={7}
              pathOptions={{ color: '#e2661c', fillColor: '#e2661c', fillOpacity: 1 }}
            >
              <Tooltip permanent direction="top" offset={[0, -8]} className="!font-sans !text-xs">
                Your mover
              </Tooltip>
            </CircleMarker>
          </>
        )}
      </MapContainer>

      <div className="absolute right-3 top-3 z-[1000] flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold shadow">
        <span className={`h-2 w-2 rounded-full ${isLive ? 'bg-moss' : 'bg-slate/50'}`} aria-hidden="true" />
        {isLive ? 'Live' : moverLocation ? 'Signal lost' : 'Waiting for mover'}
      </div>
    </div>
  );
}
