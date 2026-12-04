import React, { useState } from 'react';
import { Lock, Save, Sliders } from 'lucide-react';
import { DEFAULT_GLOBAL_SETTINGS, DEFAULT_TIER_RULES } from '../engine/rules';
import { useAppStore } from '../store/useAppStore';
import type { GlobalSettings, QuotaBasis, TierRuleConfig } from '../types/domain';

export const RulesPage: React.FC = () => {
  const { role, tierRules, globalSettings, updateTierRules, updateGlobalSettings } = useAppStore();
  const [draftTiers, setDraftTiers] = useState<TierRuleConfig[]>(tierRules);
  const [draftSettings, setDraftSettings] = useState<GlobalSettings>(globalSettings);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const canEditDefaults = role === 'dmb_super_admin';
  const canEditRules = role === 'dmb_super_admin' || role === 'nsb_admin';

  const handleSave = () => {
    updateTierRules(draftTiers);
    updateGlobalSettings(draftSettings);
    setSavedMsg('Rule configuration & thresholds saved (audit-logged).');
    setTimeout(() => setSavedMsg(null), 3000);
  };

  const handleResetDefaults = () => {
    setDraftTiers(DEFAULT_TIER_RULES);
    setDraftSettings(DEFAULT_GLOBAL_SETTINGS);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-nsslp-navy">
            <Sliders className="h-4 w-4" /> Assignment Tiers, Constraints & Traffic-Light Rules
          </h2>
          <p className="text-xs text-slate-500">
            Centralised in `rule_config` & `global_settings`. DMB Super Admin owns default quotas.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canEditDefaults && (
            <button
              type="button"
              onClick={handleResetDefaults}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Reset Defaults
            </button>
          )}
          <button
            type="button"
            disabled={!canEditRules}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-nsslp-navy px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-nsslp-blue disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" /> Save Rules
          </button>
        </div>
      </div>

      {savedMsg && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
          {savedMsg}
        </div>
      )}

      {!canEditDefaults && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <Lock className="h-4 w-4" />
          <span>NSB Admin can adjust run rules; DMB Super Admin owns global default resets.</span>
        </div>
      )}

      {/* Tier quotas */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="mb-3 text-sm font-bold text-slate-900">Tier Quotas (T1–T7 Largest-Remainder Rounding)</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3">Tier</th>
                <th className="py-2 pr-3">Definition</th>
                <th className="py-2 pr-3">Basis</th>
                <th className="py-2 pr-3">%</th>
                <th className="py-2 pr-3">Min / Scope</th>
                <th className="py-2">Enabled</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {draftTiers.map((t, idx) => (
                <tr key={t.id}>
                  <td className="py-2 pr-3 font-bold text-nsslp-navy">{t.tierKey}</td>
                  <td className="py-2 pr-3 text-slate-700">{t.description}</td>
                  <td className="py-2 pr-3">
                    <select
                      disabled={t.tierKey === 'T7'}
                      value={t.basis}
                      onChange={(e) => {
                        const copy = [...draftTiers];
                        copy[idx] = { ...t, basis: e.target.value as QuotaBasis };
                        setDraftTiers(copy);
                      }}
                      className="rounded border border-slate-300 px-2 py-1"
                    >
                      <option value="TOTAL">TOTAL</option>
                      <option value="DISTRICT">DISTRICT</option>
                      <option value="PROVINCE">PROVINCE</option>
                    </select>
                  </td>
                  <td className="py-2 pr-3">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={t.percentage}
                      onChange={(e) => {
                        const copy = [...draftTiers];
                        copy[idx] = { ...t, percentage: Number(e.target.value) };
                        setDraftTiers(copy);
                      }}
                      className="w-16 rounded border border-slate-300 px-2 py-1"
                    />
                  </td>
                  <td className="py-2 pr-3">
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={t.minPerScope}
                      onChange={(e) => {
                        const copy = [...draftTiers];
                        copy[idx] = { ...t, minPerScope: Number(e.target.value) };
                        setDraftTiers(copy);
                      }}
                      className="w-16 rounded border border-slate-300 px-2 py-1"
                    />
                  </td>
                  <td className="py-2">
                    <input
                      type="checkbox"
                      checked={t.enabled}
                      onChange={(e) => {
                        const copy = [...draftTiers];
                        copy[idx] = { ...t, enabled: e.target.checked };
                        setDraftTiers(copy);
                      }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Hard Constraints, Weights & Public Toggle */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-bold text-slate-900">Hard Constraints & Traffic Thresholds</h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-medium text-slate-600">Min Team Size</span>
              <input
                type="number"
                min={1}
                max={4}
                value={draftSettings.teamSizeMin}
                onChange={(e) => setDraftSettings({ ...draftSettings, teamSizeMin: Number(e.target.value) })}
                className="rounded border border-slate-300 px-2.5 py-1.5"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-slate-600">Max Team Size</span>
              <input
                type="number"
                min={2}
                max={5}
                value={draftSettings.teamSizeMax}
                onChange={(e) => setDraftSettings({ ...draftSettings, teamSizeMax: Number(e.target.value) })}
                className="rounded border border-slate-300 px-2.5 py-1.5"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-slate-600">Repeat School Block (Years)</span>
              <input
                type="number"
                min={1}
                max={10}
                value={draftSettings.repeatSchoolBlockYears}
                onChange={(e) =>
                  setDraftSettings({ ...draftSettings, repeatSchoolBlockYears: Number(e.target.value) })
                }
                className="rounded border border-slate-300 px-2.5 py-1.5"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-slate-600">Max Travel / Day (km)</span>
              <input
                type="number"
                min={30}
                max={500}
                value={draftSettings.maxTravelKmPerDay}
                onChange={(e) =>
                  setDraftSettings({ ...draftSettings, maxTravelKmPerDay: Number(e.target.value) })
                }
                className="rounded border border-slate-300 px-2.5 py-1.5"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-slate-600">School Green Limit (Months)</span>
              <input
                type="number"
                min={3}
                max={36}
                value={draftSettings.trafficLightThresholds.greenMonths}
                onChange={(e) =>
                  setDraftSettings({
                    ...draftSettings,
                    trafficLightThresholds: {
                      ...draftSettings.trafficLightThresholds,
                      greenMonths: Number(e.target.value),
                    },
                  })
                }
                className="rounded border border-slate-300 px-2.5 py-1.5"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-slate-600">School Amber Limit (Months)</span>
              <input
                type="number"
                min={6}
                max={60}
                value={draftSettings.trafficLightThresholds.amberMonths}
                onChange={(e) =>
                  setDraftSettings({
                    ...draftSettings,
                    trafficLightThresholds: {
                      ...draftSettings.trafficLightThresholds,
                      amberMonths: Number(e.target.value),
                    },
                  })
                }
                className="rounded border border-slate-300 px-2.5 py-1.5"
              />
            </label>
          </div>
          <label className="mt-4 flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={draftSettings.publicShowOfficialNames}
              onChange={(e) =>
                setDraftSettings({ ...draftSettings, publicShowOfficialNames: e.target.checked })
              }
            />
            Show team names & designations on Public Calendar (disabled by default for privacy)
          </label>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-bold text-slate-900">
            Blackout Windows (Holidays, Poya, Vacations, O/L & A/L Exams)
          </h3>
          <ul className="space-y-2 text-xs">
            {draftSettings.blackoutDates.map((b) => (
              <li key={b.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                <div>
                  <div className="font-semibold text-slate-800">{b.label}</div>
                  <div className="text-[11px] uppercase text-slate-500">{b.category.replace('_', ' ')}</div>
                </div>
                <span className="font-mono text-slate-700">
                  {b.startDate} → {b.endDate}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
