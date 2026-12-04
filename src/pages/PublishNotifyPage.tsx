import React, { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, FileSpreadsheet, FileText, Globe, Mail, Send } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { exportMasterExcel, exportOfficialAssignmentPdf, exportOfficialIcs } from '../utils/exports';

export const PublishNotifyPage: React.FC = () => {
  const {
    plans,
    activePlan,
    supervisions,
    schoolsMap,
    employees,
    employeesMap,
    notifications,
    publishActivePlan,
    unpublishActivePlan,
    sendNotificationsBatch,
  } = useAppStore();

  const assignedOfficials = useMemo(() => {
    const ids = new Set<string>();
    for (const s of supervisions) {
      for (const o of s.officials) ids.add(o.employeeId);
    }
    return employees.filter((e) => ids.has(e.id));
  }, [supervisions, employees]);

  const [selectedIds, setSelectedIds] = useState<string[]>(() => assignedOfficials.map((e) => e.id));
  const [confirmDialog, setConfirmDialog] = useState(false);

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleConfirmSend = () => {
    sendNotificationsBatch(selectedIds, true);
    setConfirmDialog(false);
  };

  return (
    <div className="space-y-6">
      {/* Publish Controls & Version History */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-nsslp-navy">
            <Globe className="h-4 w-4" /> Publishing & Official Assignment Dispatch
          </h2>
          <p className="text-xs text-slate-500">
            Active Plan: <strong>{activePlan.name}</strong> (v{activePlan.version}) · Status:{' '}
            <strong className="uppercase">{activePlan.status}</strong> · {plans.length} version(s) in history
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportMasterExcel({ plan: activePlan, supervisions, schoolsMap, employeesMap })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Master Excel (.xlsx)
          </button>
          {activePlan.status === 'published' ? (
            <button
              type="button"
              onClick={unpublishActivePlan}
              className="rounded-lg border border-amber-400 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              Unpublish Calendar
            </button>
          ) : (
            <button
              type="button"
              onClick={publishActivePlan}
              className="inline-flex items-center gap-1.5 rounded-lg bg-nsslp-navy px-4 py-1.5 text-xs font-semibold text-white hover:bg-nsslp-blue"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Publish to Public Portal
            </button>
          )}
        </div>
      </div>

      {/* Official Notifications & Downloads */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Official Schedule Attachments & Email Dispatch ({assignedOfficials.length} officials)
            </h3>
            <p className="text-xs text-slate-500">
              Preview PDF & .ics attachments per official. Nothing is emailed before explicit admin confirmation.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setSelectedIds(
                  selectedIds.length === assignedOfficials.length ? [] : assignedOfficials.map((e) => e.id),
                )
              }
              className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium"
            >
              {selectedIds.length === assignedOfficials.length ? 'Deselect All' : 'Select All'}
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={() => setConfirmDialog(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-nsslp-green px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" /> Send Notifications ({selectedIds.length})
            </button>
          </div>
        </div>

        <div className="max-h-[420px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-slate-600">
              <tr>
                <th className="p-2">Select</th>
                <th className="p-2">Official</th>
                <th className="p-2">Division / Branch</th>
                <th className="p-2">Assigned Visits</th>
                <th className="p-2">Attachments</th>
                <th className="p-2">Last Email Log</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {assignedOfficials.map((emp) => {
                const count = supervisions.filter((s) =>
                  s.officials.some((o) => o.employeeId === emp.id),
                ).length;
                const lastNotif = notifications.find((n) => n.employeeId === emp.id);
                return (
                  <tr key={emp.id} className="hover:bg-slate-50">
                    <td className="p-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(emp.id)}
                        onChange={() => toggleOne(emp.id)}
                      />
                    </td>
                    <td className="p-2">
                      <div className="font-semibold text-slate-900">{emp.name}</div>
                      <div className="text-[11px] text-slate-500">{emp.designation}</div>
                    </td>
                    <td className="p-2 text-slate-600">
                      {emp.division} / {emp.branch}
                    </td>
                    <td className="p-2 font-semibold">{count}</td>
                    <td className="p-2">
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            exportOfficialAssignmentPdf({
                              official: emp,
                              plan: activePlan,
                              supervisions,
                              schoolsMap,
                              employeesMap,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium hover:bg-sky-50"
                        >
                          <FileText className="h-3 w-3 text-rose-600" /> PDF
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            exportOfficialIcs({
                              official: emp,
                              plan: activePlan,
                              supervisions,
                              schoolsMap,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium hover:bg-sky-50"
                        >
                          <Calendar className="h-3 w-3 text-nsslp-blue" /> .ICS
                        </button>
                      </div>
                    </td>
                    <td className="p-2">
                      {lastNotif ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          <Mail className="h-3 w-3" /> {lastNotif.status.toUpperCase()}
                        </span>
                      ) : (
                        <span className="text-slate-400">Not sent</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Explicit Confirmation Modal (PRD Section 9 & 16) */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h3 className="text-base font-bold text-nsslp-navy">Confirm Notification Dispatch</h3>
            <p className="mt-2 text-xs text-slate-600">
              You are about to dispatch personalised PDF + .ics supervision schedules to{' '}
              <strong>{selectedIds.length}</strong> official(s) for <strong>{activePlan.name}</strong> (v
              {activePlan.version}).
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDialog(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSend}
                className="rounded-lg bg-nsslp-green px-4 py-1.5 text-xs font-semibold text-white"
              >
                Confirm & Send Emails
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
