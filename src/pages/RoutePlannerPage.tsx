import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Download,
  MapPin,
  Navigation,
  Plus,
  Route,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { DISTRICT_CENTROIDS, DISTRICT_MAP, DISTRICTS, PROVINCES } from '../data/geography';
import {
  buildOfficialScheduledRoute,
  buildRouteCsv,
  buildRouteGeoJson,
  findNearbyPrioritySchools,
  MOE_HEADQUARTERS,
  optimizeSupervisionRoute,
  type RouteOrigin,
} from '../services/mapService';
import { useAppStore } from '../store/useAppStore';
import { SriLankaMap } from '../components/SriLankaMap';
import { TrafficBadge } from '../components/TrafficBadge';
import type { School, TrafficLight } from '../types/domain';

function downloadTextFile(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const RoutePlannerPage: React.FC = () => {
  const {
    role,
    activeOfficialId,
    schools,
    schoolsMap,
    employees,
    supervisions,
    schoolStatusMap,
    globalSettings,
  } = useAppStore();

  const [mode, setMode] = useState<'custom' | 'official'>(role === 'official' ? 'official' : 'custom');
  const [selectedOfficialId, setSelectedOfficialId] = useState<string>(
    activeOfficialId || employees[0]?.id || '',
  );

  // Origin selector state
  const [originKey, setOriginKey] = useState<string>('moe-hq');
  const [provinceFilter, setProvinceFilter] = useState<string>('all');
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [stopIds, setStopIds] = useState<string[]>(() => {
    // Seed a helpful initial Colombo/Western demo circuit from the first 4 schools
    return schools.slice(0, 4).map((s) => s.id);
  });
  const [optimizeOrder, setOptimizeOrder] = useState<boolean>(true);
  const [roundTrip, setRoundTrip] = useState<boolean>(true);
  const [autoStopCount, setAutoStopCount] = useState<number>(6);
  const [autoLightScope, setAutoLightScope] = useState<'red' | 'red_amber' | 'all'>('red_amber');
  const [schoolSearch, setSchoolSearch] = useState<string>('');

  const origin: RouteOrigin = useMemo(() => {
    if (originKey === 'moe-hq') {
      return {
        label: MOE_HEADQUARTERS.label,
        lat: MOE_HEADQUARTERS.lat,
        lng: MOE_HEADQUARTERS.lng,
      };
    }
    if (originKey.startsWith('dist-')) {
      const dist = DISTRICT_MAP.get(originKey);
      const center = DISTRICT_CENTROIDS[originKey] ?? MOE_HEADQUARTERS;
      return {
        label: `${dist?.name ?? originKey} District Office`,
        lat: center.lat,
        lng: center.lng,
      };
    }
    const emp = employees.find((e) => e.id === originKey);
    if (emp) {
      const did = emp.temporaryDistrictId || emp.permanentDistrictId;
      const dist = DISTRICT_MAP.get(did);
      const center = DISTRICT_CENTROIDS[did] ?? MOE_HEADQUARTERS;
      return {
        label: `${emp.name} (${dist?.name ?? did})`,
        lat: center.lat,
        lng: center.lng,
      };
    }
    return {
      label: MOE_HEADQUARTERS.label,
      lat: MOE_HEADQUARTERS.lat,
      lng: MOE_HEADQUARTERS.lng,
    };
  }, [originKey, employees]);

  const customRoute = useMemo(() => {
    const selectedSchools = stopIds
      .map((id) => schoolsMap.get(id))
      .filter((s): s is School => Boolean(s));
    return optimizeSupervisionRoute({
      origin,
      schools: selectedSchools,
      statusMap: schoolStatusMap,
      optimizeOrder,
      roundTrip,
      maxStopsPerDay: globalSettings.visitsPerDay,
      maxKmPerDay: globalSettings.maxTravelKmPerDay,
    });
  }, [origin, stopIds, schoolsMap, schoolStatusMap, optimizeOrder, roundTrip, globalSettings]);

  const officialRoute = useMemo(() => {
    const targetId = role === 'official' ? activeOfficialId : selectedOfficialId;
    const emp = employees.find((e) => e.id === targetId);
    if (!emp) return null;
    return buildOfficialScheduledRoute({
      official: emp,
      supervisions,
      schoolsMap,
      statusMap: schoolStatusMap,
      settings: globalSettings,
    });
  }, [role, activeOfficialId, selectedOfficialId, employees, supervisions, schoolsMap, schoolStatusMap, globalSettings]);

  const activeRoute = mode === 'official' ? officialRoute : customRoute;

  const stopIdSet = useMemo(
    () => new Set(activeRoute?.stops.map((st) => st.school.id) ?? []),
    [activeRoute],
  );

  const filteredMapSchools = useMemo(
    () =>
      schools.filter((s) => {
        if (provinceFilter !== 'all' && s.provinceId !== provinceFilter) return false;
        if (districtFilter !== 'all' && s.districtId !== districtFilter) return false;
        return true;
      }),
    [schools, provinceFilter, districtFilter],
  );

  const searchCandidates = useMemo(() => {
    const q = schoolSearch.trim().toLowerCase();
    const pool = filteredMapSchools.filter((s) => !stopIdSet.has(s.id));
    if (!q) return pool.slice(0, 8);
    return pool
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.censusNo.toLowerCase().includes(q) ||
          s.districtName.toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [filteredMapSchools, schoolSearch, stopIdSet]);

  const nearbySuggestions = useMemo(() => {
    if (mode !== 'custom') return [];
    const lastStop = customRoute.stops[customRoute.stops.length - 1];
    const anchorLat = lastStop ? lastStop.school.lat : origin.lat;
    const anchorLng = lastStop ? lastStop.school.lng : origin.lng;
    return findNearbyPrioritySchools({
      anchorLat,
      anchorLng,
      schools: filteredMapSchools,
      statusMap: schoolStatusMap,
      excludeIds: stopIdSet,
      maxRadiusKm: 75,
      limit: 6,
    });
  }, [mode, customRoute, origin, filteredMapSchools, schoolStatusMap, stopIdSet]);

  const handleToggleRouteStop = (school: School) => {
    if (mode !== 'custom') return;
    setStopIds((prev) =>
      prev.includes(school.id) ? prev.filter((id) => id !== school.id) : [...prev, school.id],
    );
  };

  const handleAutoBuildCircuit = () => {
    const lightRank: Record<TrafficLight, number> = { red: 0, amber: 1, green: 2 };
    const eligible = filteredMapSchools.filter((s) => {
      const light = schoolStatusMap.get(s.id)?.trafficLight ?? 'red';
      if (autoLightScope === 'red') return light === 'red';
      if (autoLightScope === 'red_amber') return light === 'red' || light === 'amber';
      return true;
    });
    const ranked = [...eligible].sort((a, b) => {
      const la = schoolStatusMap.get(a.id)?.trafficLight ?? 'red';
      const lb = schoolStatusMap.get(b.id)?.trafficLight ?? 'red';
      if (lightRank[la] !== lightRank[lb]) return lightRank[la] - lightRank[lb];
      const da = Math.hypot(a.lat - origin.lat, a.lng - origin.lng);
      const db = Math.hypot(b.lat - origin.lat, b.lng - origin.lng);
      return da - db;
    });
    setStopIds(ranked.slice(0, Math.max(1, autoStopCount)).map((s) => s.id));
    setOptimizeOrder(true);
  };

  const handleMoveManualStop = (idx: number, dir: -1 | 1) => {
    setOptimizeOrder(false);
    setStopIds((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-nsslp-navy">
            <Route className="h-4 w-4 text-nsslp-green" /> School Supervision Route Planning & Sri Lanka GIS
          </h2>
          <p className="text-xs text-slate-500">
            Interactive multi-layer Sri Lanka map (9 Provinces, 25 Districts, 396 National Schools) with Traffic Lights and route optimization.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMode('custom')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              mode === 'custom'
                ? 'border-nsslp-navy bg-nsslp-navy text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Custom Circuit Optimizer
          </button>
          <button
            type="button"
            onClick={() => setMode('official')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              mode === 'official'
                ? 'border-nsslp-navy bg-nsslp-navy text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Active Plan Official Routes
          </button>
        </div>
      </div>

      {/* Mode Controls */}
      {mode === 'custom' ? (
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:grid-cols-3">
          <div className="space-y-2 text-xs">
            <label className="block font-semibold text-slate-700">
              1. Starting Origin
              <select
                value={originKey}
                onChange={(e) => setOriginKey(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="moe-hq">Ministry of Education HQ (Battaramulla)</option>
                <optgroup label="25 District Offices">
                  {DISTRICTS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} District Center
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Active Officials Base">
                  {employees
                    .filter((e) => e.status === 'active')
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name} ({DISTRICT_MAP.get(e.permanentDistrictId)?.name})
                      </option>
                    ))}
                </optgroup>
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={provinceFilter}
                onChange={(e) => {
                  setProvinceFilter(e.target.value);
                  setDistrictFilter('all');
                }}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                aria-label="Filter Province"
              >
                <option value="all">All 9 Provinces</option>
                {PROVINCES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                value={districtFilter}
                onChange={(e) => setDistrictFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                aria-label="Filter District"
              >
                <option value="all">All 25 Districts</option>
                {DISTRICTS.filter((d) => provinceFilter === 'all' || d.provinceId === provinceFilter).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Auto-Circuit Builder */}
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-nsslp-navy">
              <Sparkles className="h-3.5 w-3.5 text-nsslp-green" /> 2. Auto-Build Priority Circuit
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] text-slate-600">
                Stops Count
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={autoStopCount}
                  onChange={(e) => setAutoStopCount(Number(e.target.value) || 4)}
                  className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                />
              </label>
              <label className="text-[11px] text-slate-600">
                Priority Scope
                <select
                  value={autoLightScope}
                  onChange={(e) => setAutoLightScope(e.target.value as 'red' | 'red_amber' | 'all')}
                  className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                >
                  <option value="red">Red Schools Only</option>
                  <option value="red_amber">Red + Amber Priority</option>
                  <option value="all">All Schools</option>
                </select>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleAutoBuildCircuit}
                className="rounded-lg bg-nsslp-green px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Generate Optimal Circuit
              </button>
              <button
                type="button"
                onClick={() => setStopIds([])}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Clear Stops
              </button>
            </div>
          </div>

          {/* Search & Route Toggles */}
          <div className="space-y-2 text-xs">
            <div className="font-semibold text-slate-700">3. Add Schools or Toggle Options</div>
            <input
              type="text"
              value={schoolSearch}
              onChange={(e) => setSchoolSearch(e.target.value)}
              placeholder="Search 396 schools to add stop..."
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            {schoolSearch.trim() && (
              <div className="max-h-28 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-1">
                {searchCandidates.length === 0 ? (
                  <div className="px-2 py-1 text-[11px] text-slate-500">No matching schools</div>
                ) : (
                  searchCandidates.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        handleToggleRouteStop(s);
                        setSchoolSearch('');
                      }}
                      className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] hover:bg-sky-100"
                    >
                      <span>
                        {s.name} ({s.districtName})
                      </span>
                      <Plus className="h-3 w-3 text-nsslp-green" />
                    </button>
                  ))
                )}
              </div>
            )}
            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={optimizeOrder}
                  onChange={(e) => setOptimizeOrder(e.target.checked)}
                />
                TSP Shortest Sequence (2-opt)
              </label>
              <label className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={roundTrip}
                  onChange={(e) => setRoundTrip(e.target.checked)}
                />
                Round Trip
              </label>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="font-semibold text-slate-700">
              Select Assigned Official:{' '}
              <select
                value={role === 'official' ? activeOfficialId : selectedOfficialId}
                disabled={role === 'official'}
                onChange={(e) => setSelectedOfficialId(e.target.value)}
                className="ml-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                {employees
                  .filter((e) => e.status === 'active')
                  .map((e) => {
                    const count = supervisions.filter((sup) =>
                      sup.officials.some((o) => o.employeeId === e.id),
                    ).length;
                    return (
                      <option key={e.id} value={e.id}>
                        {e.name} — {DISTRICT_MAP.get(e.permanentDistrictId)?.name} ({count} visits)
                      </option>
                    );
                  })}
              </select>
            </label>
          </div>
          {officialRoute && (
            <div className="text-slate-600">
              Origin: <strong>{officialRoute.origin.label}</strong> · Planned Visits:{' '}
              <strong>{officialRoute.stops.length}</strong> · Total Route:{' '}
              <strong>{officialRoute.totalRoadKm} km</strong>
            </div>
          )}
        </div>
      )}

      {/* Interactive Sri Lanka GIS Map with Shapefiles + Schools + Route */}
      <SriLankaMap
        schools={filteredMapSchools}
        statusMap={schoolStatusMap}
        supervisions={supervisions}
        plannedRoute={activeRoute}
        selectedStopIds={stopIdSet}
        focusedProvinceId={provinceFilter}
        focusedDistrictId={districtFilter}
        onToggleRouteStop={mode === 'custom' ? handleToggleRouteStop : undefined}
        onSelectRegion={(reg) => {
          if (reg.provinceId) setProvinceFilter(reg.provinceId);
          if (reg.districtId) setDistrictFilter(reg.districtId);
        }}
        title="Sri Lanka Supervision Route & GIS Map Service"
        heightClass="h-[520px]"
      />

      {/* Route Warnings */}
      {activeRoute && activeRoute.warnings.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4 text-amber-700" /> Travel Distance Notices
          </div>
          <ul className="mt-1 list-disc pl-5">
            {activeRoute.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Itinerary Table + Nearby Suggestions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-nsslp-navy">
                Planned Route Itinerary ({activeRoute?.stops.length ?? 0} Stops)
              </h3>
              {activeRoute && activeRoute.stops.length > 0 && (
                <p className="text-[11px] text-slate-500">
                  Total Road Estimate: {activeRoute.totalRoadKm} km · Est. Driving:{' '}
                  {Math.floor(activeRoute.totalMinutes / 60)}h {activeRoute.totalMinutes % 60}m ·{' '}
                  {activeRoute.totalDays} Travel Day(s) (limit: {globalSettings.visitsPerDay} visits &amp;{' '}
                  {globalSettings.maxTravelKmPerDay} km/day)
                </p>
              )}
            </div>
            {activeRoute && activeRoute.stops.length > 0 && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      buildRouteCsv(activeRoute),
                      'nsslp_supervision_route.csv',
                      'text/csv;charset=utf-8',
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" /> CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      buildRouteGeoJson(activeRoute),
                      'nsslp_supervision_route.geojson',
                      'application/geo+json',
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-nsslp-navy px-2.5 py-1 text-xs font-semibold text-white hover:bg-nsslp-blue"
                >
                  <Navigation className="h-3.5 w-3.5" /> GeoJSON
                </button>
              </div>
            )}
          </div>

          <div className="max-h-96 overflow-auto">
            {!activeRoute || activeRoute.stops.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No stops selected yet. Click any school on the Sri Lanka map or click &ldquo;Generate Optimal
                Circuit&rdquo; above.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-semibold"># / Day</th>
                    <th className="px-3 py-2 font-semibold">School</th>
                    <th className="px-3 py-2 font-semibold">District</th>
                    <th className="px-3 py-2 font-semibold">Light</th>
                    <th className="px-3 py-2 font-semibold">Leg Road</th>
                    <th className="px-3 py-2 font-semibold">Cum. km</th>
                    {mode === 'custom' && <th className="px-3 py-2 font-semibold">Order</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeRoute.stops.map((st, idx) => (
                    <tr key={st.school.id} className="hover:bg-sky-50/50">
                      <td className="px-3 py-2">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-nsslp-navy text-[10px] font-bold text-white">
                          {st.sequence}
                        </span>
                        <div className="mt-0.5 text-[10px] text-slate-500">
                          {st.plannedDate ? st.plannedDate : `Day ${st.dayIndex}`}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-semibold text-slate-900">{st.school.name}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {st.school.censusNo} · {st.school.lat.toFixed(4)}, {st.school.lng.toFixed(4)}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-slate-600">{st.school.districtName}</td>
                      <td className="px-3 py-2">
                        <TrafficBadge light={st.trafficLight} />
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-700">
                        {st.legRoadKm} km
                        <div className="text-[10px] text-slate-400">~{st.legMinutes} min</div>
                      </td>
                      <td className="px-3 py-2 text-slate-700">{st.cumulativeRoadKm} km</td>
                      {mode === 'custom' && (
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleMoveManualStop(idx, -1)}
                              disabled={idx === 0}
                              className="rounded border border-slate-200 p-1 hover:bg-slate-100 disabled:opacity-30"
                              title="Move Earlier"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveManualStop(idx, 1)}
                              disabled={idx === activeRoute.stops.length - 1}
                              className="rounded border border-slate-200 p-1 hover:bg-slate-100 disabled:opacity-30"
                              title="Move Later"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleRouteStop(st.school)}
                              className="rounded border border-rose-200 p-1 text-rose-600 hover:bg-rose-50"
                              title="Remove Stop"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                  {activeRoute.roundTrip && activeRoute.returnLegRoadKm > 0 && (
                    <tr className="bg-slate-50 text-slate-600">
                      <td className="px-3 py-2 font-semibold">RET</td>
                      <td className="px-3 py-2" colSpan={3}>
                        Return leg to <strong>{activeRoute.origin.label}</strong>
                      </td>
                      <td className="px-3 py-2 font-medium">
                        {activeRoute.returnLegRoadKm} km
                        <div className="text-[10px] text-slate-400">~{activeRoute.returnLegMinutes} min</div>
                      </td>
                      <td className="px-3 py-2 font-bold">{activeRoute.totalRoadKm} km</td>
                      {mode === 'custom' && <td />}
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Nearby Corridor Suggestions */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-nsslp-navy">
            <MapPin className="h-4 w-4 text-nsslp-green" /> Nearby Priority Schools
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Red/Amber schools within 75 km of your route anchor — bundle to reduce travel cost.
          </p>

          {mode !== 'custom' ? (
            <p className="mt-4 text-xs text-slate-500">
              Switch to <strong>Custom Circuit Optimizer</strong> to add nearby corridor schools.
            </p>
          ) : nearbySuggestions.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">No additional unadded schools within 75 km of anchor.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {nearbySuggestions.map((item) => (
                <div
                  key={item.school.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-900">{item.school.name}</div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <TrafficBadge light={item.light} />
                      <span>{item.school.districtName}</span>
                      <span>· {item.roadKm} km</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleRouteStop(item.school)}
                    className="shrink-0 rounded-md bg-nsslp-navy px-2 py-1 text-[11px] font-semibold text-white hover:bg-nsslp-blue"
                  >
                    + Add
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
