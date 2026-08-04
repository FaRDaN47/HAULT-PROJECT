import { useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet';
import { Search, LocateFixed } from 'lucide-react';
import './leaflet-setup';
import { Input } from '../ui/primitives';

const NAIROBI_CENTER = { lat: -1.2921, lng: 36.8219 };

function ClickToPlace({ onPick }) {
  useMapEvents({
    click(e) {
      onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  return null;
}

function RecenterOnChange({ position }) {
  const map = useMap();
  useEffect(() => {
    if (position) map.setView([position.lat, position.lng], Math.max(map.getZoom(), 14));
  }, [position, map]);
  return null;
}

/**
 * Search hits OpenStreetMap's Nominatim directly from the browser — fine
 * for this MVP's traffic volume. At real scale, proxy this through the
 * backend with a cache in front of it (Nominatim's usage policy asks for
 * ~1 request/second, and a paid geocoder is worth it once volume grows).
 */
async function searchAddress(query) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=ke&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) return [];
  return res.json();
}

export function MapPicker({ label, value, onChange }) {
  const [query, setQuery] = useState(value?.address || '');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const debounceRef = useRef(null);
  const position = value?.lat != null ? { lat: value.lat, lng: value.lng } : null;

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (query.trim().length < 3) {
      setResults([]);
      return undefined;
    }
    setSearching(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const hits = await searchAddress(query);
        setResults(hits);
      } finally {
        setSearching(false);
      }
    }, 450);
    return () => clearTimeout(debounceRef.current);
  }, [query]);

  const choose = (address, lat, lng) => {
    setQuery(address);
    setResults([]);
    onChange({ address, lat, lng });
  };

  const handleMapPick = async ({ lat, lng }) => {
    onChange({ address: value?.address || 'Dropped pin', lat, lng });
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
      if (res.ok) {
        const data = await res.json();
        if (data.display_name) {
          setQuery(data.display_name);
          onChange({ address: data.display_name, lat, lng });
        }
      }
    } catch {
      // reverse geocoding is a nicety here — the pin itself is already saved
    }
  };

  const useMyLocation = () => {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      handleMapPick({ lat: pos.coords.latitude, lng: pos.coords.longitude });
    });
  };

  return (
    <div className="space-y-2">
      <div className="relative">
        <Input
          label={label}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search for an address in Kenya"
        />
        {(results.length > 0 || searching) && (
          <div className="absolute z-[1000] mt-1 w-full rounded-lg border border-line bg-white shadow-lg">
            {searching && <div className="px-3 py-2 text-sm text-slate">Searching…</div>}
            {results.map((r) => (
              <button
                type="button"
                key={r.place_id}
                onClick={() => choose(r.display_name, Number(r.lat), Number(r.lon))}
                className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-navy/5"
              >
                <Search className="mt-0.5 h-4 w-4 shrink-0 text-slate" aria-hidden="true" />
                <span>{r.display_name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="h-56 overflow-hidden rounded-lg border border-line">
        <MapContainer center={[NAIROBI_CENTER.lat, NAIROBI_CENTER.lng]} zoom={12} className="h-full w-full">
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <ClickToPlace onPick={handleMapPick} />
          {position && <RecenterOnChange position={position} />}
          {position && <Marker position={[position.lat, position.lng]} />}
        </MapContainer>
      </div>
      <button type="button" onClick={useMyLocation} className="flex items-center gap-1.5 text-sm font-medium text-navy">
        <LocateFixed className="h-4 w-4" aria-hidden="true" />
        Use my current location
      </button>
    </div>
  );
}
