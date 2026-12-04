import React, { useMemo, useState } from 'react';
import { AlertTriangle, Cpu, Play, RefreshCw } from 'lucide-react';
import { computeQuotaPreview } from '../engine/rules';
import { useAppStore } from '../store/useAppStore';

export const GeneratePage: React.FC<{ onGoCalendar: () => void }> = ({ onGoCalendar }) => {
  const {
    schools,
    employees,
    history,
    tierRules,
    activePlan,
    supervisions,
    lastOptimizerResult,
    isOptimizing,
    generatePlan,
  } = useAppStore();

  const [planName, setPlanName] = useState(activePlan.name);
  const [periodStart, setPeriodStart] = useState(activePlan.periodStart);
  const [periodEnd, setPeriodEnd] = useState(activePlan.periodEnd);
  const [seed, setSeed] = useState(activePlan.seed);
  const [whatIfKeepLocked, setWhatIfKeepLocked] = useState(true);

  const preview = useMemo(
    () => computeQuotaPreview(schools, employees, tierRules, history, periodStart),
    [schools, employees, tierRules, history, periodStart],
  );

  const lockedCount = useMemo(() => supervisions.filter((s) => s.locked).length, [supervisions]);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    await generatePlan({ planName, periodStart, periodEnd, seed, whatIfKeepLocked });
  };

  return (
    <div className="space-y-6">
      {/* Form */}
      <form
        onSubmit={handleRun}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-nsslp-navy">
              <Cpu className="h-4 w-4" /> Plan Generator & What-If Simulation
            </h2>
            <p className="text-xs text-slate-500">
              Deterministic seeded TypeScript optimiser (Web Worker). Target: 396 schools in &lt; 60s.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onGoCalendar}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Open Calendar Review →
            </button>
            <button
              type="submit"
              disabled={isOptimizing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-nsslp-green px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {isOptimizing ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Optimising...
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" /> Generate / Re-run Plan
                </>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-4">
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-slate-700">Plan Name</span>
            <input
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5"
              required
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-slate-700">Period Start</span>
            <input
              type="date"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5"
              required
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-slate-700">Period End</span>
            <input
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5"
              required
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-slate-700">Deterministic Seed</span>
            <input
              value={seed}
              onChange={(e) => setSeed(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 font-mono"
              required
            />
          </label>
        </div>

        <label className="mt-3 inline-flex items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={whatIfKeepLocked}
            onChange={(e) => setWhatIfKeepLocked(e.target.checked)}
          />
          <strong>What-If Mode:</strong> Preserve <strong>{lockedCount}</strong> locked assignment(s) untouched and re-optimise only unlocked visits
        </label>
      </form>

      {/* Live Quota Preview with History Statistics (PRD Sec 5.2) */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Live Quota Preview & History Breakdown (Pre-Generation)
            </h3>
            <p className="text-xs text-slate-500">
              Largest-remainder rounding ensures targets sum to {schools.length} schools. Officials without temporary district: {preview.officialsMissingTempDistrict}.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3">Tier</th>
                <th className="py-2 pr-3">Basis (%)</th>
                <th className="py-2 pr-3">Targeted</th>
                <th className="py-2 pr-3">Available</th>
                <th className="py-2 pr-3">Supervised ≤1y</th>
                <th className="py-2 pr-3">1–2y Ago</th>
                <th className="py-2 pr-3">3+y Ago</th>
                <th className="py-2 pr-3">Never</th>
                <th className="py-2">Advisory / Shortfall</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {preview.rows.map((row) => (
                <tr key={row.tierKey}>
                  <td className="py-2 pr-3 font-bold text-nsslp-navy">{row.tierKey}</td>
                  <td className="py-2 pr-3">
                    {row.basis} ({row.percentage}%)
                  </td>
                  <td className="py-2 pr-3 font-semibold">{row.targetedCount}</td>
                  <td className="py-2 pr-3">{row.availableCandidates}</td>
                  <td className="py-2 pr-3 text-emerald-700">{row.historyBreakdown.within1y}</td>
                  <td className="py-2 pr-3 text-amber-700">{row.historyBreakdown.between1y2y}</td>
                  <td className="py-2 pr-3 text-rose-700">{row.historyBreakdown.over3y}</td>
                  <td className="py-2 pr-3 font-semibold text-rose-800">{row.historyBreakdown.never}</td>
                  <td className="py-2">
                    {row.warning ? (
                      <span className="inline-flex items-center gap-1 text-amber-800">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {row.warning}
                      </span>
                    ) : (
                      <span className="text-emerald-700">OK</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Latest Run Output */}
      {lastOptimizerResult && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Optimiser Objective Breakdown</h3>
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg bg-slate-50 p-3">
                <dt className="text-slate-500">Scheduled Coverage</dt>
                <dd className="mt-1 text-lg font-bold text-nsslp-navy">
                  {lastOptimizerResult.supervisions.length} / {schools.length} ({lastOptimizerResult.objectiveBreakdown.coveragePct}%)
                </dd>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <dt className="text-slate-500">Execution Runtime</dt>
                <dd className="mt-1 text-lg font-bold text-emerald-700">
                  {lastOptimizerResult.objectiveBreakdown.durationMs} ms
                </dd>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <dt className="text-slate-500">Avg Official Travel</dt>
                <dd className="mt-1 text-base font-bold text-slate-800">
                  {lastOptimizerResult.objectiveBreakdown.avgTravelKm} km
                </dd>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <dt className="text-slate-500">Forced Revisits & Rollovers</dt>
                <dd className="mt-1 text-base font-bold text-slate-800">
                  {lastOptimizerResult.objectiveBreakdown.forcedRevisitsScheduled} revisits ·{' '}
                  {lastOptimizerResult.objectiveBreakdown.rolloversScheduled} rollovers
                </dd>
              </div>
            </dl>
            {lastOptimizerResult.warnings.length > 0 && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <div className="font-semibold">Warnings:</div>
                <ul className="mt-1 list-disc pl-4">
                  {lastOptimizerResult.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="mb-3 text-sm font-bold text-slate-900">
              Unassigned Schools ({lastOptimizerResult.unassignedSchools.length})
            </h3>
            {lastOptimizerResult.unassignedSchools.length === 0 ? (
              <p className="rounded-lg bg-emerald-50 p-4 text-xs font-medium text-emerald-800">
                All {schools.length} National Schools were successfully scheduled while satisfying every hard constraint!
              </p>
            ) : (
              <div className="max-h-56 space-y-2 overflow-auto text-xs">
                {lastOptimizerResult.unassignedSchools.map((u) => (
                  <div key={u.schoolId} className="rounded border border-rose-200 bg-rose-50/60 p-2">
                    <div className="font-semibold text-rose-900">
                      {u.schoolName} ({u.districtName})
                    </div>
                    <div className="text-rose-700">{u.reason}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
