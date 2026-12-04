import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Layers, Maximize2, Navigation, Plus, Route, Trash2 } from 'lucide-react';
import {
  computeRegionStats,
  DISTRICT_GEOJSON,
  escapeMapHtml,
  PROVINCE_GEOJSON,
  SRI_LANKA_BOUNDS,
  type DistrictFeatureProps,
  type PlannedRoute,
  type ProvinceFeatureProps,
} from '../services/mapService';
import type { School, SchoolStatusSummary, Supervision, TrafficLight } from '../types/domain';
import { TrafficBadge } from './TrafficBadge';

export type DistrictShadingMode = 'outline' | 'red_heat' | 'coverage';

interface SriLankaMapProps {
  schools: School[];
  statusMap: Map<string, SchoolStatusSummary>;
  supervisions?: Supervision[];
  plannedRoute?: PlannedRoute | null;
  selectedStopIds?: Set<string>;
  focusedProvinceId?: string;
  focusedDistrictId?: string;
  onSelectSchool?: (school: School) => void;
  onToggleRouteStop?: (school: School) => void;
  onSelectRegion?: (region: { provinceId?: string; districtId?: string }) => void;
  title?: string;
  heightClass?: string;
}

const LIGHT_COLORS: Record<TrafficLight, string> = {
  green: '#16a34a',
  amber: '#d97706',
  red: '#dc2626',
};

const PROVINCE_PALETTE: Record<string, string> = {
  'prov-1': '#0f3d73',
  'prov-2': '#1e5fa8',
  'prov-3': '#0d9488',
  'prov-4': '#7c3aed',
  'prov-5': '#d97706',
  'prov-6': '#2e8b57',
  'prov-7': '#b45309',
  'prov-8': '#be185d',
  'prov-9': '#4338ca',
};

function getChoroplethColor(mode: DistrictShadingMode, redPct: number, coveragePct: number): string {
  if (mode === 'red_heat') {
    if (redPct >= 60) return '#ef4444';
    if (redPct >= 35) return '#f97316';
    if (redPct >= 15) return '#f59e0b';
    return '#22c55e';
  }
  if (mode === 'coverage') {
    if (coveragePct >= 90) return '#16a34a';
    if (coveragePct >= 65) return '#22c55e';
    if (coveragePct >= 40) return '#f59e0b';
    return '#ef4444';
  }
  return '#f8fafc';
}

export const SriLankaMap: React.FC<SriLankaMapProps> = ({
  schools,
  statusMap,
  supervisions = [],
  plannedRoute = null,
  selectedStopIds,
  focusedProvinceId,
  focusedDistrictId,
  onSelectSchool,
  onToggleRouteStop,
  onSelectRegion,
  title = 'Sri Lanka National Schools GIS Map (Provinces, Districts & Traffic Lights)',
  heightClass = 'h-[540px]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  const osmLayerRef = useRef<L.TileLayer | null>(null);
  const provinceLayerRef = useRef<L.LayerGroup | null>(null);
  const districtLayerRef = useRef<L.LayerGroup | null>(null);
  const schoolsLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);

  // Layer & Filter States
  const [baseMap, setBaseMap] = useState<'offline_vector' | 'osm'>('offline_vector');
  const [showProvinces, setShowProvinces] = useState(true);
  const [showDistricts, setShowDistricts] = useState(true);
  const [showLabels, setShowLabels] = useState(false);
  const [showSchools, setShowSchools] = useState(true);
  const [showRoute, setShowRoute] = useState(true);
  const [shadingMode, setShadingMode] = useState<DistrictShadingMode>('outline');
  const [filterLight, setFilterLight] = useState<TrafficLight | 'all'>('all');
  const [plannedOnly, setPlannedOnly] = useState(false);
  const [inspectedSchool, setInspectedSchool] = useState<School | null>(null);
  const [hoveredRegion, setHoveredRegion] = useState<string | null>(null);

  const plannedSchoolSet = useMemo(() => new Set(supervisions.map((s) => s.schoolId)), [supervisions]);

  const regionStats = useMemo(
    () => computeRegionStats(schools, statusMap, supervisions),
    [schools, statusMap, supervisions],
  );

  const visibleSchools = useMemo(
    () =>
      schools.filter((s) => {
        if (filterLight !== 'all') {
          const light = statusMap.get(s.id)?.trafficLight ?? 'red';
          if (light !== filterLight) return false;
        }
        if (plannedOnly && !plannedSchoolSet.has(s.id)) return false;
        return true;
      }),
    [schools, statusMap, filterLight, plannedOnly, plannedSchoolSet],
  );

  // Store latest callbacks in refs to avoid rebuilding Leaflet layers unnecessarily
  const onSelectSchoolRef = useRef(onSelectSchool);
  onSelectSchoolRef.current = onSelectSchool;
  const onSelectRegionRef = useRef(onSelectRegion);
  onSelectRegionRef.current = onSelectRegion;

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      zoomControl: true,
      attributionControl: true,
      minZoom: 6,
      maxZoom: 18,
    });

    // Dedicated z-index panes so layers always stack deterministically
    map.createPane('districtPane');
    map.getPane('districtPane')!.style.zIndex = '410';
    map.createPane('provincePane');
    map.getPane('provincePane')!.style.zIndex = '420';
    map.createPane('routePane');
    map.getPane('routePane')!.style.zIndex = '440';
    map.createPane('schoolPane');
    map.getPane('schoolPane')!.style.zIndex = '460';

    osmLayerRef.current = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors | Boundaries: geoBoundaries LKA',
      maxZoom: 18,
    });

    provinceLayerRef.current = L.layerGroup().addTo(map);
    districtLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    schoolsLayerRef.current = L.layerGroup().addTo(map);

    map.fitBounds(SRI_LANKA_BOUNDS, { padding: [14, 14] });
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch Base Map (Offline Vector vs OSM Roads)
  useEffect(() => {
    const map = mapRef.current;
    const osm = osmLayerRef.current;
    if (!map || !osm) return;
    if (baseMap === 'osm') {
      if (!map.hasLayer(osm)) osm.addTo(map);
    } else {
      if (map.hasLayer(osm)) map.removeLayer(osm);
    }
  }, [baseMap]);

  // Render District Shapefile Layer (ADM2 — 25 Districts)
  useEffect(() => {
    const map = mapRef.current;
    const group = districtLayerRef.current;
    if (!map || !group) return;
    group.clearLayers();

    if (!showDistricts) return;

    const layer = L.geoJSON(DISTRICT_GEOJSON, {
      pane: 'districtPane',
      style: (feature) => {
        const props = feature?.properties as DistrictFeatureProps | undefined;
        const st = props ? regionStats.byDistrict.get(props.districtId) : undefined;
        const isFocused =
          (focusedDistrictId && focusedDistrictId !== 'all' && props?.districtId === focusedDistrictId) ||
          (focusedProvinceId && focusedProvinceId !== 'all' && props?.provinceId === focusedProvinceId);

        const fillColor =
          shadingMode === 'outline'
            ? baseMap === 'osm'
              ? '#0f3d73'
              : '#ffffff'
            : getChoroplethColor(shadingMode, st?.redPct ?? 0, st?.coveragePct ?? 0);

        const fillOpacity =
          shadingMode === 'outline'
            ? baseMap === 'osm'
              ? 0.04
              : isFocused
                ? 0.92
                : 0.78
            : baseMap === 'osm'
              ? 0.32
              : 0.55;

        return {
          color: isFocused ? '#0f3d73' : '#64748b',
          weight: isFocused ? 2.2 : 1,
          dashArray: shadingMode === 'outline' ? '2 2' : undefined,
          fillColor,
          fillOpacity,
        };
      },
      onEachFeature: (feature, featureLayer) => {
        const props = feature.properties as DistrictFeatureProps;
        const st = regionStats.byDistrict.get(props.districtId);
        const summary = st
          ? `${st.totalSchools} schools · Red ${st.redCount} · Amber ${st.amberCount} · Green ${st.greenCount} · Planned ${st.coveragePct}%`
          : '0 National Schools';

        featureLayer.bindTooltip(
          `<div style="font-size:11px"><strong>${escapeMapHtml(props.name)} District</strong> (${escapeMapHtml(props.provinceName)})<br/>${escapeMapHtml(summary)}</div>`,
          { sticky: true },
        );

        featureLayer.on({
          mouseover: () => {
            setHoveredRegion(`${props.name} District (${props.provinceName}): ${summary}`);
            if ('setStyle' in featureLayer) {
              (featureLayer as L.Path).setStyle({ weight: 2.5, color: '#0f3d73' });
            }
          },
          mouseout: () => {
            setHoveredRegion(null);
            layer.resetStyle(featureLayer as L.Path);
          },
          click: () => {
            if ('getBounds' in featureLayer) {
              map.fitBounds((featureLayer as L.Polygon).getBounds(), { padding: [24, 24] });
            }
            onSelectRegionRef.current?.({
              provinceId: props.provinceId,
              districtId: props.districtId,
            });
          },
        });

        if (showLabels && 'getBounds' in featureLayer) {
          const center = (featureLayer as L.Polygon).getBounds().getCenter();
          L.tooltip({
            permanent: true,
            direction: 'center',
            className: 'nsslp-region-label',
          })
            .setLatLng(center)
            .setContent(escapeMapHtml(props.name))
            .addTo(group);
        }
      },
    });

    layer.addTo(group);
  }, [showDistricts, showLabels, shadingMode, baseMap, regionStats, focusedDistrictId, focusedProvinceId]);

  // Render Province Shapefile Layer (ADM1 — 9 Provinces)
  useEffect(() => {
    const map = mapRef.current;
    const group = provinceLayerRef.current;
    if (!map || !group) return;
    group.clearLayers();

    if (!showProvinces) return;

    const layer = L.geoJSON(PROVINCE_GEOJSON, {
      pane: 'provincePane',
      style: (feature) => {
        const props = feature?.properties as ProvinceFeatureProps | undefined;
        const isFocused = focusedProvinceId && focusedProvinceId !== 'all' && props?.provinceId === focusedProvinceId;
        const provColor = (props && PROVINCE_PALETTE[props.provinceId]) || '#0f3d73';
        return {
          color: provColor,
          weight: isFocused ? 3.2 : 2.2,
          fillColor: provColor,
          // Keep interior transparent when Districts are shown so District fills/clicks stay clear
          fillOpacity: showDistricts ? (isFocused ? 0.06 : 0.01) : baseMap === 'osm' ? 0.08 : 0.14,
          interactive: !showDistricts,
        };
      },
      onEachFeature: (feature, featureLayer) => {
        const props = feature.properties as ProvinceFeatureProps;
        const st = regionStats.byProvince.get(props.provinceId);
        const summary = st
          ? `${st.totalSchools} schools · Red ${st.redCount} · Planned ${st.coveragePct}%`
          : '0 schools';

        if (!showDistricts) {
          featureLayer.bindTooltip(
            `<div style="font-size:11px"><strong>${escapeMapHtml(props.name)} Province</strong><br/>${escapeMapHtml(summary)}</div>`,
            { sticky: true },
          );
          featureLayer.on('click', () => {
            if ('getBounds' in featureLayer) {
              map.fitBounds((featureLayer as L.Polygon).getBounds(), { padding: [24, 24] });
            }
            onSelectRegionRef.current?.({ provinceId: props.provinceId });
          });
        }

        if (showLabels && !showDistricts && 'getBounds' in featureLayer) {
          const center = (featureLayer as L.Polygon).getBounds().getCenter();
          L.tooltip({
            permanent: true,
            direction: 'center',
            className: 'nsslp-region-label',
          })
            .setLatLng(center)
            .setContent(escapeMapHtml(props.name))
            .addTo(group);
        }
      },
    });

    layer.addTo(group);
  }, [showProvinces, showDistricts, showLabels, baseMap, regionStats, focusedProvinceId]);

  // Render 396 National Schools Traffic-Light Markers
  useEffect(() => {
    const group = schoolsLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showSchools) return;

    for (const s of visibleSchools) {
      const st = statusMap.get(s.id);
      const light = st?.trafficLight ?? 'red';
      const isInRoute = selectedStopIds?.has(s.id) ?? false;
      const isPlanned = plannedSchoolSet.has(s.id);
      const isInspected = inspectedSchool?.id === s.id;

      const marker = L.circleMarker([s.lat, s.lng], {
        pane: 'schoolPane',
        radius: isInspected ? 8 : isInRoute ? 7 : 5,
        fillColor: LIGHT_COLORS[light],
        fillOpacity: 0.92,
        color: isInRoute ? '#0f3d73' : isPlanned ? '#0f172a' : '#ffffff',
        weight: isInRoute ? 2.5 : isInspected ? 2.5 : 1.2,
      });

      const lastVisit = st?.lastSupervised ?? 'Never';
      const tooltipHtml =
        `<div style="font-size:11px;min-width:170px">` +
        `<div style="font-weight:700;color:#0f3d73">${escapeMapHtml(s.name)}</div>` +
        `<div>Census: ${escapeMapHtml(s.censusNo)} · ${escapeMapHtml(s.districtName)}</div>` +
        `<div>Light: <strong style="color:${LIGHT_COLORS[light]}">${light.toUpperCase()}</strong> · Last: ${escapeMapHtml(lastVisit)}</div>` +
        `${isPlanned ? '<div style="color:#0f3d73;font-weight:600">✓ Scheduled in active plan</div>' : ''}` +
        `${isInRoute ? '<div style="color:#7c3aed;font-weight:600">★ Selected on active route</div>' : ''}` +
        `</div>`;

      marker.bindTooltip(tooltipHtml, { direction: 'top', offset: [0, -4] });
      marker.on('click', () => {
        setInspectedSchool(s);
        onSelectSchoolRef.current?.(s);
      });
      marker.addTo(group);
    }
  }, [visibleSchools, showSchools, statusMap, selectedStopIds, plannedSchoolSet, inspectedSchool]);

  // Render Supervision Route Overlay Layer (Origin + Stops + Polylines)
  useEffect(() => {
    const map = mapRef.current;
    const group = routeLayerRef.current;
    if (!map || !group) return;
    group.clearLayers();

    if (!showRoute || !plannedRoute || plannedRoute.stops.length === 0) return;

    // Main route polyline
    if (plannedRoute.polyline.length >= 2) {
      L.polyline(plannedRoute.polyline, {
        pane: 'routePane',
        color: '#0f3d73',
        weight: 3.5,
        opacity: 0.85,
      }).addTo(group);
    }

    // Dashed return leg polyline
    if (plannedRoute.roundTrip && plannedRoute.returnPolyline.length === 2) {
      L.polyline(plannedRoute.returnPolyline, {
        pane: 'routePane',
        color: '#64748b',
        weight: 2.5,
        dashArray: '6 6',
        opacity: 0.8,
      }).addTo(group);
    }

    // Origin badge marker
    const originIcon = L.divIcon({
      className: '',
      iconSize: [26, 26],
      iconAnchor: [13, 13],
      html: `<div style="width:26px;height:26px;border-radius:9999px;background:#0f3d73;color:#fff;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;">HQ</div>`,
    });
    L.marker([plannedRoute.origin.lat, plannedRoute.origin.lng], {
      pane: 'routePane',
      icon: originIcon,
    })
      .bindTooltip(`<strong>Origin:</strong> ${escapeMapHtml(plannedRoute.origin.label)}`)
      .addTo(group);

    // Numbered stop pins
    for (const stop of plannedRoute.stops) {
      const bg = LIGHT_COLORS[stop.trafficLight];
      const stopIcon = L.divIcon({
        className: '',
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        html: `<div style="width:24px;height:24px;border-radius:9999px;background:${bg};color:#fff;border:2.5px solid #0f3d73;box-shadow:0 2px 6px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;">${stop.sequence}</div>`,
      });

      const stopMarker = L.marker([stop.school.lat, stop.school.lng], {
        pane: 'routePane',
        icon: stopIcon,
      });

      stopMarker.bindTooltip(
        `<div style="font-size:11px">` +
          `<strong>Stop #${stop.sequence} (Day ${stop.dayIndex}): ${escapeMapHtml(stop.school.name)}</strong><br/>` +
          `Leg: ${stop.legRoadKm} km (~${stop.legMinutes} min) · Cum: ${stop.cumulativeRoadKm} km` +
          `${stop.plannedDate ? `<br/>Date: ${escapeMapHtml(stop.plannedDate)}` : ''}` +
          `</div>`,
      );
      stopMarker.on('click', () => {
        setInspectedSchool(stop.school);
        onSelectSchoolRef.current?.(stop.school);
      });
      stopMarker.addTo(group);
    }

    // Fit map bounds around the active route
    const allPts: Array<[number, number]> = [
      [plannedRoute.origin.lat, plannedRoute.origin.lng],
      ...plannedRoute.stops.map((s): [number, number] => [s.school.lat, s.school.lng]),
    ];
    map.fitBounds(allPts, { padding: [36, 36], maxZoom: 12 });
  }, [plannedRoute, showRoute]);

  const handleResetView = () => {
    mapRef.current?.fitBounds(SRI_LANKA_BOUNDS, { padding: [14, 14] });
  };

  const inspectedStatus = inspectedSchool ? statusMap.get(inspectedSchool.id) : undefined;
  const inspectedInRoute = inspectedSchool ? (selectedStopIds?.has(inspectedSchool.id) ?? false) : false;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      {/* Header & Layer Controls */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-nsslp-navy">
            <Layers className="h-4 w-4 text-nsslp-blue" /> {title}
          </h3>
          <p className="text-xs text-slate-500">
            Showing {visibleSchools.length} schools · Click any District to zoom, or click a school marker to inspect.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(['all', 'red', 'amber', 'green'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilterLight(f)}
              className={`rounded-lg border px-2.5 py-1 font-medium capitalize transition ${
                filterLight === f
                  ? 'border-nsslp-navy bg-nsslp-navy text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {f}
            </button>
          ))}
          {supervisions.length > 0 && (
            <button
              type="button"
              onClick={() => setPlannedOnly((v) => !v)}
              className={`rounded-lg border px-2.5 py-1 font-medium transition ${
                plannedOnly
                  ? 'border-nsslp-green bg-nsslp-green text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              Planned Only
            </button>
          )}
          <button
            type="button"
            onClick={handleResetView}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
            title="Fit Full Sri Lanka Extent"
          >
            <Maximize2 className="h-3.5 w-3.5" /> Reset View
          </button>
        </div>
      </div>

      {/* GIS Layer Toolbar */}
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="font-semibold text-slate-700">Basemap:</span>
          <select
            value={baseMap}
            onChange={(e) => setBaseMap(e.target.value as 'offline_vector' | 'osm')}
            className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs"
            aria-label="Select Basemap Layer"
          >
            <option value="offline_vector">Offline Sri Lanka Vector GIS</option>
            <option value="osm">OpenStreetMap Roads (Online)</option>
          </select>
        </div>

        <label className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
          <input
            type="checkbox"
            checked={showProvinces}
            onChange={(e) => setShowProvinces(e.target.checked)}
            className="rounded border-slate-300 text-nsslp-navy"
          />
          Provinces (9)
        </label>

        <label className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
          <input
            type="checkbox"
            checked={showDistricts}
            onChange={(e) => setShowDistricts(e.target.checked)}
            className="rounded border-slate-300 text-nsslp-navy"
          />
          Districts (25)
        </label>

        <label className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
          <input
            type="checkbox"
            checked={showSchools}
            onChange={(e) => setShowSchools(e.target.checked)}
            className="rounded border-slate-300 text-nsslp-navy"
          />
          Schools ({visibleSchools.length})
        </label>

        <label className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
          <input
            type="checkbox"
            checked={showLabels}
            onChange={(e) => setShowLabels(e.target.checked)}
            className="rounded border-slate-300 text-nsslp-navy"
          />
          Region Labels
        </label>

        {plannedRoute && plannedRoute.stops.length > 0 && (
          <label className="flex cursor-pointer items-center gap-1.5 font-medium text-nsslp-navy">
            <input
              type="checkbox"
              checked={showRoute}
              onChange={(e) => setShowRoute(e.target.checked)}
              className="rounded border-slate-300 text-nsslp-navy"
            />
            <Route className="h-3.5 w-3.5" /> Route Path ({plannedRoute.stops.length})
          </label>
        )}

        {showDistricts && (
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-700">District Shading:</span>
            <select
              value={shadingMode}
              onChange={(e) => setShadingMode(e.target.value as DistrictShadingMode)}
              className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs"
              aria-label="District Choropleth Shading"
            >
              <option value="outline">Clean Outline</option>
              <option value="red_heat">Red Alert Concentration (%)</option>
              <option value="coverage">Active Plan Coverage (%)</option>
            </select>
          </div>
        )}
      </div>

      {/* Map Canvas + Inspector Side Panel */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
        <div className="relative overflow-hidden rounded-lg border border-slate-200 lg:col-span-3">
          <div ref={containerRef} className={`${heightClass} w-full`} />
          {hoveredRegion && (
            <div className="pointer-events-none absolute bottom-2 left-2 z-[500] rounded-md bg-white/95 px-2.5 py-1 text-[11px] font-medium text-slate-800 shadow">
              {hoveredRegion}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3">
          {/* Inspected School Card */}
          {inspectedSchool ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="font-bold text-nsslp-navy">{inspectedSchool.name}</div>
                <TrafficBadge light={inspectedStatus?.trafficLight ?? 'red'} />
              </div>
              <div className="mt-1 text-slate-600">
                Census: <span className="font-mono">{inspectedSchool.censusNo}</span>
              </div>
              <div className="text-slate-600">
                {inspectedSchool.districtName} District · {inspectedSchool.provinceName} Province
              </div>
              <div className="mt-1 text-slate-500">
                Zone: {inspectedSchool.zone} · Type: {inspectedSchool.schoolType} · {inspectedSchool.medium}
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-500">
                GPS: {inspectedSchool.lat.toFixed(5)}, {inspectedSchool.lng.toFixed(5)}
              </div>
              <div className="mt-1 text-slate-600">
                Last Visit: <strong>{inspectedStatus?.lastSupervised ?? 'Never'}</strong> · 5y Count:{' '}
                <strong>{inspectedStatus?.timesSupervised5y ?? 0}</strong>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {onToggleRouteStop && (
                  <button
                    type="button"
                    onClick={() => onToggleRouteStop(inspectedSchool)}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold text-white ${
                      inspectedInRoute ? 'bg-rose-600 hover:bg-rose-700' : 'bg-nsslp-green hover:bg-emerald-700'
                    }`}
                  >
                    {inspectedInRoute ? (
                      <>
                        <Trash2 className="h-3 w-3" /> Remove from Route
                      </>
                    ) : (
                      <>
                        <Plus className="h-3 w-3" /> Add Stop to Route
                      </>
                    )}
                  </button>
                )}
                {onSelectSchool && (
                  <button
                    type="button"
                    onClick={() => onSelectSchool(inspectedSchool)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Navigation className="h-3 w-3" /> Full Profile
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-3 text-xs text-slate-500">
              Click any National School marker on the map to view GPS coordinates, traffic-light priority, or add it as
              a supervision route stop. Click any District polygon to zoom to that district.
            </div>
          )}

          {/* Legend */}
          <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-600">
            <div className="mb-2 font-semibold text-slate-800">Map Layers & Traffic Lights</div>
            <div className="space-y-1.5 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="inline-block h-3 w-3 rounded-full bg-emerald-600 ring-1 ring-white" />
                <span>Green: Within 12m, Green rating, No open actions</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block h-3 w-3 rounded-full bg-amber-600 ring-1 ring-white" />
                <span>Amber: 12–24m, Amber rating, or Open follow-up</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block h-3 w-3 rounded-full bg-rose-600 ring-1 ring-white" />
                <span>Red: &gt;24m / Never, Red rating, or Overdue</span>
              </div>
              {supervisions.length > 0 && (
                <div className="flex items-center gap-2 pt-0.5">
                  <span className="inline-block h-3 w-3 rounded-full bg-slate-300 ring-2 ring-slate-900" />
                  <span>Dark outer ring: Scheduled in active plan</span>
                </div>
              )}
              <div className="flex items-center gap-2 pt-0.5">
                <span className="inline-block h-0.5 w-4 bg-nsslp-navy" />
                <span>Solid line: Province border / Route leg</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-slate-500" />
                <span>Dashed line: District border / Return leg</span>
              </div>
            </div>
          </div>

          {/* Active Route Summary Mini-Box (when route provided) */}
          {plannedRoute && plannedRoute.stops.length > 0 && (
            <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-3 text-xs">
              <div className="font-bold text-nsslp-navy">Active Route Summary</div>
              <div className="mt-1 grid grid-cols-2 gap-1 text-[11px] text-slate-700">
                <div>
                  Stops: <strong>{plannedRoute.stops.length}</strong>
                </div>
                <div>
                  Est. Days: <strong>{plannedRoute.totalDays}</strong>
                </div>
                <div>
                  Road Distance: <strong>{plannedRoute.totalRoadKm} km</strong>
                </div>
                <div>
                  Drive Time: <strong>{Math.floor(plannedRoute.totalMinutes / 60)}h {plannedRoute.totalMinutes % 60}m</strong>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
