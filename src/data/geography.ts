import type { District, Province } from '../types/domain';

export const PROVINCES: Province[] = [
  { id: 'prov-1', code: 1, name: 'Western' },
  { id: 'prov-2', code: 2, name: 'Central' },
  { id: 'prov-3', code: 3, name: 'Southern' },
  { id: 'prov-4', code: 4, name: 'Northern' },
  { id: 'prov-5', code: 5, name: 'Eastern' },
  { id: 'prov-6', code: 6, name: 'North Western' },
  { id: 'prov-7', code: 7, name: 'North Central' },
  { id: 'prov-8', code: 8, name: 'Uva' },
  { id: 'prov-9', code: 9, name: 'Sabaragamuwa' },
];

export const DISTRICTS: District[] = [
  { id: 'dist-11', code: 11, provinceId: 'prov-1', name: 'Colombo' },
  { id: 'dist-12', code: 12, provinceId: 'prov-1', name: 'Gampaha' },
  { id: 'dist-13', code: 13, provinceId: 'prov-1', name: 'Kalutara' },
  { id: 'dist-21', code: 21, provinceId: 'prov-2', name: 'Kandy' },
  { id: 'dist-22', code: 22, provinceId: 'prov-2', name: 'Matale' },
  { id: 'dist-23', code: 23, provinceId: 'prov-2', name: 'Nuwara Eliya' },
  { id: 'dist-31', code: 31, provinceId: 'prov-3', name: 'Galle' },
  { id: 'dist-32', code: 32, provinceId: 'prov-3', name: 'Matara' },
  { id: 'dist-33', code: 33, provinceId: 'prov-3', name: 'Hambantota' },
  { id: 'dist-41', code: 41, provinceId: 'prov-4', name: 'Jaffna' },
  { id: 'dist-42', code: 42, provinceId: 'prov-4', name: 'Mannar' },
  { id: 'dist-43', code: 43, provinceId: 'prov-4', name: 'Vavuniya' },
  { id: 'dist-44', code: 44, provinceId: 'prov-4', name: 'Mullaitivu' },
  { id: 'dist-45', code: 45, provinceId: 'prov-4', name: 'Kilinochchi' },
  { id: 'dist-51', code: 51, provinceId: 'prov-5', name: 'Batticaloa' },
  { id: 'dist-52', code: 52, provinceId: 'prov-5', name: 'Ampara' },
  { id: 'dist-53', code: 53, provinceId: 'prov-5', name: 'Trincomalee' },
  { id: 'dist-61', code: 61, provinceId: 'prov-6', name: 'Kurunegala' },
  { id: 'dist-62', code: 62, provinceId: 'prov-6', name: 'Puttalam' },
  { id: 'dist-71', code: 71, provinceId: 'prov-7', name: 'Anuradhapura' },
  { id: 'dist-72', code: 72, provinceId: 'prov-7', name: 'Polonnaruwa' },
  { id: 'dist-81', code: 81, provinceId: 'prov-8', name: 'Badulla' },
  { id: 'dist-82', code: 82, provinceId: 'prov-8', name: 'Monaragala' },
  { id: 'dist-91', code: 91, provinceId: 'prov-9', name: 'Ratnapura' },
  { id: 'dist-92', code: 92, provinceId: 'prov-9', name: 'Kegalle' },
];

// Geographic centroids (lat, lng) for Sri Lanka's 25 districts (used when estimating official travel distance)
export const DISTRICT_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  'dist-11': { lat: 6.9271, lng: 79.8612 },
  'dist-12': { lat: 7.0873, lng: 80.0144 },
  'dist-13': { lat: 6.5854, lng: 79.9607 },
  'dist-21': { lat: 7.2906, lng: 80.6337 },
  'dist-22': { lat: 7.4675, lng: 80.6234 },
  'dist-23': { lat: 6.9497, lng: 80.7891 },
  'dist-31': { lat: 6.0535, lng: 80.221 },
  'dist-32': { lat: 5.9549, lng: 80.555 },
  'dist-33': { lat: 6.1429, lng: 81.1212 },
  'dist-41': { lat: 9.6615, lng: 80.0255 },
  'dist-42': { lat: 8.981, lng: 79.9044 },
  'dist-43': { lat: 8.7514, lng: 80.4971 },
  'dist-44': { lat: 9.2671, lng: 80.8142 },
  'dist-45': { lat: 9.3803, lng: 80.377 },
  'dist-51': { lat: 7.717, lng: 81.7 },
  'dist-52': { lat: 7.2975, lng: 81.682 },
  'dist-53': { lat: 8.5874, lng: 81.2152 },
  'dist-61': { lat: 7.4863, lng: 80.3647 },
  'dist-62': { lat: 8.0362, lng: 79.8283 },
  'dist-71': { lat: 8.3114, lng: 80.4037 },
  'dist-72': { lat: 7.9403, lng: 81.0188 },
  'dist-81': { lat: 6.9934, lng: 81.055 },
  'dist-82': { lat: 6.8728, lng: 81.3507 },
  'dist-91': { lat: 6.6828, lng: 80.3992 },
  'dist-92': { lat: 7.2513, lng: 80.3464 },
};

// Verified Sri Lanka district land-border adjacency pairs (symmetrized below)
// Mark: verified against Survey Department / administrative boundaries; verify edge cases with NSB
const RAW_DISTRICT_EDGES: Array<[string, string]> = [
  ['dist-11', 'dist-12'],
  ['dist-11', 'dist-13'],
  ['dist-11', 'dist-91'],
  ['dist-11', 'dist-92'],
  ['dist-12', 'dist-61'],
  ['dist-12', 'dist-62'],
  ['dist-12', 'dist-92'],
  ['dist-13', 'dist-31'],
  ['dist-13', 'dist-91'],
  ['dist-21', 'dist-22'],
  ['dist-21', 'dist-23'],
  ['dist-21', 'dist-61'],
  ['dist-21', 'dist-81'],
  ['dist-21', 'dist-92'],
  ['dist-22', 'dist-61'],
  ['dist-22', 'dist-71'],
  ['dist-22', 'dist-72'],
  ['dist-22', 'dist-81'],
  ['dist-23', 'dist-81'],
  ['dist-23', 'dist-91'],
  ['dist-23', 'dist-92'],
  ['dist-31', 'dist-32'],
  ['dist-31', 'dist-91'],
  ['dist-32', 'dist-33'],
  ['dist-32', 'dist-91'],
  ['dist-33', 'dist-52'],
  ['dist-33', 'dist-82'],
  ['dist-33', 'dist-91'],
  ['dist-41', 'dist-45'],
  ['dist-42', 'dist-43'],
  ['dist-42', 'dist-44'],
  ['dist-42', 'dist-45'],
  ['dist-42', 'dist-62'],
  ['dist-42', 'dist-71'],
  ['dist-43', 'dist-44'],
  ['dist-43', 'dist-45'],
  ['dist-43', 'dist-53'],
  ['dist-43', 'dist-71'],
  ['dist-44', 'dist-45'],
  ['dist-44', 'dist-53'],
  ['dist-44', 'dist-71'],
  ['dist-51', 'dist-52'],
  ['dist-51', 'dist-53'],
  ['dist-51', 'dist-72'],
  ['dist-52', 'dist-72'],
  ['dist-52', 'dist-81'],
  ['dist-52', 'dist-82'],
  ['dist-53', 'dist-71'],
  ['dist-53', 'dist-72'],
  ['dist-61', 'dist-62'],
  ['dist-61', 'dist-71'],
  ['dist-61', 'dist-92'],
  ['dist-62', 'dist-71'],
  ['dist-71', 'dist-72'],
  ['dist-72', 'dist-81'],
  ['dist-81', 'dist-82'],
  ['dist-81', 'dist-91'],
  ['dist-82', 'dist-91'],
  ['dist-91', 'dist-92'],
];

export const DISTRICT_ADJACENCY: Record<string, Set<string>> = {};
for (const d of DISTRICTS) {
  DISTRICT_ADJACENCY[d.id] = new Set();
}
for (const [a, b] of RAW_DISTRICT_EDGES) {
  DISTRICT_ADJACENCY[a]?.add(b);
  DISTRICT_ADJACENCY[b]?.add(a);
}

// Derive Province Adjacency directly from District Adjacency
export const PROVINCE_ADJACENCY: Record<string, Set<string>> = {};
for (const p of PROVINCES) {
  PROVINCE_ADJACENCY[p.id] = new Set();
}
const districtToProv = new Map(DISTRICTS.map((d) => [d.id, d.provinceId]));
for (const [a, b] of RAW_DISTRICT_EDGES) {
  const pa = districtToProv.get(a);
  const pb = districtToProv.get(b);
  if (pa && pb && pa !== pb) {
    PROVINCE_ADJACENCY[pa]?.add(pb);
    PROVINCE_ADJACENCY[pb]?.add(pa);
  }
}

export const PROVINCE_MAP = new Map(PROVINCES.map((p) => [p.id, p]));
export const DISTRICT_MAP = new Map(DISTRICTS.map((d) => [d.id, d]));

export function resolveDistrictByName(name: string): District | undefined {
  const normalized = name.trim().toLowerCase().replace(/^moneragala$/, 'monaragala');
  return DISTRICTS.find((d) => d.name.toLowerCase() === normalized);
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
