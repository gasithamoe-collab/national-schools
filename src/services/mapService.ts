import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import rawProvinces from '../data/geo/sriLankaProvinces.json';
import rawDistricts from '../data/geo/sriLankaDistricts.json';
import { DISTRICT_CENTROIDS, DISTRICT_MAP, haversineKm } from '../data/geography';
import type {
  Employee,
  GlobalSettings,
  School,
  SchoolStatusSummary,
  Supervision,
  TrafficLight,
} from '../types/domain';
import { sanitizeSpreadsheetCell } from '../utils/security';

export interface ProvinceFeatureProps {
  provinceId: string;
  code: number;
  name: string;
  shapeISO: string;
}

export interface DistrictFeatureProps {
  districtId: string;
  provinceId: string;
  provinceName: string;
  code: number;
  name: string;
  shapeISO: string;
}

export type ProvinceGeoJson = FeatureCollection<Polygon | MultiPolygon, ProvinceFeatureProps>;
export type DistrictGeoJson = FeatureCollection<Polygon | MultiPolygon, DistrictFeatureProps>;

export const PROVINCE_GEOJSON = rawProvinces as unknown as ProvinceGeoJson;
export const DISTRICT_GEOJSON = rawDistricts as unknown as DistrictGeoJson;

export const SRI_LANKA_BOUNDS: [[number, number], [number, number]] = [
  [5.82, 79.48],
  [9.88, 81.92],
];

export const MOE_HEADQUARTERS = {
  id: 'moe-hq',
  label: 'Ministry of Education (Isurupaya, Battaramulla)',
  lat: 6.8935,
  lng: 79.9279,
  districtId: 'dist-11',
};

/** Sri Lanka highway/regional road winding factor vs straight-line Haversine */
export const ROAD_TORTUOSITY_FACTOR = 1.32;
/** Average inter-district road speed (km/h) for planning estimates */
export const AVG_ROAD_SPEED_KMH = 42;

export interface RegionLayerStats {
  regionId: string;
  name: string;
  totalSchools: number;
  greenCount: number;
  amberCount: number;
  redCount: number;
  plannedCount: number;
  coveragePct: number;
  redPct: number;
}

export interface RouteOrigin {
  label: string;
  lat: number;
  lng: number;
}

export interface RouteStop {
  sequence: number;
  school: School;
  trafficLight: TrafficLight;
  legStraightKm: number;
  legRoadKm: number;
  legMinutes: number;
  cumulativeRoadKm: number;
  cumulativeMinutes: number;
  dayIndex: number;
  plannedDate?: string;
  tier?: string;
}

export interface PlannedRoute {
  origin: RouteOrigin;
  stops: RouteStop[];
  roundTrip: boolean;
  returnLegRoadKm: number;
  returnLegMinutes: number;
  totalRoadKm: number;
  totalMinutes: number;
  totalDays: number;
  /** LatLng tuples for drawing the polyline on Leaflet */
  polyline: Array<[number, number]>;
  returnPolyline: Array<[number, number]>;
  warnings: string[];
}

/** Strict HTML entity escaper for Leaflet string popups/tooltips (prevents DOM XSS). */
export function escapeMapHtml(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function estimateRoadKmAndMinutes(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): { straightKm: number; roadKm: number; minutes: number } {
  const straight = haversineKm(lat1, lng1, lat2, lng2);
  const roadKm = Math.round(straight * ROAD_TORTUOSITY_FACTOR * 10) / 10;
  const minutes = Math.round((roadKm / AVG_ROAD_SPEED_KMH) * 60);
  return { straightKm: Math.round(straight * 10) / 10, roadKm, minutes };
}

/** Computes school traffic light & plan coverage metrics grouped by provinceId and districtId. */
export function computeRegionStats(
  schools: School[],
  statusMap: Map<string, SchoolStatusSummary>,
  supervisions: Supervision[],
): {
  byProvince: Map<string, RegionLayerStats>;
  byDistrict: Map<string, RegionLayerStats>;
} {
  const plannedIds = new Set(supervisions.map((s) => s.schoolId));
  const byProvince = new Map<string, RegionLayerStats>();
  const byDistrict = new Map<string, RegionLayerStats>();

  const accumulate = (
    map: Map<string, RegionLayerStats>,
    regionId: string,
    name: string,
    light: TrafficLight,
    isPlanned: boolean,
  ) => {
    let entry = map.get(regionId);
    if (!entry) {
      entry = {
        regionId,
        name,
        totalSchools: 0,
        greenCount: 0,
        amberCount: 0,
        redCount: 0,
        plannedCount: 0,
        coveragePct: 0,
        redPct: 0,
      };
      map.set(regionId, entry);
    }
    entry.totalSchools++;
    if (light === 'green') entry.greenCount++;
    else if (light === 'amber') entry.amberCount++;
    else entry.redCount++;
    if (isPlanned) entry.plannedCount++;
  };

  for (const s of schools) {
    const light = statusMap.get(s.id)?.trafficLight ?? 'red';
    const isPlanned = plannedIds.has(s.id);
    accumulate(byProvince, s.provinceId, s.provinceName, light, isPlanned);
    accumulate(byDistrict, s.districtId, s.districtName, light, isPlanned);
  }

  for (const map of [byProvince, byDistrict]) {
    for (const st of map.values()) {
      st.coveragePct = st.totalSchools > 0 ? Math.round((st.plannedCount / st.totalSchools) * 100) : 0;
      st.redPct = st.totalSchools > 0 ? Math.round((st.redCount / st.totalSchools) * 100) : 0;
    }
  }

  return { byProvince, byDistrict };
}

/**
 * Computes total route road distance for a candidate ordered array of schools from origin.
 */
function routeDistanceKm(origin: RouteOrigin, ordered: School[], roundTrip: boolean): number {
  if (ordered.length === 0) return 0;
  let total = haversineKm(origin.lat, origin.lng, ordered[0].lat, ordered[0].lng);
  for (let i = 1; i < ordered.length; i++) {
    total += haversineKm(ordered[i - 1].lat, ordered[i - 1].lng, ordered[i].lat, ordered[i].lng);
  }
  if (roundTrip) {
    const last = ordered[ordered.length - 1];
    total += haversineKm(last.lat, last.lng, origin.lat, origin.lng);
  }
  return total;
}

/**
 * Optimizes a supervision visit sequence using Nearest-Neighbor construction + 2-opt refinement.
 */
export function optimizeSupervisionRoute(params: {
  origin: RouteOrigin;
  schools: School[];
  statusMap: Map<string, SchoolStatusSummary>;
  optimizeOrder?: boolean;
  roundTrip?: boolean;
  maxStopsPerDay?: number;
  maxKmPerDay?: number;
  visitMetadataBySchoolId?: Map<string, { plannedDate?: string; tier?: string }>;
}): PlannedRoute {
  const {
    origin,
    schools,
    statusMap,
    optimizeOrder = true,
    roundTrip = true,
    maxStopsPerDay = 2,
    maxKmPerDay = 150,
    visitMetadataBySchoolId,
  } = params;

  if (schools.length === 0) {
    return {
      origin,
      stops: [],
      roundTrip,
      returnLegRoadKm: 0,
      returnLegMinutes: 0,
      totalRoadKm: 0,
      totalMinutes: 0,
      totalDays: 0,
      polyline: [],
      returnPolyline: [],
      warnings: [],
    };
  }

  let ordered: School[] = [...schools];

  if (optimizeOrder && ordered.length > 1) {
    // 1. Nearest-Neighbor starting from origin
    const remaining = [...ordered];
    const nn: School[] = [];
    let curLat = origin.lat;
    let curLng = origin.lng;
    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const d = haversineKm(curLat, curLng, remaining[i].lat, remaining[i].lng);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const [picked] = remaining.splice(bestIdx, 1);
      nn.push(picked);
      curLat = picked.lat;
      curLng = picked.lng;
    }

    // 2. Bounded 2-opt local improvement
    ordered = nn;
    if (ordered.length >= 3) {
      let improved = true;
      let passes = 0;
      let bestLen = routeDistanceKm(origin, ordered, roundTrip);
      while (improved && passes < 40) {
        improved = false;
        passes++;
        for (let i = 0; i < ordered.length - 1; i++) {
          for (let j = i + 1; j < ordered.length; j++) {
            const candidate = [
              ...ordered.slice(0, i),
              ...ordered.slice(i, j + 1).reverse(),
              ...ordered.slice(j + 1),
            ];
            const candLen = routeDistanceKm(origin, candidate, roundTrip);
            if (candLen + 0.05 < bestLen) {
              ordered = candidate;
              bestLen = candLen;
              improved = true;
            }
          }
        }
      }
    }
  }

  const stops: RouteStop[] = [];
  const polyline: Array<[number, number]> = [[origin.lat, origin.lng]];
  const warnings: string[] = [];

  let prevLat = origin.lat;
  let prevLng = origin.lng;
  let cumKm = 0;
  let cumMin = 0;
  let curDay = 1;
  let stopsInDay = 0;
  let kmInDay = 0;

  for (let i = 0; i < ordered.length; i++) {
    const sch = ordered[i];
    const leg = estimateRoadKmAndMinutes(prevLat, prevLng, sch.lat, sch.lng);

    if (stopsInDay > 0 && (stopsInDay >= maxStopsPerDay || kmInDay + leg.roadKm > maxKmPerDay)) {
      curDay++;
      stopsInDay = 0;
      kmInDay = 0;
    }
    stopsInDay++;
    kmInDay += leg.roadKm;

    if (leg.roadKm > maxKmPerDay) {
      warnings.push(
        `Leg #${i + 1} to ${sch.name} (${leg.roadKm} km road) exceeds daily travel threshold (${maxKmPerDay} km).`,
      );
    }

    cumKm = Math.round((cumKm + leg.roadKm) * 10) / 10;
    cumMin += leg.minutes;
    const meta = visitMetadataBySchoolId?.get(sch.id);

    stops.push({
      sequence: i + 1,
      school: sch,
      trafficLight: statusMap.get(sch.id)?.trafficLight ?? 'red',
      legStraightKm: leg.straightKm,
      legRoadKm: leg.roadKm,
      legMinutes: leg.minutes,
      cumulativeRoadKm: cumKm,
      cumulativeMinutes: cumMin,
      dayIndex: curDay,
      plannedDate: meta?.plannedDate,
      tier: meta?.tier,
    });

    polyline.push([sch.lat, sch.lng]);
    prevLat = sch.lat;
    prevLng = sch.lng;
  }

  let returnLegRoadKm = 0;
  let returnLegMinutes = 0;
  const returnPolyline: Array<[number, number]> = [];
  if (roundTrip && ordered.length > 0) {
    const last = ordered[ordered.length - 1];
    const ret = estimateRoadKmAndMinutes(last.lat, last.lng, origin.lat, origin.lng);
    returnLegRoadKm = ret.roadKm;
    returnLegMinutes = ret.minutes;
    returnPolyline.push([last.lat, last.lng], [origin.lat, origin.lng]);
  }

  return {
    origin,
    stops,
    roundTrip,
    returnLegRoadKm,
    returnLegMinutes,
    totalRoadKm: Math.round((cumKm + returnLegRoadKm) * 10) / 10,
    totalMinutes: cumMin + returnLegMinutes,
    totalDays: curDay,
    polyline,
    returnPolyline,
    warnings,
  };
}

/**
 * Builds the chronological supervision route for an active official from the active plan.
 */
export function buildOfficialScheduledRoute(params: {
  official: Employee;
  supervisions: Supervision[];
  schoolsMap: Map<string, School>;
  statusMap: Map<string, SchoolStatusSummary>;
  settings: GlobalSettings;
}): PlannedRoute {
  const { official, supervisions, schoolsMap, statusMap, settings } = params;
  const districtId = official.temporaryDistrictId || official.permanentDistrictId;
  const baseCenter = DISTRICT_CENTROIDS[districtId] ?? MOE_HEADQUARTERS;
  const districtName = DISTRICT_MAP.get(districtId)?.name ?? 'Colombo';

  const origin: RouteOrigin = {
    label: `${official.name} Base (${districtName} District)`,
    lat: baseCenter.lat,
    lng: baseCenter.lng,
  };

  const mySups = supervisions
    .filter((s) => s.officials.some((o) => o.employeeId === official.id))
    .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate));

  const schools: School[] = [];
  const metaMap = new Map<string, { plannedDate?: string; tier?: string }>();
  for (const sup of mySups) {
    const sch = schoolsMap.get(sup.schoolId);
    if (sch) {
      schools.push(sch);
      metaMap.set(sch.id, { plannedDate: sup.plannedDate, tier: sup.tier });
    }
  }

  return optimizeSupervisionRoute({
    origin,
    schools,
    statusMap,
    optimizeOrder: false, // Preserve scheduled date order
    roundTrip: false,
    maxStopsPerDay: settings.visitsPerDay,
    maxKmPerDay: settings.maxTravelKmPerDay,
    visitMetadataBySchoolId: metaMap,
  });
}

/**
 * Finds nearest schools around an anchor coordinate, prioritising Red -> Amber -> Green.
 */
export function findNearbyPrioritySchools(params: {
  anchorLat: number;
  anchorLng: number;
  schools: School[];
  statusMap: Map<string, SchoolStatusSummary>;
  excludeIds?: Set<string>;
  maxRadiusKm?: number;
  limit?: number;
}): Array<{ school: School; roadKm: number; light: TrafficLight }> {
  const { anchorLat, anchorLng, schools, statusMap, excludeIds, maxRadiusKm = 60, limit = 8 } = params;
  const lightRank: Record<TrafficLight, number> = { red: 0, amber: 1, green: 2 };

  return schools
    .filter((s) => !excludeIds?.has(s.id))
    .map((s) => {
      const { roadKm } = estimateRoadKmAndMinutes(anchorLat, anchorLng, s.lat, s.lng);
      const light = statusMap.get(s.id)?.trafficLight ?? 'red';
      return { school: s, roadKm, light };
    })
    .filter((x) => x.roadKm <= maxRadiusKm)
    .sort((a, b) => {
      if (lightRank[a.light] !== lightRank[b.light]) {
        return lightRank[a.light] - lightRank[b.light];
      }
      return a.roadKm - b.roadKm;
    })
    .slice(0, limit);
}

/** Exports a planned supervision route as RFC 7946 GeoJSON FeatureCollection. */
export function buildRouteGeoJson(route: PlannedRoute): string {
  const features: Array<Record<string, unknown>> = [
    {
      type: 'Feature',
      properties: {
        kind: 'origin',
        label: route.origin.label,
      },
      geometry: {
        type: 'Point',
        coordinates: [route.origin.lng, route.origin.lat],
      },
    },
    ...route.stops.map((st) => ({
      type: 'Feature',
      properties: {
        kind: 'stop',
        sequence: st.sequence,
        dayIndex: st.dayIndex,
        censusNo: st.school.censusNo,
        name: st.school.name,
        district: st.school.districtName,
        province: st.school.provinceName,
        trafficLight: st.trafficLight,
        legRoadKm: st.legRoadKm,
        cumulativeRoadKm: st.cumulativeRoadKm,
        plannedDate: st.plannedDate ?? null,
      },
      geometry: {
        type: 'Point',
        coordinates: [st.school.lng, st.school.lat],
      },
    })),
  ];

  if (route.polyline.length >= 2) {
    features.push({
      type: 'Feature',
      properties: {
        kind: 'route_line',
        totalRoadKm: route.totalRoadKm,
        totalMinutes: route.totalMinutes,
        totalDays: route.totalDays,
      },
      geometry: {
        type: 'LineString',
        coordinates: route.polyline.map(([lat, lng]) => [lng, lat]),
      },
    });
  }

  return JSON.stringify({ type: 'FeatureCollection', features }, null, 2);
}

/** Builds a formula-injection-safe CSV string for a supervision route itinerary. */
export function buildRouteCsv(route: PlannedRoute): string {
  const headers = [
    'Stop #',
    'Day',
    'Planned Date',
    'Census No',
    'School Name',
    'District',
    'Province',
    'Zone',
    'Traffic Light',
    'Lat',
    'Lng',
    'Leg Road (km)',
    'Drive Time (min)',
    'Cumulative (km)',
  ];
  const csvEscape = (v: string | number | undefined) => {
    const safe = sanitizeSpreadsheetCell(v ?? '');
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const lines = [headers.map(csvEscape).join(',')];
  for (const st of route.stops) {
    lines.push(
      [
        st.sequence,
        st.dayIndex,
        st.plannedDate ?? '',
        st.school.censusNo,
        st.school.name,
        st.school.districtName,
        st.school.provinceName,
        st.school.zone,
        st.trafficLight.toUpperCase(),
        st.school.lat,
        st.school.lng,
        st.legRoadKm,
        st.legMinutes,
        st.cumulativeRoadKm,
      ]
        .map(csvEscape)
        .join(','),
    );
  }
  return lines.join('\r\n');
}
