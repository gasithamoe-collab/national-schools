import React, { useMemo, useState } from 'react';
import { Plus, RotateCcw, Shield, Upload, UserX } from 'lucide-react';
import { DISTRICT_MAP, DISTRICTS } from '../data/geography';
import { DESIGNATIONS, ORG_STRUCTURE, SERVICE_GRADES } from '../data/syntheticSeed';
import { computeOfficialWorkloadLight } from '../engine/rules';
import { useAppStore } from '../store/useAppStore';
import {
  commitEmployeeImportRows,
  parseEmployeeImportFile,
  type EmployeeImportPreviewRow,
} from '../utils/excelImport';
import { TrafficBadge } from '../components/TrafficBadge';

export const EmployeesPage: React.FC = () => {
  const {
    employees,
    schools,
    supervisions,
    globalSettings,
    addEmployee,
    deactivateEmployee,
    commitEmployeeImport,
    rollbackEmployeeBatch,
  } = useAppStore();

  const [search, setSearch] = useState('');
  const [divisionFilter, setDivisionFilter] = useState('all');
  const [showAddForm, setShowAddForm] = useState(false);

  // Import state
  const [importPreview, setImportPreview] = useState<EmployeeImportPreviewRow[] | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [lastBatchId, setLastBatchId] = useState<string | null>(null);

  // Add form state (PDPA district-only minimisation)
  const [empNo, setEmpNo] = useState('');
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState(DESIGNATIONS[1] ?? 'Director of Education');
  const [grade, setGrade] = useState(SERVICE_GRADES[1] ?? 'SLEAS Class I');
  const [division, setDivision] = useState(ORG_STRUCTURE[0]?.division ?? 'IT & Digital Education');
  const [branch, setBranch] = useState(ORG_STRUCTURE[0]?.branch ?? 'ICT');
  const [email, setEmail] = useState('');
  const [permDistId, setPermDistId] = useState('dist-11');
  const [tempDistId, setTempDistId] = useState('');

  const uniqueDivisions = useMemo(
    () => Array.from(new Set(ORG_STRUCTURE.map((o) => o.division))),
    [],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (divisionFilter !== 'all' && e.division !== divisionFilter) return false;
      if (q) {
        return (
          e.name.toLowerCase().includes(q) ||
          e.employeeNo.toLowerCase().includes(q) ||
          e.branch.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [employees, search, divisionFilter]);

  const handleFileChange = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    setImportError(null);
    const { rows, fileError } = await parseEmployeeImportFile(file, employees, schools);
    if (fileError) {
      setImportError(fileError);
      setImportPreview(null);
    } else {
      setImportPreview(rows);
    }
    ev.target.value = '';
  };

  const handleCommitImport = () => {
    if (!importPreview) return;
    const batchId = `batch-${Date.now()}`;
    const newEmps = commitEmployeeImportRows(importPreview, schools, batchId);
    if (newEmps.length > 0) {
      commitEmployeeImport(newEmps, batchId);
      setLastBatchId(batchId);
    }
    setImportPreview(null);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empNo.trim() || !name.trim() || !email.trim()) return;
    addEmployee({
      employeeNo: empNo.trim(),
      name: name.trim(),
      designation,
      grade,
      division,
      branch,
      email: email.trim(),
      status: 'active',
      permanentDistrictId: permDistId,
      temporaryDistrictId: tempDistId || null,
      workStationSchoolId: null,
      pastStationSchoolIds: [],
      conflictSchoolIds: [],
      preferredDistrictIds: [],
      maxVisitsPerMonth: 3,
      maxVisitsPerYear: 24,
      unavailableDates: [],
      isLeadEligible: /director|secretary|special|class i\b/i.test(`${designation} ${grade}`),
    });
    setEmpNo('');
    setName('');
    setEmail('');
    setShowAddForm(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-nsslp-navy">
            Ministry Officials & Org Structure ({employees.length})
          </h2>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
            <Shield className="h-3.5 w-3.5 text-nsslp-green" />
            PDPA Minimisation: Residence stored strictly as District IDs (street addresses stripped on import).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-nsslp-blue bg-sky-50 px-3 py-1.5 text-xs font-semibold text-nsslp-navy hover:bg-sky-100">
            <Upload className="h-3.5 w-3.5" />
            Import Excel/CSV
            <input type="file" accept=".xlsx,.csv" onChange={handleFileChange} className="hidden" />
          </label>
          {lastBatchId && (
            <button
              type="button"
              onClick={() => {
                rollbackEmployeeBatch(lastBatchId);
                setLastBatchId(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Rollback Last Batch
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-nsslp-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-nsslp-blue"
          >
            <Plus className="h-3.5 w-3.5" /> Add Official
          </button>
        </div>
      </div>

      {importError && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs font-medium text-rose-900">
          Import blocked: {importError}
        </div>
      )}

      {importPreview && (
        <div className="rounded-xl border border-sky-300 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-nsslp-navy">
                Import Validation Preview ({importPreview.length} rows)
              </h3>
              <p className="text-xs text-slate-600">
                Valid: {importPreview.filter((r) => r.errors.length === 0).length} · Errors/Duplicates:{' '}
                {importPreview.filter((r) => r.errors.length > 0).length}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCommitImport}
                disabled={importPreview.filter((r) => r.errors.length === 0).length === 0}
                className="rounded-lg bg-nsslp-green px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Commit Valid Rows
              </button>
            </div>
          </div>
          <div className="max-h-60 overflow-auto text-xs">
            <table className="w-full text-left">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-2">Row</th>
                  <th className="p-2">Emp No</th>
                  <th className="p-2">Name</th>
                  <th className="p-2">Perm District</th>
                  <th className="p-2">Temp District</th>
                  <th className="p-2">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {importPreview.map((r) => (
                  <tr key={r.rowNum}>
                    <td className="p-2">{r.rowNum}</td>
                    <td className="p-2 font-mono">{r.employeeNo}</td>
                    <td className="p-2">{r.name}</td>
                    <td className="p-2">{r.permanentDistrictName}</td>
                    <td className="p-2">{r.temporaryDistrictName || '—'}</td>
                    <td className="p-2">
                      {r.errors.length === 0 ? (
                        <TrafficBadge light="green" label="Valid" />
                      ) : (
                        <span className="text-rose-700">{r.errors.join('; ')}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showAddForm && (
        <form onSubmit={handleAddSubmit} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-sm sm:grid-cols-3">
          <input
            required
            value={empNo}
            onChange={(e) => setEmpNo(e.target.value)}
            placeholder="Employee No (e.g. 123456)"
            className="rounded-lg border border-slate-300 px-3 py-2"
          />
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full Name"
            className="rounded-lg border border-slate-300 px-3 py-2"
          />
          <input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Official Email (@moe.gov.lk)"
            className="rounded-lg border border-slate-300 px-3 py-2"
          />
          <select value={designation} onChange={(e) => setDesignation(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
            {DESIGNATIONS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <select value={grade} onChange={(e) => setGrade(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
            {SERVICE_GRADES.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
          <select value={division} onChange={(e) => setDivision(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
            {uniqueDivisions.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <input
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            placeholder="Branch / Section"
            className="rounded-lg border border-slate-300 px-3 py-2"
          />
          <select value={permDistId} onChange={(e) => setPermDistId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
            {DISTRICTS.map((d) => (
              <option key={d.id} value={d.id}>Perm: {d.name}</option>
            ))}
          </select>
          <select value={tempDistId} onChange={(e) => setTempDistId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
            <option value="">Temp District: None</option>
            {DISTRICTS.map((d) => (
              <option key={d.id} value={d.id}>Temp: {d.name}</option>
            ))}
          </select>
          <div className="flex justify-end gap-2 sm:col-span-3">
            <button type="button" onClick={() => setShowAddForm(false)} className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold">
              Cancel
            </button>
            <button type="submit" className="rounded-lg bg-nsslp-green px-4 py-1.5 font-semibold text-white">
              Save Official
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:grid-cols-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search employee no, name, branch..."
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
        />
        <select
          value={divisionFilter}
          onChange={(e) => setDivisionFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
        >
          <option value="all">All Ministry Divisions ({uniqueDivisions.length})</option>
          {uniqueDivisions.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="max-h-[500px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Emp No</th>
                <th className="px-3 py-2.5 font-semibold">Name & Designation</th>
                <th className="px-3 py-2.5 font-semibold">Division / Branch</th>
                <th className="px-3 py-2.5 font-semibold">Perm / Temp District</th>
                <th className="px-3 py-2.5 font-semibold">Workload</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="px-3 py-2.5 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((emp) => {
                const assigned = supervisions.filter((s) =>
                  s.officials.some((o) => o.employeeId === emp.id),
                ).length;
                const wl = computeOfficialWorkloadLight(
                  assigned,
                  emp.maxVisitsPerYear,
                  globalSettings.trafficLightThresholds,
                );
                return (
                  <tr key={emp.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono">{emp.employeeNo}</td>
                    <td className="px-3 py-2">
                      <div className="font-semibold text-slate-900">{emp.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {emp.designation} · {emp.grade}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="text-slate-800">{emp.division}</div>
                      <div className="text-[11px] text-slate-500">{emp.branch}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div>Perm: {DISTRICT_MAP.get(emp.permanentDistrictId)?.name}</div>
                      <div className="text-[11px] text-slate-500">
                        Temp: {emp.temporaryDistrictId ? DISTRICT_MAP.get(emp.temporaryDistrictId)?.name : 'None'}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <TrafficBadge light={wl.light} label={`${assigned}/${emp.maxVisitsPerYear} (${wl.pct}%)`} />
                    </td>
                    <td className="px-3 py-2 capitalize">{emp.status}</td>
                    <td className="px-3 py-2">
                      {emp.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => deactivateEmployee(emp.id)}
                          title="Soft-deactivate official"
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <UserX className="h-3 w-3" /> Deactivate
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
