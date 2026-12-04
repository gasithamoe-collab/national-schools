import React, { useMemo, useState } from 'react';
import { History, RotateCcw, Upload } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import {
  commitHistoryImportRows,
  parseHistoryImportFile,
  type HistoryImportPreviewRow,
} from '../utils/excelImport';
import { TrafficBadge } from '../components/TrafficBadge';

export const HistoryPage: React.FC = () => {
  const { history, schools, schoolsMap, employees, employeesMap, commitHistoryImport, rollbackHistoryBatch } =
    useAppStore();
  const [search, setSearch] = useState('');
  const [previewRows, setPreviewRows] = useState<HistoryImportPreviewRow[] | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [lastBatchId, setLastBatchId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history
      .filter((h) => {
        if (!q) return true;
        const sch = schoolsMap.get(h.schoolId);
        return (
          sch?.name.toLowerCase().includes(q) ||
          sch?.censusNo.includes(q) ||
          h.visitDate.includes(q)
        );
      })
      .sort((a, b) => b.visitDate.localeCompare(a.visitDate));
  }, [history, search, schoolsMap]);

  const handleUpload = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    setImportError(null);
    const res = await parseHistoryImportFile(file, schools, employees);
    if (res.fileError) {
      setImportError(res.fileError);
      setPreviewRows(null);
    } else {
      setPreviewRows(res.rows);
    }
    ev.target.value = '';
  };

  const handleCommit = () => {
    if (!previewRows) return;
    const batchId = `hbatch-${Date.now()}`;
    const validRecords = commitHistoryImportRows(previewRows, batchId);
    if (validRecords.length > 0) {
      commitHistoryImport(validRecords, batchId);
      setLastBatchId(batchId);
    }
    setPreviewRows(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-nsslp-navy">
            <History className="h-4 w-4" /> Supervision History ({history.length} records)
          </h2>
          <p className="text-xs text-slate-500">
            Drives the N-year repeat-visit block, cumulative 3-year workload fairness, and school traffic lights.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-nsslp-blue bg-sky-50 px-3 py-1.5 text-xs font-semibold text-nsslp-navy hover:bg-sky-100">
            <Upload className="h-3.5 w-3.5" /> Import History CSV/Excel
            <input type="file" accept=".xlsx,.csv" onChange={handleUpload} className="hidden" />
          </label>
          {lastBatchId && (
            <button
              type="button"
              onClick={() => {
                rollbackHistoryBatch(lastBatchId);
                setLastBatchId(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Rollback Batch
            </button>
          )}
        </div>
      </div>

      {importError && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900">{importError}</div>
      )}

      {previewRows && (
        <div className="rounded-xl border border-sky-300 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-xs">
              <strong>History Import Preview:</strong> {previewRows.filter((r) => r.errors.length === 0).length} valid /{' '}
              {previewRows.length} total
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setPreviewRows(null)} className="rounded border px-3 py-1 text-xs">
                Cancel
              </button>
              <button type="button" onClick={handleCommit} className="rounded bg-nsslp-green px-3 py-1 text-xs font-semibold text-white">
                Commit History
              </button>
            </div>
          </div>
          <div className="max-h-52 overflow-auto text-xs">
            <table className="w-full text-left">
              <thead className="bg-slate-50">
                <tr>
                  <th className="p-2">Census</th>
                  <th className="p-2">School</th>
                  <th className="p-2">Date</th>
                  <th className="p-2">Rating</th>
                  <th className="p-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {previewRows.map((r) => (
                  <tr key={r.rowNum}>
                    <td className="p-2 font-mono">{r.censusNo}</td>
                    <td className="p-2">{r.schoolName}</td>
                    <td className="p-2">{r.visitDate}</td>
                    <td className="p-2">{r.rating}</td>
                    <td className="p-2">
                      {r.errors.length === 0 ? <TrafficBadge light="green" label="Valid" /> : <span className="text-rose-700">{r.errors.join('; ')}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search school name, census no, or date (YYYY-MM-DD)..."
          className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="max-h-[480px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Visit Date</th>
                <th className="px-3 py-2.5 font-semibold">School</th>
                <th className="px-3 py-2.5 font-semibold">Officials</th>
                <th className="px-3 py-2.5 font-semibold">Rating</th>
                <th className="px-3 py-2.5 font-semibold">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.slice(0, 150).map((h) => {
                const sch = schoolsMap.get(h.schoolId);
                return (
                  <tr key={h.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono">{h.visitDate}</td>
                    <td className="px-3 py-2">
                      <span className="font-medium text-nsslp-navy">{sch?.name ?? h.schoolId}</span>{' '}
                      <span className="text-slate-400">({sch?.districtName})</span>
                    </td>
                    <td className="px-3 py-2 text-slate-600">
                      {h.officialIds.map((id) => employeesMap.get(id)?.name ?? id).join(', ')}
                    </td>
                    <td className="px-3 py-2">
                      <TrafficBadge light={h.rating} />
                    </td>
                    <td className="px-3 py-2 uppercase text-slate-500">{h.source}</td>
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
