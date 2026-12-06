import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  CircleDot,
  Layers,
  Maximize2,
  Navigation,
  Plus,
  Route,
  Ruler,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  computeRegionStats,
  DEFAULT_DISTANCE_RINGS_KM,
  DISTRICT_GEOJSON,
  escapeMapHtml,
  MAIN_ROADS_GEOJSON,
  measureDistanceChain,
  MOE_HEADQUARTERS,
  PROVINCE_GEOJSON,
  SRI_LANKA_BOUNDS,
  summarizeDistanceRings,
  type DistanceWaypoint,
  type DistrictFeatureProps,
  type MainRoadFeatureProps,
  type PlannedRoute,
  type ProvinceFeatureProps,
} from '../services/mapService';
import type { School, SchoolStatusSummary, Supervision, TrafficLight } from '../types/domain';
import { TrafficBadge } from './TrafficBadge';

export type DistrictShadingMode = 'outline' | 'red_heat' | 'coverage';
export type RoadLevelFilter = 'all' | 'primary_up' | 'trunk_up';

interface SriLankaMapProps {
  schools: School[];
  statusMap: Map<string, SchoolStatusSummary>;
  supervisions?: Supervision[];
  plannedRoute?: PlannedRoute | null;
  selectedStopIds?: Set<string>;
  focusedProvinceId?: string;
  focusedDistrictId?: string;
  pickOnMapMode?: boolean;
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
  pickOnMapMode = false,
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
  const roadsLayerRef = useRef<L.LayerGroup | null>(null);
  const distanceRingsLayerRef = useRef<L.LayerGroup | null>(null);
  const measureLayerRef = useRef<L.LayerGroup | null>(null);
  const schoolsLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);

  // Layer & Filter States
  const [baseMap, setBaseMap] = useState<'offline_vector' | 'osm'>('offline_vector');
  const [showProvinces, setShowProvinces] = useState(true);
  const [showDistricts, setShowDistricts] = useState(true);
  const [showMainRoads, setShowMainRoads] = useState(true);
  const [roadLevelFilter, setRoadLevelFilter] = useState<RoadLevelFilter>('all');
  const [showDistanceRings, setShowDistanceRings] = useState(false);
  const [showRouteDistances, setShowRouteDistances] = useState(true);
  const [measureMode, setMeasureMode] = useState(false);
  const [measureWaypoints, setMeasureWaypoints] = useState<DistanceWaypoint[]>([]);
  const [customAnchor, setCustomAnchor] = useState<DistanceWaypoint | null>(null);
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
  const onToggleRouteStopRef = useRef(onToggleRouteStop);
  onToggleRouteStopRef.current = onToggleRouteStop;
  const pickOnMapRef = useRef(pickOnMapMode);
  pickOnMapRef.current = pickOnMapMode;
  const measureModeRef = useRef(measureMode);
  measureModeRef.current = measureMode;

  const activeDistanceAnchor = useMemo<DistanceWaypoint>(() => {
    if (customAnchor) return customAnchor;
    if (plannedRoute?.origin) {
      return {
        lat: plannedRoute.origin.lat,
        lng: plannedRoute.origin.lng,
        label: plannedRoute.origin.label,
      };
    }
    return {
      lat: MOE_HEADQUARTERS.lat,
      lng: MOE_HEADQUARTERS.lng,
      label: MOE_HEADQUARTERS.label,
    };
  }, [customAnchor, plannedRoute]);

  const distanceRingSummary = useMemo(() => {
    if (!showDistanceRings) return [];
    return summarizeDistanceRings({
      anchorLat: activeDistanceAnchor.lat,
      anchorLng: activeDistanceAnchor.lng,
      schools: visibleSchools,
      statusMap,
      radiiKm: DEFAULT_DISTANCE_RINGS_KM,
    });
  }, [showDistanceRings, activeDistanceAnchor, visibleSchools, statusMap]);

  const measureSummary = useMemo(() => measureDistanceChain(measureWaypoints), [measureWaypoints]);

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
    map.createPane('roadsPane');
    map.getPane('roadsPane')!.style.zIndex = '430';
    map.createPane('distancePane');
    map.getPane('distancePane')!.style.zIndex = '435';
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
    roadsLayerRef.current = L.layerGroup().addTo(map);
    distanceRingsLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    measureLayerRef.current = L.layerGroup().addTo(map);
    schoolsLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (!measureModeRef.current) return;
      const { lat, lng } = e.latlng;
      setMeasureWaypoints((prev) => [
        ...prev,
        { lat, lng, label: `Point ${prev.length + 1} (${lat.toFixed(3)}, ${lng.toFixed(3)})` },
      ]);
    });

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
            if (measureModeRef.current) return;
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
            if (measureModeRef.current) return;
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

  // Render Sri Lanka Multi-Level Roads Layer (Thick Blue Expressways + Hierarchical Black Roads)
  useEffect(() => {
    const group = roadsLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showMainRoads) return;

    const layer = L.geoJSON(MAIN_ROADS_GEOJSON, {
      pane: 'roadsPane',
      filter: (feature) => {
        const kind = (feature?.properties as MainRoadFeatureProps | undefined)?.kind;
        if (roadLevelFilter === 'trunk_up') return kind === 'expressway' || kind === 'trunk';
        if (roadLevelFilter === 'primary_up') return kind !== 'secondary';
        return true;
      },
      style: (feature) => {
        const kind = (feature?.properties as MainRoadFeatureProps | undefined)?.kind;
        if (kind === 'expressway') {
          return { color: '#1d4ed8', weight: 4.5, opacity: 0.92 };
        }
        if (kind === 'trunk') {
          return { color: '#09090b', weight: 2.8, opacity: 0.85 };
        }
        if (kind === 'primary') {
          return { color: '#18181b', weight: 1.7, opacity: 0.72 };
        }
        return { color: '#27272a', weight: 1.0, opacity: 0.52 };
      },
      onEachFeature: (feature, featureLayer) => {
        const props = feature.properties as MainRoadFeatureProps;
        const typeLabel =
          props.kind === 'expressway'
            ? 'Expressway (Highway)'
            : props.kind === 'trunk'
              ? 'A-Grade Trunk Road'
              : props.kind === 'primary'
                ? 'Primary Regional Road'
                : 'Secondary Road';
        const roadTitle = [props.ref, props.name].filter(Boolean).join(' — ') || 'Road Segment';
        featureLayer.bindTooltip(
          `<div style="font-size:11px"><strong>${escapeMapHtml(typeLabel)}</strong><br/>${escapeMapHtml(roadTitle)}</div>`,
          { sticky: true },
        );
      },
    });
    layer.addTo(group);
  }, [showMainRoads, roadLevelFilter]);

  // Render Concentric Distance Rings Layer (25, 50, 100, 150 km)
  useEffect(() => {
    const group = distanceRingsLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showDistanceRings) return;

    for (const rKm of DEFAULT_DISTANCE_RINGS_KM) {
      L.circle([activeDistanceAnchor.lat, activeDistanceAnchor.lng], {
        pane: 'distancePane',
        radius: rKm * 1000,
        color: rKm === 150 ? '#dc2626' : '#0284c7',
        weight: rKm === 150 ? 1.8 : 1.2,
        dashArray: '5 5',
        fillColor: '#38bdf8',
        fillOpacity: 0.03,
        interactive: false,
      }).addTo(group);

      // North-edge distance badge (1 deg lat ≈ 111.32 km)
      const labelLat = activeDistanceAnchor.lat + rKm / 111.32;
      L.marker([labelLat, activeDistanceAnchor.lng], {
        pane: 'distancePane',
        interactive: false,
        icon: L.divIcon({
          className: '',
          iconSize: [52, 16],
          iconAnchor: [26, 8],
          html: `<div style="background:rgba(255,255,255,0.92);border:1px solid #0284c7;border-radius:4px;padding:0 4px;font-size:10px;font-weight:700;color:#0369a1;text-align:center;white-space:nowrap;">${rKm} km</div>`,
        }),
      }).addTo(group);
    }

    // Center anchor marker
    L.circleMarker([activeDistanceAnchor.lat, activeDistanceAnchor.lng], {
      pane: 'distancePane',
      radius: 6,
      color: '#0369a1',
      fillColor: '#38bdf8',
      fillOpacity: 0.9,
      weight: 2,
    })
      .bindTooltip(`<strong>Distance Anchor:</strong> ${escapeMapHtml(activeDistanceAnchor.label)}`)
      .addTo(group);
  }, [showDistanceRings, activeDistanceAnchor]);

  // Render Interactive Distance Measurement Chain Layer
  useEffect(() => {
    const group = measureLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (measureSummary.waypoints.length === 0) return;

    for (const leg of measureSummary.legs) {
      L.polyline(leg.roadPolyline, {
        pane: 'distancePane',
        color: '#7c3aed',
        weight: 3.2,
        dashArray: '6 4',
        opacity: 0.92,
      }).addTo(group);

      L.marker([leg.midLat, leg.midLng], {
        pane: 'distancePane',
        interactive: false,
        icon: L.divIcon({
          className: '',
          iconSize: [120, 18],
          iconAnchor: [60, 9],
          html: `<div style="background:#f5f3ff;border:1px solid #7c3aed;border-radius:4px;padding:1px 4px;font-size:10px;font-weight:700;color:#5b21b6;text-align:center;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.15);">${leg.roadKm} km road</div>`,
        }),
      }).addTo(group);
    }

    measureSummary.waypoints.forEach((wp, idx) => {
      L.marker([wp.lat, wp.lng], {
        pane: 'distancePane',
        icon: L.divIcon({
          className: '',
          iconSize: [20, 20],
          iconAnchor: [10, 10],
          html: `<div style="width:20px;height:20px;border-radius:9999px;background:#7c3aed;color:#fff;border:2px solid #fff;font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(0,0,0,.3);">${idx + 1}</div>`,
        }),
      })
        .bindTooltip(`<strong>Measure #${idx + 1}:</strong> ${escapeMapHtml(wp.label)}`)
        .addTo(group);
    });
  }, [measureSummary]);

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
      marker.on('click', (e) => {
        if (measureModeRef.current) {
          L.DomEvent.stopPropagation(e);
          setMeasureWaypoints((prev) => [
            ...prev,
            { lat: s.lat, lng: s.lng, label: `${s.name} (${s.districtName})` },
          ]);
          return;
        }
        setInspectedSchool(s);
        if (pickOnMapRef.current && onToggleRouteStopRef.current) {
          L.DomEvent.stopPropagation(e);
          onToggleRouteStopRef.current(s);
        }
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

    // Main road-following route polyline
    if (plannedRoute.polyline.length >= 2) {
      L.polyline(plannedRoute.polyline, {
        pane: 'routePane',
        color: '#0f3d73',
        weight: 4,
        opacity: 0.9,
      }).addTo(group);
    }

    // Dashed return leg road polyline
    if (plannedRoute.roundTrip && plannedRoute.returnPolyline.length >= 2) {
      L.polyline(plannedRoute.returnPolyline, {
        pane: 'routePane',
        color: '#475569',
        weight: 2.6,
        dashArray: '6 6',
        opacity: 0.85,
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
        if (pickOnMapRef.current && onToggleRouteStopRef.current) {
          onToggleRouteStopRef.current(stop.school);
        }
        onSelectSchoolRef.current?.(stop.school);
      });
      stopMarker.addTo(group);

      // Midpoint distance calculation badge along the actual road polyline
      if (showRouteDistances) {
        L.marker([stop.legMidLat, stop.legMidLng], {
          pane: 'distancePane',
          interactive: false,
          icon: L.divIcon({
            className: '',
            iconSize: [78, 16],
            iconAnchor: [39, 8],
            html: `<div style="background:rgba(15,61,115,0.92);color:#fff;border-radius:4px;padding:0 5px;font-size:9px;font-weight:700;text-align:center;white-space:nowrap;">${stop.legRoadKm} km</div>`,
          }),
        }).addTo(group);
      }
    }

    // Only fit route bounds automatically when NOT actively picking stops on map (keeps user zoom steady)
    if (!pickOnMapRef.current) {
      const allPts: Array<[number, number]> = [
        [plannedRoute.origin.lat, plannedRoute.origin.lng],
        ...plannedRoute.stops.map((s): [number, number] => [s.school.lat, s.school.lng]),
      ];
      map.fitBounds(allPts, { padding: [36, 36], maxZoom: 12 });
    }
  }, [plannedRoute, showRoute, showRouteDistances]);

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

        <div className="flex items-center gap-1.5">
          <label className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
            <input
              type="checkbox"
              checked={showMainRoads}
              onChange={(e) => setShowMainRoads(e.target.checked)}
              className="rounded border-slate-300 text-blue-700"
            />
            Roads
          </label>
          {showMainRoads && (
            <select
              value={roadLevelFilter}
              onChange={(e) => setRoadLevelFilter(e.target.value as RoadLevelFilter)}
              className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px]"
              aria-label="Road Hierarchy Filter"
            >
              <option value="all">All Levels (E, A, Pri, Sec)</option>
              <option value="primary_up">Highways + A + Primary</option>
              <option value="trunk_up">Highways + A-Roads Only</option>
            </select>
          )}
        </div>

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
            checked={showDistanceRings}
            onChange={(e) => setShowDistanceRings(e.target.checked)}
            className="rounded border-slate-300 text-sky-600"
          />
          Distance Rings (km)
        </label>

        <button
          type="button"
          onClick={() => setMeasureMode((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold transition ${
            measureMode
              ? 'border-violet-600 bg-violet-600 text-white shadow-sm'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
          }`}
          title="Click schools or map points to calculate multi-leg straight & road distances"
        >
          <Ruler className="h-3.5 w-3.5" /> {measureMode ? 'Measuring (Click Map)' : 'Measure Distance'}
        </button>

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
          <>
            <label className="flex cursor-pointer items-center gap-1.5 font-medium text-nsslp-navy">
              <input
                type="checkbox"
                checked={showRoute}
                onChange={(e) => setShowRoute(e.target.checked)}
                className="rounded border-slate-300 text-nsslp-navy"
              />
              <Route className="h-3.5 w-3.5" /> Route Path ({plannedRoute.stops.length})
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={showRouteDistances}
                onChange={(e) => setShowRouteDistances(e.target.checked)}
                className="rounded border-slate-300 text-nsslp-navy"
              />
              Leg km Labels
            </label>
            <button
              type="button"
              onClick={() => {
                const allPts: Array<[number, number]> = [
                  [plannedRoute.origin.lat, plannedRoute.origin.lng],
                  ...plannedRoute.stops.map((s): [number, number] => [s.school.lat, s.school.lng]),
                ];
                mapRef.current?.fitBounds(allPts, { padding: [36, 36], maxZoom: 12 });
              }}
              className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-nsslp-navy hover:bg-slate-100"
            >
              Fit Route
            </button>
          </>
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
        <div
          className={`relative isolate overflow-hidden rounded-lg border border-slate-200 lg:col-span-3 ${
            measureMode ? 'cursor-crosshair' : ''
          }`}
        >
          <div ref={containerRef} className={`${heightClass} w-full`} />
          {measureMode ? (
            <div className="pointer-events-none absolute top-2 right-2 z-[500] rounded-md bg-violet-700/95 px-2.5 py-1 text-[11px] font-semibold text-white shadow">
              Distance Ruler Active: Click schools or map points
            </div>
          ) : (
            pickOnMapMode && (
              <div className="pointer-events-none absolute top-2 right-2 z-[500] rounded-md bg-emerald-700/95 px-2.5 py-1 text-[11px] font-semibold text-white shadow">
                Pick Mode Active: Click any school marker to add/remove stop
              </div>
            )
          )}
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
                <button
                  type="button"
                  onClick={() => {
                    setCustomAnchor({
                      lat: inspectedSchool.lat,
                      lng: inspectedSchool.lng,
                      label: `${inspectedSchool.name} (${inspectedSchool.districtName})`,
                    });
                    setShowDistanceRings(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-100"
                >
                  <CircleDot className="h-3 w-3" /> Distance Rings Here
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-3 text-xs text-slate-500">
              Click any National School marker on the map to view GPS coordinates, traffic-light priority, or add it as
              a supervision route stop. Click any District polygon to zoom to that district.
            </div>
          )}

          {/* Distance Ruler Calculation Card */}
          {(measureMode || measureWaypoints.length > 0) && (
            <div className="rounded-lg border border-violet-200 bg-violet-50/70 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1 font-bold text-violet-900">
                  <Ruler className="h-3.5 w-3.5" /> Distance Calculator ({measureWaypoints.length} pts)
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    disabled={measureWaypoints.length === 0}
                    onClick={() => setMeasureWaypoints((prev) => prev.slice(0, -1))}
                    className="rounded border border-violet-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-40"
                    title="Undo Last Waypoint"
                  >
                    <Undo2 className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={measureWaypoints.length === 0}
                    onClick={() => setMeasureWaypoints([])}
                    className="rounded border border-violet-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-40"
                  >
                    Clear
                  </button>
                </div>
              </div>
              {measureSummary.legs.length === 0 ? (
                <p className="mt-1.5 text-[11px] text-violet-800">
                  Click 2 or more points or school pins on the map to measure straight-line (Haversine) and road
                  distances.
                </p>
              ) : (
                <div className="mt-2 space-y-1.5 text-[11px] text-slate-700">
                  <div className="grid grid-cols-2 gap-1 rounded bg-white p-1.5 font-semibold text-violet-950">
                    <div>Straight: {measureSummary.totalStraightKm} km</div>
                    <div>Est. Road: {measureSummary.totalRoadKm} km</div>
                    <div className="col-span-2 text-slate-600">
                      Est. Drive (~42 km/h): {Math.floor(measureSummary.totalMinutes / 60)}h{' '}
                      {measureSummary.totalMinutes % 60}m
                    </div>
                  </div>
                  <div className="max-h-28 space-y-1 overflow-auto">
                    {measureSummary.legs.map((leg) => (
                      <div key={leg.index} className="rounded border border-violet-100 bg-white/80 px-2 py-1">
                        <div className="truncate font-semibold text-slate-800">
                          #{leg.index}: {leg.fromLabel} → {leg.toLabel}
                        </div>
                        <div className="text-[10px] text-slate-600">
                          {leg.roadKm} km road ({leg.straightKm} km straight · ~{leg.minutes} min)
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Distance Rings Catchment Summary */}
          {showDistanceRings && (
            <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1 font-bold text-sky-900">
                  <CircleDot className="h-3.5 w-3.5" /> Catchment Rings (Haversine)
                </span>
                {customAnchor && (
                  <button
                    type="button"
                    onClick={() => setCustomAnchor(null)}
                    className="text-[10px] font-semibold text-sky-700 underline"
                  >
                    Reset Origin
                  </button>
                )}
              </div>
              <div className="mt-0.5 truncate text-[10px] text-slate-600">Anchor: {activeDistanceAnchor.label}</div>
              <div className="mt-2 space-y-1 text-[11px]">
                {distanceRingSummary.map((ring) => (
                  <div
                    key={ring.radiusKm}
                    className="flex items-center justify-between rounded border border-sky-100 bg-white px-2 py-1"
                  >
                    <span className="font-semibold text-sky-900">&le; {ring.radiusKm} km</span>
                    <span className="text-slate-700">
                      <strong>{ring.schoolCount}</strong> schools (
                      <span className="text-rose-600">{ring.redCount}R</span> /{' '}
                      <span className="text-amber-600">{ring.amberCount}A</span> /{' '}
                      <span className="text-emerald-600">{ring.greenCount}G</span>)
                    </span>
                  </div>
                ))}
              </div>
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
                <span className="inline-block h-[4.5px] w-5 rounded bg-blue-700" />
                <span>Expressway Highway (Thick Blue)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block h-[3px] w-5 bg-zinc-950" />
                <span>A-Grade Trunk Road (Thick Black)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block h-[1.8px] w-5 bg-zinc-900" />
                <span>Primary Regional Road (Medium Black)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block h-[1px] w-5 bg-zinc-700" />
                <span>Secondary Road (Thin Black)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-sky-600" />
                <span>Distance Rings (25 / 50 / 100 / 150 km)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-violet-600" />
                <span>Distance Ruler (Road Path)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block h-0.5 w-4 bg-nsslp-navy" />
                <span>Solid navy: Province / Planned Route</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-slate-500" />
                <span>Dashed slate: District / Return leg</span>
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
