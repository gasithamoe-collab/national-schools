import React, { useMemo, useState } from 'react';
import { Globe, Lock, Search } from 'lucide-react';
import { DISTRICTS, PROVINCES } from '../data/geography';
import { useAppStore } from '../store/useAppStore';

/**
 * Public Published Supervision Calendar (PRD Section 11).
 * Strictly strips residence districts, emails, phone numbers, ratings, feedback, and follow-ups.
 */
export const PublicCalendarPage: React.FC = () => {
  const { activePlan, supervisions, schoolsMap, employeesMap, globalSettings } = useAppStore();
  const [provinceFilter, setProvinceFilter] = useState('all');
  const [districtFilter, setDistrictFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const [search, setSearch] = useState('');

  const isPublished = activePlan.status === 'published';

  const publicRows = useMemo(() => {
    if (!isPublished) return [];
    const q = search.trim().toLowerCase();
    return supervisions
      .filter((s) => s.outcome !== 'cancelled')
      .map((s) => {
        const sch = schoolsMap.get(s.schoolId);
        // Only expose official names + designations if admin explicitly enabled it
        const publicTeam = globalSettings.publicShowOfficialNames
          ? s.officials
              .map((o) => {
                const emp = employeesMap.get(o.employeeId);
                return emp ? `${emp.name} (${emp.designation})` : null;
              })
              .filter(Boolean)
          : [];
        return {
          id: s.id,
          date: s.plannedDate,
          schoolName: sch?.name ?? '',
          censusNo: sch?.censusNo ?? '',
          provinceId: sch?.provinceId ?? '',
          provinceName: sch?.provinceName ?? '',
          districtId: sch?.districtId ?? '',
          districtName: sch?.districtName ?? '',
          publicTeam,
        };
      })
      .filter((row) => {
        if (provinceFilter !== 'all' && row.provinceId !== provinceFilter) return false;
        if (districtFilter !== 'all' && row.districtId !== districtFilter) return false;
        if (monthFilter !== 'all' && !row.date.startsWith(monthFilter)) return false;
        if (q) {
          return (
            row.schoolName.toLowerCase().includes(q) ||
            row.districtName.toLowerCase().includes(q)
          );
        }
        return true;
      });
  }, [
    isPublished,
    supervisions,
    schoolsMap,
    employeesMap,
    globalSettings.publicShowOfficialNames,
    provinceFilter,
    districtFilter,
    monthFilter,
    search,
  ]);

  const months = useMemo(
    () => Array.from(new Set(supervisions.map((s) => s.plannedDate.slice(0, 7)))).sort(),
    [supervisions],
  );

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="flex items-center gap-2 text-base font-bold text-nsslp-navy">
          <Globe className="h-4 w-4 text-nsslp-green" /> Public National Schools Supervision Calendar
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Ministry of Education — National Schools Branch (NSB). Zero personal residence, contact, rating, or evaluative data is exposed on this public view.
        </p>
      </div>

      {!isPublished ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Lock className="h-8 w-8 text-slate-400" />
          <h3 className="mt-3 text-sm font-bold text-slate-800">No Supervision Calendar Currently Published</h3>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            The active plan ({activePlan.name} v{activePlan.version}) is still in DRAFT status. Once an NSB Admin publishes the plan, public visit dates will appear here.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-4">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search school or district..."
                className="w-full rounded-lg border border-slate-300 py-1.5 pl-9 pr-3 text-xs"
              />
            </div>
            <select
              value={provinceFilter}
              onChange={(e) => {
                setProvinceFilter(e.target.value);
                setDistrictFilter('all');
              }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            >
              <option value="all">All Provinces</option>
              {PROVINCES.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <select
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            >
              <option value="all">All Districts</option>
              {DISTRICTS.filter((d) => provinceFilter === 'all' || d.provinceId === provinceFilter).map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            >
              <option value="all">All Months</option>
              {months.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="max-h-[520px] overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">School</th>
                    <th className="px-3 py-2.5">District</th>
                    <th className="px-3 py-2.5">Province</th>
                    {globalSettings.publicShowOfficialNames && <th className="px-3 py-2.5">Team</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {publicRows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono">{r.date}</td>
                      <td className="px-3 py-2 font-medium text-nsslp-navy">{r.schoolName}</td>
                      <td className="px-3 py-2">{r.districtName}</td>
                      <td className="px-3 py-2">{r.provinceName}</td>
                      {globalSettings.publicShowOfficialNames && (
                        <td className="px-3 py-2 text-slate-600">{r.publicTeam.join(', ')}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
