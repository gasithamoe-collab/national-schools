import React, { useMemo, useState } from 'react';
import { Check, ClipboardCheck, PlusCircle, RefreshCw, X } from 'lucide-react';
import { FEEDBACK_TEMPLATE_SECTIONS } from '../data/syntheticSeed';
import { suggestSubstitutes } from '../engine/optimizer';
import { useAppStore } from '../store/useAppStore';
import { TrafficBadge } from '../components/TrafficBadge';
import type { FeedbackSectionScore, FollowUpType, TrafficLight } from '../types/domain';

export const ExecutionPage: React.FC = () => {
  const {
    role,
    activeOfficialId,
    setActiveOfficialId,
    employees,
    employeesMap,
    schoolsMap,
    supervisions,
    history,
    globalSettings,
    participation,
    feedbackList,
    followUps,
    respondToVisit,
    applySubstitute,
    markTeamParticipation,
    submitFeedback,
    reviewFeedback,
    createFollowUp,
    closeFollowUp,
  } = useAppStore();

  const [declineTargetId, setDeclineTargetId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState('');

  // Feedback form modal state
  const [feedbackSupId, setFeedbackSupId] = useState<string | null>(null);
  const [overallRating, setOverallRating] = useState<TrafficLight>('amber');
  const [sectionScores, setSectionScores] = useState<FeedbackSectionScore[]>(() =>
    FEEDBACK_TEMPLATE_SECTIONS.map((s) => ({
      sectionKey: s.key,
      sectionTitle: s.title,
      rating: 'green',
      notes: '',
    })),
  );
  const [findings, setFindings] = useState('');
  const [recommendations, setRecommendations] = useState('');

  // Follow-up creation & closure
  const [newFuSchoolId, setNewFuSchoolId] = useState(() => supervisions[0]?.schoolId ?? '');
  const [newFuText, setNewFuText] = useState('');
  const [newFuType, setNewFuType] = useState<FollowUpType>('revisit');
  const [newFuDue, setNewFuDue] = useState('2027-04-30');
  const [closureNotes, setClosureNotes] = useState<Record<string, string>>({});

  const myVisits = useMemo(() => {
    if (role === 'official') {
      return supervisions.filter((s) => s.officials.some((o) => o.employeeId === activeOfficialId));
    }
    return supervisions.slice(0, 25);
  }, [role, activeOfficialId, supervisions]);

  const declinedItems = useMemo(
    () => participation.filter((p) => p.status === 'declined'),
    [participation],
  );

  const handleFeedbackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackSupId) return;
    submitFeedback({
      supervisionId: feedbackSupId,
      submittedBy: role === 'official' ? activeOfficialId : 'admin',
      overallRating,
      sectionScores,
      findings,
      recommendations,
      reviewStatus: 'submitted',
      attachments: [],
    });
    setFeedbackSupId(null);
    setFindings('');
    setRecommendations('');
  };

  return (
    <div className="space-y-6">
      {/* Role / Official Context Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-nsslp-navy">
            <ClipboardCheck className="h-4 w-4" /> Execution, Participation, Feedback & Follow-Up Monitoring
          </h2>
          <p className="text-xs text-slate-500">
            Officials confirm/decline visits; leads mark attendance & submit 6-section feedback; admins track follow-ups.
          </p>
        </div>
        {role === 'official' && (
          <select
            value={activeOfficialId}
            onChange={(e) => setActiveOfficialId(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            {employees.filter((e) => e.status === 'active').map((e) => (
              <option key={e.id} value={e.id}>
                Signed in as: {e.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Visits & Participation */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="mb-3 text-sm font-bold text-slate-900">
          {role === 'official' ? 'My Assigned Visits' : 'Scheduled Visits (Execution Sample)'} ({myVisits.length})
        </h3>
        <div className="space-y-3">
          {myVisits.slice(0, 12).map((sup) => {
            const sch = schoolsMap.get(sup.schoolId);
            const myRole = sup.officials.find((o) => o.employeeId === activeOfficialId)?.role;
            const myPart = participation.find(
              (p) => p.supervisionId === sup.id && p.employeeId === activeOfficialId,
            );
            const fb = feedbackList.find((f) => f.supervisionId === sup.id);
            const isLeadOrAdmin = role !== 'official' || myRole === 'lead';

            return (
              <div key={sup.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-nsslp-navy">{sch?.name ?? sup.schoolId}</span>{' '}
                    <span className="text-slate-500">
                      ({sch?.districtName}) · {sup.plannedDate} · Tier {sup.tier}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {role === 'official' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            respondToVisit({
                              supervisionId: sup.id,
                              employeeId: activeOfficialId,
                              status: 'confirmed',
                            })
                          }
                          className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-semibold ${
                            myPart?.status === 'confirmed'
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                          }`}
                        >
                          <Check className="h-3 w-3" /> Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeclineTargetId(sup.id)}
                          className="inline-flex items-center gap-1 rounded border border-rose-300 bg-rose-50 px-2 py-1 font-semibold text-rose-800"
                        >
                          <X className="h-3 w-3" /> Decline
                        </button>
                      </>
                    )}
                    {isLeadOrAdmin && (
                      <button
                        type="button"
                        onClick={() => setFeedbackSupId(sup.id)}
                        className="rounded border border-nsslp-blue bg-sky-50 px-2.5 py-1 font-semibold text-nsslp-navy hover:bg-sky-100"
                      >
                        {fb ? `Feedback: ${fb.reviewStatus}` : 'Submit Feedback'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Team attendance row */}
                <div className="mt-2 flex flex-wrap gap-2">
                  {sup.officials.map((o) => {
                    const emp = employeesMap.get(o.employeeId);
                    const pRec = participation.find(
                      (p) => p.supervisionId === sup.id && p.employeeId === o.employeeId,
                    );
                    return (
                      <div key={o.employeeId} className="flex items-center gap-1.5 rounded bg-slate-50 px-2 py-1">
                        <span className="font-medium">
                          {emp?.name ?? o.employeeId} ({o.role})
                        </span>
                        {isLeadOrAdmin ? (
                          <select
                            value={pRec?.status ?? 'invited'}
                            onChange={(e) =>
                              markTeamParticipation({
                                supervisionId: sup.id,
                                employeeId: o.employeeId,
                                status: e.target.value as 'attended' | 'absent' | 'substituted' | 'confirmed',
                              })
                            }
                            className="rounded border border-slate-300 bg-white px-1 py-0.5 text-[11px]"
                          >
                            <option value="invited">Invited</option>
                            <option value="confirmed">Confirmed</option>
                            <option value="declined">Declined</option>
                            <option value="attended">Attended</option>
                            <option value="absent">Absent</option>
                          </select>
                        ) : (
                          <span className="uppercase text-slate-500">[{pRec?.status ?? 'invited'}]</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Admin Substitute Resolver for Declined Visits */}
      {role !== 'official' && declinedItems.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-5 shadow-sm">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-amber-900">
            <RefreshCw className="h-4 w-4" /> Declined Assignments — Smart Substitute Suggestions
          </h3>
          <div className="space-y-3 text-xs">
            {declinedItems.map((dec) => {
              const sup = supervisions.find((s) => s.id === dec.supervisionId);
              const sch = sup ? schoolsMap.get(sup.schoolId) : undefined;
              const emp = employeesMap.get(dec.employeeId);
              if (!sup || !sch) return null;
              const subs = suggestSubstitutes({
                school: sch,
                dateStr: sup.plannedDate,
                excludeEmployeeIds: sup.officials.map((o) => o.employeeId),
                employees,
                history,
                currentSupervisions: supervisions,
                settings: globalSettings,
              });
              return (
                <div key={dec.id} className="rounded-lg border border-amber-200 bg-white p-3">
                  <div>
                    <strong>{emp?.name}</strong> declined <strong>{sch.name}</strong> ({sup.plannedDate}) — Reason:{' '}
                    <em>{dec.declineReason || 'Not specified'}</em>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {subs.slice(0, 4).map((cand) => (
                      <button
                        key={cand.employee.id}
                        type="button"
                        onClick={() => applySubstitute(sup.id, dec.employeeId, cand.employee.id)}
                        className="rounded-lg border border-nsslp-blue bg-sky-50 px-2.5 py-1 font-medium text-nsslp-navy hover:bg-sky-100"
                      >
                        Assign {cand.employee.name} ({cand.tier}, {cand.travelKm}km)
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Admin Feedback Review Queue */}
      {role !== 'official' && feedbackList.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-bold text-slate-900">Submitted Feedback Review Queue</h3>
          <div className="space-y-2 text-xs">
            {feedbackList.map((fb) => {
              const sup = supervisions.find((s) => s.id === fb.supervisionId);
              const sch = sup ? schoolsMap.get(sup.schoolId) : undefined;
              return (
                <div key={fb.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
                  <div>
                    <div className="font-bold text-nsslp-navy">{sch?.name ?? fb.supervisionId}</div>
                    <div className="text-slate-600">Findings: {fb.findings}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <TrafficBadge light={fb.overallRating} />
                    {fb.reviewStatus !== 'reviewed' ? (
                      <button
                        type="button"
                        onClick={() => reviewFeedback(fb.id)}
                        className="rounded-lg bg-nsslp-green px-3 py-1 font-semibold text-white"
                      >
                        Approve & Update School Light
                      </button>
                    ) : (
                      <span className="font-semibold text-emerald-700">Reviewed ✓</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Follow-Up Monitoring Dashboard (PRD Section 10.2) */}
      {role !== 'official' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-bold text-slate-900">Follow-Up Monitoring & Revisit Queue</h3>

          <div className="mb-4 grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-5">
            <select
              value={newFuSchoolId}
              onChange={(e) => setNewFuSchoolId(e.target.value)}
              className="rounded border border-slate-300 px-2 py-1.5"
            >
              {Array.from(schoolsMap.values()).slice(0, 60).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <input
              value={newFuText}
              onChange={(e) => setNewFuText(e.target.value)}
              placeholder="Follow-up action required..."
              className="rounded border border-slate-300 px-2 py-1.5 sm:col-span-2"
            />
            <select
              value={newFuType}
              onChange={(e) => setNewFuType(e.target.value as FollowUpType)}
              className="rounded border border-slate-300 px-2 py-1.5"
            >
              <option value="revisit">Mandatory Revisit (Forced Next Plan)</option>
              <option value="remote_check">Remote Check</option>
              <option value="report_required">Report Required</option>
            </select>
            <div className="flex gap-1.5">
              <input
                type="date"
                value={newFuDue}
                onChange={(e) => setNewFuDue(e.target.value)}
                className="w-full rounded border border-slate-300 px-2 py-1.5"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newFuText.trim()) return;
                  createFollowUp({
                    schoolId: newFuSchoolId,
                    actionText: newFuText.trim(),
                    ownerType: 'nsb',
                    ownerName: 'NSB Monitoring Team',
                    dueDate: newFuDue,
                    type: newFuType,
                    status: 'open',
                  });
                  setNewFuText('');
                }}
                className="inline-flex items-center gap-1 rounded bg-nsslp-navy px-3 font-semibold text-white"
              >
                <PlusCircle className="h-3.5 w-3.5" /> Add
              </button>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            {followUps.map((fu) => {
              const sch = schoolsMap.get(fu.schoolId);
              return (
                <div key={fu.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
                  <div>
                    <div className="font-bold text-slate-900">
                      {sch?.name ?? fu.schoolId}{' '}
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase">{fu.type}</span>
                    </div>
                    <div className="text-slate-600">{fu.actionText}</div>
                    <div className="text-[11px] text-slate-500">
                      Owner: {fu.ownerName} · Due: {fu.dueDate} · Status: <strong>{fu.status.toUpperCase()}</strong>
                    </div>
                  </div>
                  {fu.status !== 'done' ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        value={closureNotes[fu.id] ?? ''}
                        onChange={(e) => setClosureNotes({ ...closureNotes, [fu.id]: e.target.value })}
                        placeholder="Mandatory closure note..."
                        className="rounded border border-slate-300 px-2 py-1"
                      />
                      <button
                        type="button"
                        disabled={!(closureNotes[fu.id] ?? '').trim()}
                        onClick={() => closeFollowUp(fu.id, closureNotes[fu.id] ?? '')}
                        className="rounded bg-nsslp-green px-2.5 py-1 font-semibold text-white disabled:opacity-40"
                      >
                        Close
                      </button>
                    </div>
                  ) : (
                    <span className="text-emerald-700">Closed: {fu.closureNote}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Decline Modal */}
      {declineTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h3 className="text-sm font-bold text-nsslp-navy">Decline Visit Assignment</h3>
            <p className="mt-1 text-xs text-slate-500">
              A reason is required. The NSB Admin will receive automated substitute suggestions.
            </p>
            <textarea
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              rows={3}
              placeholder="Enter reason for declining..."
              className="mt-3 w-full rounded border border-slate-300 p-2 text-xs"
            />
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeclineTargetId(null)}
                className="rounded border px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!declineReason.trim()}
                onClick={() => {
                  respondToVisit({
                    supervisionId: declineTargetId,
                    employeeId: activeOfficialId,
                    status: 'declined',
                    declineReason: declineReason.trim(),
                  });
                  setDeclineTargetId(null);
                  setDeclineReason('');
                }}
                className="rounded bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                Submit Decline
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Feedback Form Modal */}
      {feedbackSupId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleFeedbackSubmit}
            className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl"
          >
            <h3 className="text-base font-bold text-nsslp-navy">Supervision Feedback Form</h3>
            <div className="mt-3 space-y-2.5 text-xs">
              <label className="block">
                <span className="font-semibold">Overall Rating</span>
                <select
                  value={overallRating}
                  onChange={(e) => setOverallRating(e.target.value as TrafficLight)}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5"
                >
                  <option value="green">GREEN — Satisfactory</option>
                  <option value="amber">AMBER — Needs Attention</option>
                  <option value="red">RED — Critical / Revisit Needed</option>
                </select>
              </label>

              {sectionScores.map((sec, idx) => (
                <div key={sec.sectionKey} className="grid grid-cols-3 gap-2 rounded border border-slate-100 bg-slate-50 p-2">
                  <div className="font-medium text-slate-800">{sec.sectionTitle}</div>
                  <select
                    value={sec.rating}
                    onChange={(e) => {
                      const copy = [...sectionScores];
                      copy[idx] = { ...sec, rating: e.target.value as TrafficLight };
                      setSectionScores(copy);
                    }}
                    className="rounded border border-slate-300 bg-white px-2 py-1"
                  >
                    <option value="green">Green</option>
                    <option value="amber">Amber</option>
                    <option value="red">Red</option>
                  </select>
                  <input
                    value={sec.notes}
                    onChange={(e) => {
                      const copy = [...sectionScores];
                      copy[idx] = { ...sec, notes: e.target.value };
                      setSectionScores(copy);
                    }}
                    placeholder="Section notes..."
                    className="rounded border border-slate-300 bg-white px-2 py-1"
                  />
                </div>
              ))}

              <textarea
                required
                value={findings}
                onChange={(e) => setFindings(e.target.value)}
                placeholder="Key findings..."
                rows={2}
                className="w-full rounded border border-slate-300 p-2"
              />
              <textarea
                required
                value={recommendations}
                onChange={(e) => setRecommendations(e.target.value)}
                placeholder="Recommendations..."
                rows={2}
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFeedbackSupId(null)}
                className="rounded border px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded bg-nsslp-green px-4 py-1.5 text-xs font-semibold text-white"
              >
                Submit Feedback
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
