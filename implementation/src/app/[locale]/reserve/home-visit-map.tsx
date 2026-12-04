'use client';

import { useEffect, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';

type Point = { lat: number; lng: number };

// Markers drawn with the theme's colours, so the map loads no marker images from elsewhere.
const dot = (colour: string) =>
  L.divIcon({ className: '', html: `<span class="block h-5 w-5 rounded-full border-2 border-white shadow ${colour}"></span>`, iconSize: [20, 20], iconAnchor: [10, 10] });

function Fit({ base, point }: { base: Point; point: Point | null }) {
  const map = useMap();
  useEffect(() => {
    if (point) map.fitBounds([[base.lat, base.lng], [point.lat, point.lng]], { padding: [40, 40], maxZoom: 16, animate: false });
    else map.setView([base.lat, base.lng], 12, { animate: false });
  }, [base, point, map]);
  return null;
}

function Picker({ onPick }: { onPick: (point: Point) => void }) {
  useMapEvents({ click: (event) => onPick({ lat: event.latlng.lat, lng: event.latlng.lng }) });
  return null;
}

// The shop and the customer's address on the map: a click or a drag puts the customer's pin where the visit is.
export default function HomeVisitMap({ base, point, onPick, tiles, attribution, labels }: {
  base: Point;
  point: Point | null;
  onPick: (point: Point) => void;
  tiles: string;
  attribution: string;
  labels: { shop: string; home: string };
}) {
  const shopIcon = useMemo(() => dot('bg-text-secondary'), []);
  const homeIcon = useMemo(() => dot('bg-action-primary'), []);
  return (
    // Without animations, a map that leaves the page (the customer goes on) has nothing left to finish.
    <MapContainer center={[base.lat, base.lng]} zoom={12} scrollWheelZoom={false} zoomAnimation={false} fadeAnimation={false} markerZoomAnimation={false} className="z-0 h-72 w-full rounded-md border border-border-default">
      <TileLayer url={tiles} attribution={attribution} />
      <Marker position={[base.lat, base.lng]} icon={shopIcon} title={labels.shop} alt={labels.shop} />
      {point && (
        <Marker
          position={[point.lat, point.lng]}
          icon={homeIcon}
          title={labels.home}
          alt={labels.home}
          draggable
          eventHandlers={{
            dragend: (event) => {
              const at = (event.target as L.Marker).getLatLng();
              onPick({ lat: at.lat, lng: at.lng });
            },
          }}
        />
      )}
      <Fit base={base} point={point} />
      <Picker onPick={onPick} />
    </MapContainer>
  );
}
