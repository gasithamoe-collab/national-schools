import React, { useMemo, useState } from 'react';
import { MapPin, Search, Table2 } from 'lucide-react';
import { DISTRICTS, PROVINCES } from '../data/geography';
import { useAppStore } from '../store/useAppStore';
import { SriLankaMap } from '../components/SriLankaMap';
import { TrafficBadge } from '../components/TrafficBadge';
import type { School } from '../types/domain';

export const SchoolsPage: React.FC = () => {
  const { schools, supervisions, schoolStatusMap, history, followUps } = useAppStore();
  const [search, setSearch] = useState('');
  const [provinceFilter, setProvinceFilter] = useState('all');
  const [districtFilter, setDistrictFilter] = useState('all');
  const [lightFilter, setLightFilter] = useState('all');
  const [viewMode, setViewMode] = useState<'table' | 'map'>('map');
  const [selectedSchool, setSelectedSchool] = useState<School | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schools.filter((s) => {
      if (provinceFilter !== 'all' && s.provinceId !== provinceFilter) return false;
      if (districtFilter !== 'all' && s.districtId !== districtFilter) return false;
      if (lightFilter !== 'all' && schoolStatusMap.get(s.id)?.trafficLight !== lightFilter) return false;
      if (q) {
        return (
          s.name.toLowerCase().includes(q) ||
          s.censusNo.toLowerCase().includes(q) ||
          s.zone.toLowerCase().includes(q) ||
          s.districtName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [schools, search, provinceFilter, districtFilter, lightFilter, schoolStatusMap]);

  const selectedStatus = selectedSchool ? schoolStatusMap.get(selectedSchool.id) : undefined;
  const selectedHistory = useMemo(
    () =>
      selectedSchool
        ? history
            .filter((h) => h.schoolId === selectedSchool.id)
            .sort((a, b) => b.visitDate.localeCompare(a.visitDate))
        : [],
    [selectedSchool, history],
  );
  const selectedFollowUps = useMemo(
    () => (selectedSchool ? followUps.filter((f) => f.schoolId === selectedSchool.id) : []),
    [selectedSchool, followUps],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-nsslp-navy">National Schools Registry ({schools.length})</h2>
          <p className="text-xs text-slate-500">
            Verified from NS data.xlsx across 9 provinces and 25 districts with GPS coordinates.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              viewMode === 'table'
                ? 'border-nsslp-navy bg-nsslp-navy text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" /> Table
          </button>
          <button
            type="button"
            onClick={() => setViewMode('map')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              viewMode === 'map'
                ? 'border-nsslp-navy bg-nsslp-navy text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <MapPin className="h-3.5 w-3.5" /> Map View
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-4">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, census no, zone..."
            className="w-full rounded-lg border border-slate-300 py-1.5 pl-9 pr-3 text-xs focus:border-nsslp-blue focus:outline-none"
          />
        </div>
        <select
          value={provinceFilter}
          onChange={(e) => {
            setProvinceFilter(e.target.value);
            setDistrictFilter('all');
          }}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          aria-label="Filter by Province"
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
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          aria-label="Filter by District"
        >
          <option value="all">All 25 Districts</option>
          {DISTRICTS.filter((d) => provinceFilter === 'all' || d.provinceId === provinceFilter).map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          value={lightFilter}
          onChange={(e) => setLightFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          aria-label="Filter by Traffic Light"
        >
          <option value="all">All Traffic Lights</option>
          <option value="red">Red Alert</option>
          <option value="amber">Amber Watch</option>
          <option value="green">Green Compliant</option>
        </select>
      </div>

      {viewMode === 'map' ? (
        <SriLankaMap
          schools={filtered}
          statusMap={schoolStatusMap}
          supervisions={supervisions}
          focusedProvinceId={provinceFilter}
          focusedDistrictId={districtFilter}
          onSelectSchool={(s) => setSelectedSchool(s)}
          onSelectRegion={(reg) => {
            if (reg.provinceId) setProvinceFilter(reg.provinceId);
            if (reg.districtId) setDistrictFilter(reg.districtId);
          }}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="max-h-[540px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-600 shadow-sm">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Census</th>
                  <th className="px-3 py-2.5 font-semibold">School Name</th>
                  <th className="px-3 py-2.5 font-semibold">District / Province</th>
                  <th className="px-3 py-2.5 font-semibold">Zone / Type</th>
                  <th className="px-3 py-2.5 font-semibold">Last Supervised</th>
                  <th className="px-3 py-2.5 font-semibold">5y Count</th>
                  <th className="px-3 py-2.5 font-semibold">Status Light</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s) => {
                  const st = schoolStatusMap.get(s.id);
                  return (
                    <tr
                      key={s.id}
                      onClick={() => setSelectedSchool(s)}
                      className="cursor-pointer hover:bg-sky-50/60"
                    >
                      <td className="px-3 py-2 font-mono text-slate-600">{s.censusNo}</td>
                      <td className="px-3 py-2 font-medium text-nsslp-navy">{s.name}</td>
                      <td className="px-3 py-2 text-slate-700">
                        {s.districtName} <span className="text-slate-400">({s.provinceName})</span>
                      </td>
                      <td className="px-3 py-2 text-slate-600">
                        {s.zone} · {s.schoolType}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{st?.lastSupervised ?? 'Never'}</td>
                      <td className="px-3 py-2">{st?.timesSupervised5y ?? 0}</td>
                      <td className="px-3 py-2">
                        <TrafficBadge light={st?.trafficLight ?? 'red'} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-100 bg-slate-50 px-4 py-2 text-xs text-slate-500">
            Showing {filtered.length} of {schools.length} National Schools
          </div>
        </div>
      )}

      {/* School detail modal */}
      {selectedSchool && selectedStatus && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-nsslp-navy">{selectedSchool.name}</h3>
                <p className="text-xs text-slate-500">
                  Census: {selectedSchool.censusNo} · {selectedSchool.address}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSchool(null)}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Close
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <TrafficBadge light={selectedStatus.trafficLight} size="md" />
                <span className="text-slate-600">
                  Next suggested due date: <strong>{selectedStatus.nextDueSuggestion}</strong>
                </span>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="font-semibold text-slate-800">Traffic Light Rationale</div>
                <ul className="mt-1 list-disc pl-4 text-slate-600">
                  {selectedStatus.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="font-semibold text-slate-800">Supervision History ({selectedHistory.length})</div>
                {selectedHistory.length === 0 ? (
                  <p className="mt-1 text-slate-500">No historical supervision records on file.</p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {selectedHistory.map((h) => (
                      <li key={h.id} className="flex items-center justify-between rounded border border-slate-100 px-2.5 py-1.5">
                        <span>{h.visitDate} ({h.source})</span>
                        <TrafficBadge light={h.rating} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <div className="font-semibold text-slate-800">Follow-up Actions ({selectedFollowUps.length})</div>
                {selectedFollowUps.length === 0 ? (
                  <p className="mt-1 text-slate-500">No follow-up actions logged.</p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {selectedFollowUps.map((f) => (
                      <li key={f.id} className="rounded border border-slate-100 p-2">
                        <div className="font-medium text-slate-800">{f.actionText}</div>
                        <div className="text-slate-500">
                          Type: {f.type} · Owner: {f.ownerName} · Due: {f.dueDate} · Status: {f.status.toUpperCase()}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
