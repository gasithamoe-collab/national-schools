import React, { useMemo, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import { AlertTriangle, Lock, Unlock } from 'lucide-react';
import { DISTRICT_MAP } from '../data/geography';
import { classifyOfficialSchoolTier, computeOfficialWorkloadLight, isBlackoutDate } from '../engine/rules';
import { useAppStore } from '../store/useAppStore';
import { TrafficBadge } from '../components/TrafficBadge';
import type { ExtendedTier, SupervisionOfficial } from '../types/domain';

export const CalendarReviewPage: React.FC = () => {
  const {
    supervisions,
    schoolsMap,
    employees,
    employeesMap,
    history,
    followUps,
    schoolStatusMap,
    globalSettings,
    lastOptimizerResult,
    toggleLockSupervision,
    moveSupervisionDate,
    overrideSupervision,
  } = useAppStore();

  const [selectedSupId, setSelectedSupId] = useState<string | null>(supervisions[0]?.id ?? null);
  const [overrideNote, setOverrideNote] = useState('');
  const [overrideLeadId, setOverrideLeadId] = useState('');
  const [overrideMemberId, setOverrideMemberId] = useState('');

  const selectedSup = useMemo(
    () => supervisions.find((s) => s.id === selectedSupId) ?? null,
    [supervisions, selectedSupId],
  );

  const selectedSchool = selectedSup ? schoolsMap.get(selectedSup.schoolId) : undefined;
  const selectedSchoolStatus = selectedSchool ? schoolStatusMap.get(selectedSchool.id) : undefined;

  const events = useMemo(
    () =>
      supervisions.map((sup) => {
        const sch = schoolsMap.get(sup.schoolId);
        const light = schoolStatusMap.get(sup.schoolId)?.trafficLight ?? 'amber';
        const bg =
          sup.isRevisitForced
            ? '#7c3aed'
            : sup.locked
              ? '#0f3d73'
              : light === 'red'
                ? '#dc2626'
                : light === 'green'
                  ? '#16a34a'
                  : '#d97706';
        return {
          id: sup.id,
          title: `${sup.locked ? '🔒 ' : ''}${sup.isRevisitForced ? '★ ' : ''}${sch?.name ?? sup.schoolId} [${sup.tier}]`,
          start: sup.plannedDate,
          allDay: true,
          backgroundColor: bg,
          borderColor: bg,
          editable: !sup.locked,
        };
      }),
    [supervisions, schoolsMap, schoolStatusMap],
  );

  const handleOpenDetails = (supId: string) => {
    setSelectedSupId(supId);
    const s = supervisions.find((x) => x.id === supId);
    if (s) {
      setOverrideLeadId(s.officials.find((o) => o.role === 'lead')?.employeeId ?? s.officials[0]?.employeeId ?? '');
      setOverrideMemberId(s.officials.find((o) => o.role === 'member')?.employeeId ?? s.officials[1]?.employeeId ?? '');
      setOverrideNote('');
    }
  };

  // Real-time conflict warning if manual override breaks rules
  const overrideWarnings = useMemo(() => {
    if (!selectedSup || !selectedSchool) return [];
    const warns: string[] = [];
    const chosenIds = [overrideLeadId, overrideMemberId].filter(Boolean);
    if (new Set(chosenIds).size < chosenIds.length) {
      warns.push('Lead and Member cannot be the same official.');
    }
    const blk = isBlackoutDate(selectedSup.plannedDate, globalSettings.blackoutDates);
    if (blk) warns.push(`Date falls on blackout period: ${blk}`);
    for (const eid of chosenIds) {
      const emp = employeesMap.get(eid);
      if (!emp) continue;
      if (emp.pastStationSchoolIds.includes(selectedSchool.id)) {
        warns.push(`${emp.name} served at this station within 3 years (Hard Rule).`);
      }
      if (emp.conflictSchoolIds.includes(selectedSchool.id)) {
        warns.push(`${emp.name} has a declared conflict of interest at this school.`);
      }
      const cnt = supervisions.filter((x) => x.officials.some((o) => o.employeeId === eid)).length;
      if (cnt >= emp.maxVisitsPerYear) {
        warns.push(`${emp.name} is at annual cap (${cnt}/${emp.maxVisitsPerYear}).`);
      }
    }
    return warns;
  }, [selectedSup, selectedSchool, overrideLeadId, overrideMemberId, employeesMap, supervisions, globalSettings.blackoutDates]);

  const handleApplyOverride = () => {
    if (!selectedSup || !overrideNote.trim()) return;
    const newOfficials: SupervisionOfficial[] = [];
    if (overrideLeadId) newOfficials.push({ employeeId: overrideLeadId, role: 'lead' });
    if (overrideMemberId && overrideMemberId !== overrideLeadId) {
      newOfficials.push({ employeeId: overrideMemberId, role: 'member' });
    }
    const leadEmp = employeesMap.get(overrideLeadId);
    const newTier: ExtendedTier =
      leadEmp && selectedSchool ? classifyOfficialSchoolTier(leadEmp, selectedSchool) : 'MANUAL';
    overrideSupervision({
      supId: selectedSup.id,
      officials: newOfficials,
      tier: overrideWarnings.length > 0 ? 'MANUAL' : newTier,
      overrideNote,
    });
    setOverrideNote('');
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      {/* FullCalendar View */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-2">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-bold text-nsslp-navy">
            Interactive Schedule Review (Drag unlocked visits to reschedule)
          </div>
          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className="rounded bg-nsslp-navy px-2 py-0.5 text-white">🔒 Locked</span>
            <span className="rounded bg-violet-600 px-2 py-0.5 text-white">★ Revisit Follow-up</span>
            <span className="rounded bg-rose-600 px-2 py-0.5 text-white">Red School</span>
            <span className="rounded bg-emerald-600 px-2 py-0.5 text-white">Green School</span>
          </div>
        </div>
        <FullCalendar
          plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
          initialView="dayGridMonth"
          initialDate={supervisions[0]?.plannedDate ?? '2027-01-15'}
          headerToolbar={{
            left: 'prev,next today',
            center: 'title',
            right: 'dayGridMonth,listMonth',
          }}
          height={620}
          events={events}
          editable={true}
          eventClick={(info) => handleOpenDetails(info.event.id)}
          eventDrop={(info) => {
            if (info.event.startStr) {
              moveSupervisionDate(info.event.id, info.event.startStr.slice(0, 10));
            }
          }}
        />
      </div>

      {/* Assignment-Time Information Panel (PRD Section 6) */}
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-nsslp-navy">Assignment-Time Information Panel</h3>
            {selectedSup && (
              <button
                type="button"
                onClick={() => toggleLockSupervision(selectedSup.id)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                  selectedSup.locked
                    ? 'border-nsslp-navy bg-nsslp-navy text-white'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {selectedSup.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                {selectedSup.locked ? 'Locked' : 'Lock'}
              </button>
            )}
          </div>

          {!selectedSup || !selectedSchool ? (
            <p className="py-6 text-center text-xs text-slate-500">
              Click any event on the calendar to inspect school, officials, history, and overrides.
            </p>
          ) : (
            <div className="mt-3 space-y-4 text-xs">
              {/* School Section */}
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">{selectedSchool.name}</div>
                    <div className="text-[11px] text-slate-500">
                      Census {selectedSchool.censusNo} · {selectedSchool.districtName}, {selectedSchool.provinceName}
                    </div>
                  </div>
                  {selectedSchoolStatus && <TrafficBadge light={selectedSchoolStatus.trafficLight} />}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] text-slate-600">
                  <div>Planned Date: <strong>{selectedSup.plannedDate}</strong></div>
                  <div>Tier: <strong>{selectedSup.tier}</strong></div>
                  <div>Last Visit: <strong>{selectedSchoolStatus?.lastSupervised ?? 'Never'}</strong></div>
                  <div>5y Visits: <strong>{selectedSchoolStatus?.timesSupervised5y ?? 0}</strong></div>
                  <div>Last Rating: <strong>{selectedSchoolStatus?.lastRating?.toUpperCase() ?? 'N/A'}</strong></div>
                  <div>Open Follow-ups: <strong>{selectedSchoolStatus?.openFollowUps ?? 0}</strong></div>
                </div>
                {followUps.filter((f) => f.schoolId === selectedSchool.id && f.status !== 'done').length > 0 && (
                  <div className="mt-2 rounded border border-violet-200 bg-violet-50 p-2 text-[11px] text-violet-900">
                    Open Follow-up:{' '}
                    {followUps.find((f) => f.schoolId === selectedSchool.id && f.status !== 'done')?.actionText}
                  </div>
                )}
              </div>

              {/* Assigned Officials Section */}
              <div className="space-y-2">
                <div className="font-semibold text-slate-800">Assigned Officials</div>
                {selectedSup.officials.map((off) => {
                  const emp = employeesMap.get(off.employeeId);
                  if (!emp) return null;
                  const histCount = history.filter((h) => h.officialIds.includes(emp.id)).length;
                  const plannedCount = supervisions.filter((s) =>
                    s.officials.some((o) => o.employeeId === emp.id),
                  ).length;
                  const wl = computeOfficialWorkloadLight(
                    plannedCount,
                    emp.maxVisitsPerYear,
                    globalSettings.trafficLightThresholds,
                  );
                  const tierRel = classifyOfficialSchoolTier(emp, selectedSchool);
                  return (
                    <div key={emp.id} className="rounded-lg border border-slate-200 p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-nsslp-navy">
                          {emp.name} ({off.role.toUpperCase()})
                        </span>
                        <TrafficBadge light={wl.light} label={`${plannedCount}/${emp.maxVisitsPerYear}`} />
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        {emp.designation} · {emp.division} · Tier relation: <strong>{tierRel}</strong>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        Perm: {DISTRICT_MAP.get(emp.permanentDistrictId)?.name} · History visits: {histCount}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Manual Override with Mandatory Reason */}
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="mb-2 font-semibold text-slate-800">Manual Override (Logged & Locked)</div>
                <div className="space-y-2">
                  <select
                    value={overrideLeadId}
                    onChange={(e) => setOverrideLeadId(e.target.value)}
                    className="w-full rounded border border-slate-300 px-2 py-1"
                  >
                    {employees.filter((e) => e.status === 'active').map((e) => (
                      <option key={e.id} value={e.id}>
                        Lead: {e.name} ({DISTRICT_MAP.get(e.permanentDistrictId)?.name})
                      </option>
                    ))}
                  </select>
                  <select
                    value={overrideMemberId}
                    onChange={(e) => setOverrideMemberId(e.target.value)}
                    className="w-full rounded border border-slate-300 px-2 py-1"
                  >
                    <option value="">-- Optional 2nd Member --</option>
                    {employees.filter((e) => e.status === 'active').map((e) => (
                      <option key={e.id} value={e.id}>
                        Member: {e.name} ({DISTRICT_MAP.get(e.permanentDistrictId)?.name})
                      </option>
                    ))}
                  </select>

                  {overrideWarnings.length > 0 && (
                    <div className="rounded border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900">
                      <div className="flex items-center gap-1 font-semibold">
                        <AlertTriangle className="h-3.5 w-3.5" /> Constraint Warning:
                      </div>
                      <ul className="list-disc pl-4">
                        {overrideWarnings.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <textarea
                    value={overrideNote}
                    onChange={(e) => setOverrideNote(e.target.value)}
                    placeholder="Mandatory justification note for audit log..."
                    rows={2}
                    className="w-full rounded border border-slate-300 p-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={!overrideNote.trim()}
                    onClick={handleApplyOverride}
                    className="w-full rounded-lg bg-nsslp-navy py-1.5 font-semibold text-white hover:bg-nsslp-blue disabled:opacity-40"
                  >
                    Apply Override & Lock Visit
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Running Tallies */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-sm">
          <h4 className="mb-2 font-bold text-slate-900">Running Plan Tallies</h4>
          <div className="grid grid-cols-4 gap-1.5 text-center">
            {(['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'MANUAL'] as const).map((t) => (
              <div key={t} className="rounded bg-slate-50 p-1.5">
                <div className="font-bold text-nsslp-navy">{t}</div>
                <div>{supervisions.filter((s) => s.tier === t).length}</div>
              </div>
            ))}
          </div>
          <div className="mt-2 text-[11px] text-slate-500">
            Unassigned schools: <strong>{lastOptimizerResult?.unassignedSchools.length ?? 0}</strong>
          </div>
        </div>
      </div>
    </div>
  );
};
