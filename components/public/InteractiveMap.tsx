"use client";

import React, { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, CircleMarker, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { Location, Device, AirQualityResultWithReading, IspuMode } from '@/types';
import { evaluateAirQuality } from '@/lib/fuzzy';
import { getStatusColorHex } from '@/lib/utils/colors';
import MapSidePanel from './MapSidePanel';

interface Props {
  locations: Location[];
  devices: Device[];
  latestData: Map<string, AirQualityResultWithReading>;
  onMarkerClick: (deviceId: string) => void;
  activeDeviceId: string | null;
  ispuMode?: IspuMode;
  initialLastValidReadings?: Record<string, { deviceId: string; fuzzyScore: number; status: string; pm25: number; co: number; timestamp: string | null }>;
}

function MapController({ activeLoc }: { activeLoc: Location | null }) {
  const map = useMap();
  useEffect(() => {
    if (activeLoc && activeLoc.latitude != null && activeLoc.longitude != null) {
      const lat = Number(activeLoc.latitude);
      const lng = Number(activeLoc.longitude);
      if (!isNaN(lat) && !isNaN(lng)) {
        try {
          map.flyTo([lat, lng], 14, { duration: 1.5 });
        } catch {
          // ignore if map container is resizing or unmounted
        }
      }
    }
  }, [activeLoc, map]);
  return null;
}

export default function InteractiveMap({ locations, devices, latestData, onMarkerClick, activeDeviceId, ispuMode = 'regulatory', initialLastValidReadings }: Props) {
  const activeDevice = devices.find(d => d.id === activeDeviceId);
  const activeLoc = locations.find(l => l.id === activeDevice?.location_id) || null;
  const activeData = (activeDeviceId ? latestData.get(activeDeviceId) : null) ?? null;

  // Hitung metrik real-time (skor, status, pm25, co) per device sesuai standar hero section
  const realtimeMetricsMap = useMemo(() => {
    const map = new Map<string, { score: number; status: string; pm25: number | null; co: number | null }>()
    devices.forEach((dev) => {
      const data = latestData.get(dev.id)
      const lastValid = initialLastValidReadings?.[dev.id]
      const sr = data?.sensor_readings
      const hasSensors = sr?.pm25 != null && sr?.co != null
      const isAbnormal = dev.is_active === false || dev.sensor_pm25_status === 'Bermasalah' || dev.sensor_co_status === 'Bermasalah'
      const lastValidIsNewer = !!(
        lastValid?.timestamp &&
        sr?.created_at &&
        new Date(lastValid.timestamp).getTime() > new Date(sr.created_at).getTime()
      )
      const isReadingValid = !isAbnormal && hasSensors && sr != null && Number(sr.pm25) > 0 && Number(sr.pm25) <= 2000

      const pm25 = isReadingValid && !lastValidIsNewer && sr != null
        ? Number(sr.pm25)
        : (lastValid?.pm25 ?? (hasSensors && sr != null && Number(sr.pm25) > 0 ? Number(sr.pm25) : (sr?.pm25 != null ? Number(sr.pm25) : null)))

      const co = isReadingValid && !lastValidIsNewer && sr != null
        ? Number(sr.co)
        : (lastValid?.co ?? (hasSensors && sr != null && Number(sr.co) > 0 ? Number(sr.co) : (sr?.co != null ? Number(sr.co) : null)))

      const fuzzy = isReadingValid && !lastValidIsNewer && pm25 != null && co != null
        ? evaluateAirQuality(pm25, co)
        : null

      const score = fuzzy?.score ?? lastValid?.fuzzyScore ?? (data?.fuzzy_score || 0)
      const status = fuzzy?.status ?? lastValid?.status ?? (data?.status || 'Nonaktif')

      map.set(dev.id, { score, status, pm25, co })
    })
    return map
  }, [devices, latestData, initialLastValidReadings])

  const activeRealtimeMetrics = activeDeviceId ? realtimeMetricsMap.get(activeDeviceId) ?? null : null

  const defaultCenter: [number, number] = [-6.966667, 110.416664];

  return (
    <div className="relative w-full h-full bg-slate-100 overflow-hidden">
      <MapContainer 
        center={defaultCenter} 
        zoom={12} 
        style={{ width: '100%', height: '100%', zIndex: 10 }}
        className="custom-grayscale-map"
        zoomControl={false}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          className="grayscale opacity-80 brightness-105 contrast-90"
          maxZoom={19}
        />
        
        <MapController activeLoc={activeLoc} />

        {devices.map(device => {
          const loc = locations.find(l => l.id === device.location_id);
          if (!loc || loc.latitude == null || loc.longitude == null) return null;
          const lat = Number(loc.latitude);
          const lng = Number(loc.longitude);
          if (isNaN(lat) || isNaN(lng)) return null;
          
          const data = latestData.get(device.id);
          const rtMetrics = realtimeMetricsMap.get(device.id)
          const displayStatus = ispuMode === 'realtime' && rtMetrics ? rtMetrics.status : (data?.status || 'Nonaktif')
          const displayScore = ispuMode === 'realtime' && rtMetrics ? rtMetrics.score : (data?.fuzzy_score || 0)

          const color = data ? getStatusColorHex(displayStatus) : '#94A3B8'
          const isSelected = activeDeviceId === device.id;

          const baseRadius = 18;
          const scoreMultiplier = Math.max(0.8, displayScore / 40);

          return (
            <CircleMarker
              key={device.id}
              center={[lat, lng]}
              radius={baseRadius * scoreMultiplier}
              pathOptions={{
                color: 'transparent',
                fillColor: color,
                fillOpacity: isSelected ? 0.35 : 0.15
              }}
              eventHandlers={{
                click: () => onMarkerClick(device.id)
              }}
            >
              <CircleMarker
                center={[loc.latitude, loc.longitude]}
                radius={isSelected ? 7 : 5}
                pathOptions={{
                  color: '#ffffff',
                  weight: isSelected ? 3 : 2,
                  fillColor: color,
                  fillOpacity: 1
                }}
                interactive={false}
              />
            </CircleMarker>
          );
        })}
      </MapContainer>

      <MapSidePanel 
        data={activeData} 
        location={activeLoc} 
        device={activeDevice}
        onClose={() => onMarkerClick('')}
        isOpen={!!activeDeviceId}
        ispuMode={ispuMode}
        realtimeFuzzy={activeRealtimeMetrics ? { score: activeRealtimeMetrics.score, status: activeRealtimeMetrics.status } : null}
        realtimePollutants={activeRealtimeMetrics ? { pm25: activeRealtimeMetrics.pm25, co: activeRealtimeMetrics.co } : null}
      />
    </div>
  );
}
