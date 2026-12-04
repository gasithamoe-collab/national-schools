import React, { useMemo } from 'react';
import { Activity, AlertCircle, CalendarCheck, ShieldCheck, Users } from 'lucide-react';
import { PROVINCES } from '../data/geography';
import { computeOfficialWorkloadLight } from '../engine/rules';
import { useAppStore } from '../store/useAppStore';
import { TrafficBadge } from '../components/TrafficBadge';
import type { TrafficLight } from '../types/domain';

export const DashboardPage: React.FC<{ onNavigate: (tab: string) => void }> = ({ onNavigate }) => {
  const {
    schools,
    employees,
    supervisions,
    schoolStatusMap,
    followUps,
    activePlan,
    lastOptimizerResult,
    globalSettings,
  } = useAppStore();

  const stats = useMemo(() => {
    let green = 0;
    let amber = 0;
    let red = 0;
    for (const s of schools) {
      const l = schoolStatusMap.get(s.id)?.trafficLight ?? 'red';
      if (l === 'green') green++;
      else if (l === 'amber') amber++;
      else red++;
    }

    const activeEmps = employees.filter((e) => e.status === 'active');
    let empGreen = 0;
    let empAmber = 0;
    let empRed = 0;
    for (const e of activeEmps) {
      const cnt = supervisions.filter((sup) =>
        sup.officials.some((o) => o.employeeId === e.id),
      ).length;
      const wl = computeOfficialWorkloadLight(
        cnt,
        e.maxVisitsPerYear,
        globalSettings.trafficLightThresholds,
      );
      if (wl.light === 'green') empGreen++;
      else if (wl.light === 'amber') empAmber++;
      else empRed++;
    }

    const byProvince = PROVINCES.map((p) => {
      const provSchools = schools.filter((s) => s.provinceId === p.id);
      const planned = supervisions.filter((sup) =>
        provSchools.some((ps) => ps.id === sup.schoolId),
      ).length;
      const provRed = provSchools.filter(
        (ps) => schoolStatusMap.get(ps.id)?.trafficLight === 'red',
      ).length;
      return {
        province: p.name,
        total: provSchools.length,
        planned,
        coveragePct: provSchools.length > 0 ? Math.round((planned / provSchools.length) * 100) : 0,
        redCount: provRed,
      };
    });

    const openFu = followUps.filter((f) => f.status !== 'done').length;
    const overdueFu = followUps.filter((f) => f.status === 'overdue').length;
    const coveragePct = schools.length > 0 ? Math.round((supervisions.length / schools.length) * 1000) / 10 : 0;
    const planHealth: TrafficLight =
      coveragePct >= 95 && overdueFu === 0 ? 'green' : coveragePct >= 75 ? 'amber' : 'red';

    return {
      green,
      amber,
      red,
      activeEmps: activeEmps.length,
      empGreen,
      empAmber,
      empRed,
      byProvince,
      openFu,
      overdueFu,
      coveragePct,
      planHealth,
    };
  }, [schools, employees, supervisions, schoolStatusMap, followUps, globalSettings.trafficLightThresholds]);

  return (
    <div className="space-y-6">
      {/* Header banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-bold text-nsslp-navy">{activePlan.name}</h2>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
              v{activePlan.version} · {activePlan.status.toUpperCase()}
            </span>
            <TrafficBadge light={stats.planHealth} label={`Plan Health: ${stats.planHealth.toUpperCase()}`} size="md" />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Period: {activePlan.periodStart} to {activePlan.periodEnd} · Deterministic Seed:{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">{activePlan.seed}</code> · Solver Runtime:{' '}
            {lastOptimizerResult?.objectiveBreakdown.durationMs ?? 0} ms
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('generate')}
            className="rounded-lg bg-nsslp-navy px-3.5 py-2 text-xs font-semibold text-white hover:bg-nsslp-blue"
          >
            Run Optimiser
          </button>
          <button
            type="button"
            onClick={() => onNavigate('routes')}
            className="rounded-lg bg-nsslp-green px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            GIS Route Map
          </button>
          <button
            type="button"
            onClick={() => onNavigate('calendar')}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Review Calendar
          </button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>School Plan Coverage</span>
            <CalendarCheck className="h-4 w-4 text-nsslp-blue" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {supervisions.length} / {schools.length}{' '}
            <span className="text-sm font-semibold text-emerald-700">({stats.coveragePct}%)</span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full bg-nsslp-green" style={{ width: `${Math.min(100, stats.coveragePct)}%` }} />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>School Traffic Lights</span>
            <Activity className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <TrafficBadge light="green" label={`${stats.green} Green`} />
            <TrafficBadge light="amber" label={`${stats.amber} Amber`} />
            <TrafficBadge light="red" label={`${stats.red} Red`} />
          </div>
          <p className="mt-2 text-[11px] text-slate-500">Based on 5y history, ratings & follow-ups</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Official Workload ({stats.activeEmps} Active)</span>
            <Users className="h-4 w-4 text-nsslp-navy" />
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <TrafficBadge light="green" label={`${stats.empGreen} <70%`} />
            <TrafficBadge light="amber" label={`${stats.empAmber} 70-99%`} />
            <TrafficBadge light="red" label={`${stats.empRed} At Cap`} />
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Avg travel: {lastOptimizerResult?.objectiveBreakdown.avgTravelKm ?? 0} km · σ:{' '}
            {lastOptimizerResult?.objectiveBreakdown.workloadStdDev ?? 0}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Follow-Up & Monitoring</span>
            <AlertCircle className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-3">
            <span className="text-2xl font-bold text-slate-900">{stats.openFu}</span>
            <span className="text-xs text-slate-600">open</span>
            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-800">
              {stats.overdueFu} Overdue
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('execution')}
            className="mt-2 text-xs font-semibold text-nsslp-blue hover:underline"
          >
            Open Follow-Up Tracker →
          </button>
        </div>
      </div>

      {/* Province Coverage + Tier Fulfillment */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <h3 className="mb-3 text-sm font-bold text-slate-900">Coverage & Risk by Province (396 National Schools)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-semibold">Province</th>
                  <th className="py-2 pr-3 font-semibold">Schools</th>
                  <th className="py-2 pr-3 font-semibold">Planned</th>
                  <th className="py-2 pr-3 font-semibold">Coverage</th>
                  <th className="py-2 font-semibold">Red Alert</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.byProvince.map((row) => (
                  <tr key={row.province} className="hover:bg-slate-50">
                    <td className="py-2 pr-3 font-medium text-slate-900">{row.province}</td>
                    <td className="py-2 pr-3">{row.total}</td>
                    <td className="py-2 pr-3">{row.planned}</td>
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full bg-nsslp-blue"
                            style={{ width: `${row.coveragePct}%` }}
                          />
                        </div>
                        <span className="font-semibold">{row.coveragePct}%</span>
                      </div>
                    </td>
                    <td className="py-2">
                      {row.redCount > 0 ? (
                        <TrafficBadge light="red" label={`${row.redCount} Red`} />
                      ) : (
                        <TrafficBadge light="green" label="0 Red" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-bold text-slate-900">Tier Quota Fulfilment</h3>
          <div className="space-y-2.5 text-xs">
            {(['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const).map((tk) => {
              const target = lastOptimizerResult?.tierTargets[tk] ?? 0;
              const actual = lastOptimizerResult?.tierCounts[tk] ?? 0;
              const pct = target > 0 ? Math.min(100, Math.round((actual / target) * 100)) : 100;
              return (
                <div key={tk}>
                  <div className="flex justify-between font-medium">
                    <span className="text-slate-700">{tk}</span>
                    <span className="text-slate-900">
                      {actual} / {target}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full ${actual < target ? 'bg-amber-500' : 'bg-nsslp-green'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-4 flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-[11px] text-slate-600">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-nsslp-green" />
            <span>
              PDPA No. 9 of 2022 Mode Active: Residence stored as district IDs only; all overrides & exports audit-logged.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
