import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  MapPin,
  MousePointerClick,
  Navigation,
  Plus,
  Route,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { DISTRICT_CENTROIDS, DISTRICT_MAP, DISTRICTS, PROVINCES } from '../data/geography';
import { classifyOfficialSchoolTier, isBlackoutDate } from '../engine/rules';
import {
  buildOfficialScheduledRoute,
  buildRouteCsv,
  buildRouteGeoJson,
  findNearbyPrioritySchools,
  MOE_HEADQUARTERS,
  optimizeSupervisionRoute,
  rankOfficialsForManualRoute,
  type RouteOrigin,
} from '../services/mapService';
import { useAppStore } from '../store/useAppStore';
import { SriLankaMap } from '../components/SriLankaMap';
import { TrafficBadge } from '../components/TrafficBadge';
import type { ExtendedTier, School, SupervisionOfficial, TrafficLight } from '../types/domain';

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

function addDaysIso(isoDate: string, offsetDays: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export const RoutePlannerPage: React.FC = () => {
  const {
    role,
    activeOfficialId,
    schools,
    schoolsMap,
    employees,
    history,
    supervisions,
    schoolStatusMap,
    globalSettings,
    scheduleManualRouteSupervisions,
  } = useAppStore();

  const [mode, setMode] = useState<'manual' | 'auto' | 'official'>(
    role === 'official' ? 'official' : 'manual',
  );
  const [selectedOfficialId, setSelectedOfficialId] = useState<string>(
    activeOfficialId || employees[0]?.id || '',
  );

  // Route building state
  const [originKey, setOriginKey] = useState<string>('moe-hq');
  const [provinceFilter, setProvinceFilter] = useState<string>('all');
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [stopIds, setStopIds] = useState<string[]>(() => schools.slice(0, 3).map((s) => s.id));
  const [pickOnMapMode, setPickOnMapMode] = useState<boolean>(true);
  const [optimizeOrder, setOptimizeOrder] = useState<boolean>(false);
  const [roundTrip, setRoundTrip] = useState<boolean>(true);
  const [autoStopCount, setAutoStopCount] = useState<number>(6);
  const [autoLightScope, setAutoLightScope] = useState<'red' | 'red_amber' | 'all'>('red_amber');
  const [schoolSearch, setSchoolSearch] = useState<string>('');

  // Manual Team Selection state
  const [plannedStartDate, setPlannedStartDate] = useState<string>('2027-02-10');
  const [selectedLeadId, setSelectedLeadId] = useState<string>('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [showIneligible, setShowIneligible] = useState<boolean>(false);
  const [teamNote, setTeamNote] = useState<string>('');
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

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

  const selectedRouteSchools = useMemo(
    () => stopIds.map((id) => schoolsMap.get(id)).filter((s): s is School => Boolean(s)),
    [stopIds, schoolsMap],
  );

  const customRoute = useMemo(
    () =>
      optimizeSupervisionRoute({
        origin,
        schools: selectedRouteSchools,
        statusMap: schoolStatusMap,
        optimizeOrder: mode === 'auto' ? true : optimizeOrder,
        roundTrip,
        maxStopsPerDay: globalSettings.visitsPerDay,
        maxKmPerDay: globalSettings.maxTravelKmPerDay,
      }),
    [origin, selectedRouteSchools, schoolStatusMap, mode, optimizeOrder, roundTrip, globalSettings],
  );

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
    if (mode === 'official') return [];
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

  // Evaluate officials based on picked schools' locations + PRD criteria
  const candidateOfficials = useMemo(
    () =>
      rankOfficialsForManualRoute({
        schools: selectedRouteSchools,
        plannedDate: plannedStartDate,
        employees,
        supervisions,
        history,
        settings: globalSettings,
      }),
    [selectedRouteSchools, plannedStartDate, employees, supervisions, history, globalSettings],
  );

  const visibleCandidates = useMemo(
    () => (showIneligible ? candidateOfficials : candidateOfficials.filter((c) => c.eligible)),
    [candidateOfficials, showIneligible],
  );

  const blackoutLabel = useMemo(
    () => isBlackoutDate(plannedStartDate, globalSettings.blackoutDates),
    [plannedStartDate, globalSettings.blackoutDates],
  );

  const selectedTeamValidation = useMemo(() => {
    const msgs: string[] = [];
    if (selectedRouteSchools.length === 0) msgs.push('Pick at least 1 school on the map.');
    if (!selectedLeadId) msgs.push('Select a Lead Official from the criteria-ranked table below.');
    const totalTeam = (selectedLeadId ? 1 : 0) + selectedMemberIds.length;
    if (totalTeam < globalSettings.teamSizeMin) {
      msgs.push(`Minimum team size is ${globalSettings.teamSizeMin} officials (currently ${totalTeam}).`);
    }
    if (totalTeam > globalSettings.teamSizeMax) {
      msgs.push(`Maximum team size is ${globalSettings.teamSizeMax} officials (currently ${totalTeam}).`);
    }
    if (blackoutLabel) {
      msgs.push(`Selected start date falls on blackout period: ${blackoutLabel}`);
    }
    const leadEval = candidateOfficials.find((c) => c.employee.id === selectedLeadId);
    if (leadEval && !leadEval.employee.isLeadEligible) {
      msgs.push(`${leadEval.employee.name} is not flagged as Lead Eligible.`);
    }
    if (leadEval && !leadEval.eligible) {
      msgs.push(`Lead ${leadEval.employee.name} has constraint warnings: ${leadEval.constraintReasons.join('; ')}`);
    }
    for (const mid of selectedMemberIds) {
      const mEval = candidateOfficials.find((c) => c.employee.id === mid);
      if (mEval && !mEval.eligible) {
        msgs.push(`Member ${mEval.employee.name}: ${mEval.constraintReasons.join('; ')}`);
      }
    }
    return msgs;
  }, [
    selectedRouteSchools.length,
    selectedLeadId,
    selectedMemberIds,
    globalSettings.teamSizeMin,
    globalSettings.teamSizeMax,
    blackoutLabel,
    candidateOfficials,
  ]);

  const handleToggleRouteStop = (school: School) => {
    if (mode === 'official') return;
    setSaveSuccessMsg(null);
    setStopIds((prev) =>
      prev.includes(school.id) ? prev.filter((id) => id !== school.id) : [...prev, school.id],
    );
  };

  const handleAutoBuildCircuit = () => {
    setSaveSuccessMsg(null);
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

  const handleAutoRecommendTeam = () => {
    const eligibleLeads = candidateOfficials.filter((c) => c.eligible && c.employee.isLeadEligible);
    const fallbackLeads = candidateOfficials.filter((c) => c.eligible);
    const lead = eligibleLeads[0] ?? fallbackLeads[0];
    if (!lead) return;
    setSelectedLeadId(lead.employee.id);

    const neededMembers = Math.max(1, globalSettings.teamSizeMin - 1);
    const members = candidateOfficials
      .filter((c) => c.eligible && c.employee.id !== lead.employee.id)
      .slice(0, neededMembers)
      .map((c) => c.employee.id);
    setSelectedMemberIds(members);
  };

  const handleToggleMember = (empId: string) => {
    if (empId === selectedLeadId) return;
    setSelectedMemberIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId],
    );
  };

  const handleSaveManualRouteToPlan = () => {
    if (!selectedLeadId || customRoute.stops.length === 0) return;
    const officials: SupervisionOfficial[] = [
      { employeeId: selectedLeadId, role: 'lead' },
      ...selectedMemberIds.map((id): SupervisionOfficial => ({ employeeId: id, role: 'member' })),
    ];
    const leadEmp = employees.find((e) => e.id === selectedLeadId);

    const items = customRoute.stops.map((st) => {
      // Find next valid non-blackout working date offset by st.dayIndex - 1
      let visitDate = addDaysIso(plannedStartDate, st.dayIndex - 1);
      let guard = 0;
      while (isBlackoutDate(visitDate, globalSettings.blackoutDates) && guard < 14) {
        visitDate = addDaysIso(visitDate, 1);
        guard++;
      }
      const tier: ExtendedTier = leadEmp ? classifyOfficialSchoolTier(leadEmp, st.school) : 'MANUAL';
      return {
        schoolId: st.school.id,
        plannedDate: visitDate,
        officials,
        tier,
        roadKm: st.legRoadKm,
        note: teamNote.trim() || `Manual GIS route (${customRoute.totalRoadKm} km total road)`,
      };
    });

    scheduleManualRouteSupervisions(items);
    setSaveSuccessMsg(
      `Saved ${items.length} locked supervision visit(s) (${customRoute.totalRoadKm} km road circuit) with ${officials.length} assigned official(s) into the Active Plan & Calendar.`,
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-nsslp-navy">
            <Route className="h-4 w-4 text-nsslp-green" /> School Supervision Route Planning &amp; Sri Lanka Road GIS
          </h2>
          <p className="text-xs text-slate-500">
            Pick schools directly on the map, measure real road-network distances across Sri Lanka expressways &amp; A/B roads, and select an eligible supervision team by PRD tier &amp; workload criteria.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('manual');
              setPickOnMapMode(true);
            }}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              mode === 'manual'
                ? 'border-nsslp-navy bg-nsslp-navy text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Manual Route &amp; Team Planner
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('auto');
              setPickOnMapMode(false);
            }}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              mode === 'auto'
                ? 'border-nsslp-navy bg-nsslp-navy text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Auto-Build Circuit
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('official');
              setPickOnMapMode(false);
            }}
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
      {mode !== 'official' ? (
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:grid-cols-3">
          <div className="space-y-2 text-xs">
            <label className="block font-semibold text-slate-700">
              1. Starting Origin (Road Routing Start)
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

          {mode === 'manual' ? (
            <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-emerald-900">
                  <MousePointerClick className="h-3.5 w-3.5" /> 2. Pick Schools on Sri Lanka Map
                </span>
                <button
                  type="button"
                  onClick={() => setPickOnMapMode((v) => !v)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                    pickOnMapMode ? 'bg-emerald-700 text-white' : 'border border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  {pickOnMapMode ? 'Map Picking: ON' : 'Map Picking: OFF'}
                </button>
              </div>
              <p className="text-[11px] text-emerald-900">
                Click any school marker on the map below to add or remove it as a stop. Road length is computed directly
                along Sri Lanka&apos;s highway &amp; road network.
              </p>
              <div className="flex flex-wrap gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setOptimizeOrder((v) => !v)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                    optimizeOrder
                      ? 'border-nsslp-navy bg-nsslp-navy text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {optimizeOrder ? 'Road Shortest-Order: ON' : 'Optimize Road Order'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStopIds([]);
                    setSaveSuccessMsg(null);
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                >
                  Clear Picked ({stopIds.length})
                </button>
              </div>
            </div>
          ) : (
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
                  Generate Road Circuit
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
          )}

          {/* Search & Route Toggles */}
          <div className="space-y-2 text-xs">
            <div className="font-semibold text-slate-700">3. Search Schools &amp; Route Options</div>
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
                  checked={roundTrip}
                  onChange={(e) => setRoundTrip(e.target.checked)}
                />
                Round Trip (Include Return Road Leg)
              </label>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-sm">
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
              <strong>{officialRoute.stops.length}</strong> · Total Road Route:{' '}
              <strong>{officialRoute.totalRoadKm} km</strong>
            </div>
          )}
        </div>
      )}

      {/* Interactive Sri Lanka GIS Map */}
      <SriLankaMap
        schools={filteredMapSchools}
        statusMap={schoolStatusMap}
        supervisions={supervisions}
        plannedRoute={activeRoute}
        selectedStopIds={stopIdSet}
        focusedProvinceId={provinceFilter}
        focusedDistrictId={districtFilter}
        pickOnMapMode={mode !== 'official' && pickOnMapMode}
        onToggleRouteStop={mode !== 'official' ? handleToggleRouteStop : undefined}
        onSelectRegion={(reg) => {
          if (reg.provinceId) setProvinceFilter(reg.provinceId);
          if (reg.districtId) setDistrictFilter(reg.districtId);
        }}
        title="Sri Lanka Road-Network Supervision Route & GIS Map"
        heightClass="h-[520px]"
      />

      {/* Route Warnings */}
      {activeRoute && activeRoute.warnings.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4 text-amber-700" /> Road Travel Distance Notices
          </div>
          <ul className="mt-1 list-disc pl-5">
            {activeRoute.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Step 3: Location & Criteria Supervision Team Selector (Manual/Auto Circuit) */}
      {mode !== 'official' && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-nsslp-navy">
                <Users className="h-4 w-4 text-nsslp-green" /> Choose Supervision Team Based on Picked School
                Locations &amp; PRD Criteria
              </h3>
              <p className="text-xs text-slate-500">
                Ranked by Residence Tier (`T1–T7`), Road Distance from Official Base, Workload Cap ({globalSettings.teamSizeMin}–
                {globalSettings.teamSizeMax} officials), and Hard Constraints (3y past-station, conflicts, repeat block, blackouts).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="flex items-center gap-1.5 font-medium text-slate-700">
                Start Date:
                <input
                  type="date"
                  value={plannedStartDate}
                  onChange={(e) => setPlannedStartDate(e.target.value)}
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                />
              </label>
              <button
                type="button"
                onClick={handleAutoRecommendTeam}
                disabled={candidateOfficials.filter((c) => c.eligible).length === 0}
                className="inline-flex items-center gap-1 rounded-lg bg-nsslp-green px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                <UserCheck className="h-3.5 w-3.5" /> Auto-Pick Best Eligible Team
              </button>
              <label className="flex cursor-pointer items-center gap-1.5 text-slate-600">
                <input
                  type="checkbox"
                  checked={showIneligible}
                  onChange={(e) => setShowIneligible(e.target.checked)}
                />
                Show Blocked Officials ({candidateOfficials.filter((c) => !c.eligible).length})
              </label>
            </div>
          </div>

          {selectedRouteSchools.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              Pick one or more schools on the Sri Lanka map above to rank eligible supervision teams for those school
              locations.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {/* Ranked Candidate Table */}
              <div className="max-h-72 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Official</th>
                      <th className="px-3 py-2 font-semibold">Base District</th>
                      <th className="px-3 py-2 font-semibold">Tier Match</th>
                      <th className="px-3 py-2 font-semibold">Road km (Base→Stop)</th>
                      <th className="px-3 py-2 font-semibold">Workload</th>
                      <th className="px-3 py-2 font-semibold">Criteria Eligibility</th>
                      <th className="px-3 py-2 font-semibold">Assign Team</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleCandidates.map((cand) => {
                      const emp = cand.employee;
                      const isLead = selectedLeadId === emp.id;
                      const isMember = selectedMemberIds.includes(emp.id);
                      return (
                        <tr
                          key={emp.id}
                          className={
                            isLead
                              ? 'bg-sky-50'
                              : isMember
                                ? 'bg-emerald-50/70'
                                : !cand.eligible
                                  ? 'bg-rose-50/40 text-slate-500'
                                  : 'hover:bg-slate-50'
                          }
                        >
                          <td className="px-3 py-2">
                            <div className="font-semibold text-slate-900">
                              {emp.name}{' '}
                              {emp.isLeadEligible && (
                                <span className="rounded bg-nsslp-navy/10 px-1.5 py-0.5 text-[10px] font-bold text-nsslp-navy">
                                  LEAD OK
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {emp.designation} · {emp.grade}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-slate-700">{cand.homeDistrictName}</td>
                          <td className="px-3 py-2">
                            <span className="rounded bg-indigo-100 px-2 py-0.5 font-bold text-indigo-900">
                              {cand.bestTier}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-800">{cand.roadKmToClosestStop} km</td>
                          <td className="px-3 py-2">
                            <TrafficBadge
                              light={cand.workloadLight}
                              label={`${cand.plannedCountYear}/${emp.maxVisitsPerYear}`}
                            />
                          </td>
                          <td className="px-3 py-2">
                            {cand.eligible ? (
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                                <CheckCircle2 className="h-3 w-3" /> Passes All Rules
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium text-rose-700">
                                {cand.constraintReasons.join(' · ')}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex flex-wrap gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedMemberIds((prev) => prev.filter((id) => id !== emp.id));
                                  setSelectedLeadId(isLead ? '' : emp.id);
                                }}
                                className={`rounded px-2 py-1 text-[11px] font-semibold ${
                                  isLead
                                    ? 'bg-nsslp-navy text-white'
                                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                {isLead ? '✓ Lead' : 'Set Lead'}
                              </button>
                              <button
                                type="button"
                                disabled={isLead}
                                onClick={() => handleToggleMember(emp.id)}
                                className={`rounded px-2 py-1 text-[11px] font-semibold disabled:opacity-30 ${
                                  isMember
                                    ? 'bg-nsslp-green text-white'
                                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                {isMember ? '✓ Member' : '+ Member'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Validation & Commit Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex-1 space-y-1">
                  {selectedTeamValidation.length > 0 ? (
                    <div className="text-amber-800">
                      {selectedTeamValidation.map((m, i) => (
                        <div key={i}>• {m}</div>
                      ))}
                    </div>
                  ) : (
                    <div className="font-semibold text-emerald-800">
                      Team ready ({1 + selectedMemberIds.length} officials) for {customRoute.stops.length} school(s) —
                      all location &amp; hard rules satisfied.
                    </div>
                  )}
                  <input
                    type="text"
                    value={teamNote}
                    onChange={(e) => setTeamNote(e.target.value)}
                    placeholder="Optional route / team note (logged to immutable audit trail)..."
                    className="mt-1 w-full max-w-lg rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                  />
                </div>

                <button
                  type="button"
                  disabled={!selectedLeadId || customRoute.stops.length === 0}
                  onClick={handleSaveManualRouteToPlan}
                  className="shrink-0 rounded-lg bg-nsslp-navy px-4 py-2 text-xs font-semibold text-white hover:bg-nsslp-blue disabled:opacity-40"
                >
                  Assign Team &amp; Save Route to Active Plan
                </button>
              </div>

              {saveSuccessMsg && (
                <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
                  ✓ {saveSuccessMsg}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Itinerary Table + Nearby Suggestions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-nsslp-navy">
                Road-Network Route Itinerary ({activeRoute?.stops.length ?? 0} Stops)
              </h3>
              {activeRoute && activeRoute.stops.length > 0 && (
                <p className="text-[11px] text-slate-500">
                  Actual Road Distance: <strong>{activeRoute.totalRoadKm} km</strong> · Est. Driving:{' '}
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
                No stops picked yet. Click schools on the Sri Lanka map above to start building a road circuit.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-semibold"># / Day</th>
                    <th className="px-3 py-2 font-semibold">School</th>
                    <th className="px-3 py-2 font-semibold">District</th>
                    <th className="px-3 py-2 font-semibold">Light</th>
                    <th className="px-3 py-2 font-semibold">Road Leg</th>
                    <th className="px-3 py-2 font-semibold">Cum. Road</th>
                    {mode !== 'official' && <th className="px-3 py-2 font-semibold">Order</th>}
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
                        <div className="text-[10px] text-slate-400">
                          ~{st.legMinutes} min (air: {st.legStraightKm} km)
                        </div>
                      </td>
                      <td className="px-3 py-2 text-slate-700">{st.cumulativeRoadKm} km</td>
                      {mode !== 'official' && (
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
                        Return road leg to <strong>{activeRoute.origin.label}</strong>
                      </td>
                      <td className="px-3 py-2 font-medium">
                        {activeRoute.returnLegRoadKm} km
                        <div className="text-[10px] text-slate-400">~{activeRoute.returnLegMinutes} min</div>
                      </td>
                      <td className="px-3 py-2 font-bold">{activeRoute.totalRoadKm} km</td>
                      {mode !== 'official' && <td />}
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
            <MapPin className="h-4 w-4 text-nsslp-green" /> Nearby Priority Schools (Road km)
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Red/Amber schools along road corridors within 75 km of your last picked stop.
          </p>

          {mode === 'official' ? (
            <p className="mt-4 text-xs text-slate-500">
              Switch to <strong>Manual Route &amp; Team Planner</strong> to bundle nearby corridor schools.
            </p>
          ) : nearbySuggestions.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">No additional unadded schools within 75 km along roads.</p>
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
                      <span>· {item.roadKm} km road</span>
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
