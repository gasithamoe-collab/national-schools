import { describe, expect, it } from 'vitest';
import { DISTRICTS, PROVINCES } from '../src/data/geography';
import { REAL_SCHOOLS, SYNTHETIC_FOLLOWUPS, SYNTHETIC_HISTORY } from '../src/data/syntheticSeed';
import { computeSchoolStatusSummary, DEFAULT_GLOBAL_SETTINGS } from '../src/engine/rules';
import {
  buildRouteCsv,
  buildRouteGeoJson,
  computeRegionStats,
  DISTRICT_GEOJSON,
  escapeMapHtml,
  findNearbyPrioritySchools,
  MOE_HEADQUARTERS,
  optimizeSupervisionRoute,
  PROVINCE_GEOJSON,
} from '../src/services/mapService';
import type { SchoolStatusSummary } from '../src/types/domain';

function buildStatusMap(): Map<string, SchoolStatusSummary> {
  const m = new Map<string, SchoolStatusSummary>();
  for (const s of REAL_SCHOOLS) {
    m.set(
      s.id,
      computeSchoolStatusSummary(
        s,
        SYNTHETIC_HISTORY,
        SYNTHETIC_FOLLOWUPS,
        [],
        DEFAULT_GLOBAL_SETTINGS.trafficLightThresholds,
        '2026-11-28',
      ),
    );
  }
  return m;
}

describe('Sri Lanka Administrative Shapefile Layers (ADM1 & ADM2)', () => {
  it('loads all 9 Sri Lanka Province polygons matching canonical provinceIds', () => {
    expect(PROVINCE_GEOJSON.features.length).toBe(9);
    const geoProvIds = new Set(PROVINCE_GEOJSON.features.map((f) => f.properties.provinceId));
    for (const p of PROVINCES) {
      expect(geoProvIds.has(p.id)).toBe(true);
    }
  });

  it('loads all 25 Sri Lanka District polygons matching canonical districtIds', () => {
    expect(DISTRICT_GEOJSON.features.length).toBe(25);
    const geoDistIds = new Set(DISTRICT_GEOJSON.features.map((f) => f.properties.districtId));
    for (const d of DISTRICTS) {
      expect(geoDistIds.has(d.id)).toBe(true);
    }
  });

  it('aggregates all 396 National Schools accurately across province and district layers', () => {
    const statusMap = buildStatusMap();
    const { byProvince, byDistrict } = computeRegionStats(REAL_SCHOOLS, statusMap, []);
    const provSum = Array.from(byProvince.values()).reduce((acc, x) => acc + x.totalSchools, 0);
    const distSum = Array.from(byDistrict.values()).reduce((acc, x) => acc + x.totalSchools, 0);
    expect(provSum).toBe(396);
    expect(distSum).toBe(396);
    expect(byProvince.size).toBe(9);
    expect(byDistrict.size).toBe(25);
  });
});

describe('School Supervision Route Optimization & Exports', () => {
  it('optimizes multi-stop school circuits shorter or equal to unoptimized order and respects day caps', () => {
    const statusMap = buildStatusMap();
    // Pick 6 spread-out schools across Western, Central & Southern provinces
    const picks = [
      REAL_SCHOOLS.find((s) => s.districtId === 'dist-31')!, // Galle
      REAL_SCHOOLS.find((s) => s.districtId === 'dist-21')!, // Kandy
      REAL_SCHOOLS.find((s) => s.districtId === 'dist-11')!, // Colombo
      REAL_SCHOOLS.find((s) => s.districtId === 'dist-32')!, // Matara
      REAL_SCHOOLS.find((s) => s.districtId === 'dist-12')!, // Gampaha
      REAL_SCHOOLS.find((s) => s.districtId === 'dist-22')!, // Matale
    ];

    const manual = optimizeSupervisionRoute({
      origin: MOE_HEADQUARTERS,
      schools: picks,
      statusMap,
      optimizeOrder: false,
      roundTrip: true,
      maxStopsPerDay: 2,
      maxKmPerDay: 150,
    });

    const optimized = optimizeSupervisionRoute({
      origin: MOE_HEADQUARTERS,
      schools: picks,
      statusMap,
      optimizeOrder: true,
      roundTrip: true,
      maxStopsPerDay: 2,
      maxKmPerDay: 150,
    });

    expect(optimized.stops.length).toBe(6);
    expect(optimized.totalRoadKm).toBeLessThanOrEqual(manual.totalRoadKm);
    expect(optimized.totalDays).toBeGreaterThanOrEqual(3);
    expect(optimized.polyline.length).toBe(7); // Origin + 6 stops

    const geoJson = JSON.parse(buildRouteGeoJson(optimized));
    expect(geoJson.type).toBe('FeatureCollection');
    expect(geoJson.features.some((f: { geometry: { type: string } }) => f.geometry.type === 'LineString')).toBe(true);
  });

  it('finds nearby priority schools and prevents DOM XSS & CSV formula injection', () => {
    const statusMap = buildStatusMap();
    const nearby = findNearbyPrioritySchools({
      anchorLat: MOE_HEADQUARTERS.lat,
      anchorLng: MOE_HEADQUARTERS.lng,
      schools: REAL_SCHOOLS,
      statusMap,
      maxRadiusKm: 40,
      limit: 5,
    });
    expect(nearby.length).toBeGreaterThan(0);

    // XSS payload check
    const escaped = escapeMapHtml(`<img src=x onerror="alert(1)">`);
    expect(escaped).not.toContain('<img');
    expect(escaped).toContain('&lt;img');

    // CSV formula injection check
    const route = optimizeSupervisionRoute({
      origin: MOE_HEADQUARTERS,
      schools: [{ ...REAL_SCHOOLS[0], name: '=CMD("calc")' }],
      statusMap,
      optimizeOrder: false,
      roundTrip: false,
    });
    const csv = buildRouteCsv(route);
    expect(csv).toContain("'=CMD");
  });
});
