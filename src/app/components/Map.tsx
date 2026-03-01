"use client";

// MUST be first import — leaflet CSS references browser APIs and will fail SSR
import "leaflet/dist/leaflet.css";

import { useEffect, useState, useMemo } from "react";
import { MapContainer, TileLayer, GeoJSON } from "react-leaflet";
import type { Feature, FeatureCollection } from "geojson";
import type { Layer, PathOptions } from "leaflet";
import type { ZipEntry, ZipScoresFile } from "@/lib/types";

interface Props {
  zipScores: ZipScoresFile;
  onZipSelect: (zip: ZipEntry | null) => void;
  selectedZip: string | null;
}

// Color scale: green (#22c55e) → yellow (#eab308) → red (#ef4444)
function tpiToColor(tpi: number | undefined): string {
  if (tpi === undefined) return "#4b5563"; // gray-600 for no data

  if (tpi <= 50) {
    const t = tpi / 50;
    const r = Math.round(0x22 + t * (0xea - 0x22));
    const g = Math.round(0xc5 + t * (0xb3 - 0xc5));
    const b = Math.round(0x5e + t * (0x08 - 0x5e));
    return `rgb(${r},${g},${b})`;
  } else {
    const t = (tpi - 50) / 50;
    const r = Math.round(0xea + t * (0xef - 0xea));
    const g = Math.round(0xb3 + t * (0x44 - 0xb3));
    const b = Math.round(0x08 + t * (0x44 - 0x08));
    return `rgb(${r},${g},${b})`;
  }
}

// Try common ZIP field names in the GeoJSON properties
function getFeatureZip(
  properties: Record<string, unknown> | null
): string | null {
  if (!properties) return null;
  const raw =
    properties["ZIPCODE"] ??
    properties["zipcode"] ??
    properties["ZIP_CODE"] ??
    properties["postalCode"] ??
    properties["ZCTA5CE10"] ??
    null;
  if (raw == null) return null;
  return String(raw).trim().padStart(5, "0");
}

export default function MapComponent({
  zipScores,
  onZipSelect,
  selectedZip,
}: Props) {
  const [geoJSON, setGeoJSON] = useState<FeatureCollection | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // O(1) ZIP lookup
  const zipMap = useMemo(() => {
    const map = new Map<string, ZipEntry>();
    for (const z of zipScores.zips) {
      map.set(z.zip, z);
    }
    return map;
  }, [zipScores]);

  useEffect(() => {
    fetch("/nyc_zip.geojson")
      .then((r) => {
        if (!r.ok) throw new Error(`GeoJSON fetch failed: ${r.status}`);
        return r.json() as Promise<FeatureCollection>;
      })
      .then((data) => {
        setGeoJSON(data);
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        console.error("Failed to load GeoJSON:", err);
        setError("Failed to load map data");
        setIsLoading(false);
      });
  }, []);

  function styleFeature(feature: Feature | undefined): PathOptions {
    if (!feature?.properties) {
      return { fillColor: "#4b5563", weight: 0.8 };
    }
    const zip = getFeatureZip(
      feature.properties as Record<string, unknown>
    );
    const entry = zip ? zipMap.get(zip) : undefined;
    const isSelected = zip === selectedZip;

    return {
      fillColor: tpiToColor(entry?.tpi),
      fillOpacity: 0.72,
      color: isSelected ? "#ffffff" : "#111827",
      weight: isSelected ? 2.5 : 0.7,
      opacity: 1,
    };
  }

  function onEachFeature(feature: Feature, layer: Layer) {
    const props = feature.properties as Record<string, unknown>;
    const zip = getFeatureZip(props);
    const entry = zip ? zipMap.get(zip) : undefined;

    const tooltip = zip
      ? entry
        ? `<strong style="font-family:monospace">${zip}</strong><br/>TPI: <strong>${entry.tpi.toFixed(1)}</strong><br/><span style="color:#9ca3af">${entry.label}</span>`
        : `<strong style="font-family:monospace">${zip}</strong><br/><span style="color:#6b7280">No data</span>`
      : "Unknown ZIP";

    (layer as L.Path).bindTooltip(tooltip, {
      sticky: true,
      opacity: 0.95,
      className: "leaflet-tooltip-dark",
    });

    layer.on("click", () => {
      onZipSelect(entry ?? null);
    });
  }

  if (isLoading) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-gray-900">
        <div className="text-center">
          <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-green-400 mx-auto mb-2" />
          <p className="text-gray-500 text-sm">Loading map&hellip;</p>
        </div>
      </div>
    );
  }

  if (error || !geoJSON) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-gray-900">
        <p className="text-red-400 text-sm">{error ?? "Map data unavailable"}</p>
      </div>
    );
  }

  return (
    <MapContainer
      center={[40.7128, -74.006]}
      zoom={11}
      className="w-full h-full"
      scrollWheelZoom
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>'
        url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
      />
      {/* key forces re-render on selection change so style function reruns */}
      <GeoJSON
        key={selectedZip ?? "__none__"}
        data={geoJSON}
        style={styleFeature}
        onEachFeature={onEachFeature}
      />
    </MapContainer>
  );
}
