import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import {
  INITIAL_AUDIT_LOG,
  REAL_SCHOOLS,
  SYNTHETIC_EMPLOYEES,
  SYNTHETIC_FEEDBACK,
  SYNTHETIC_FOLLOWUPS,
  SYNTHETIC_HISTORY,
} from '../data/syntheticSeed';
import { runOptimizer } from '../engine/optimizer';
import {
  computeSchoolStatusSummary,
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_TIER_RULES,
} from '../engine/rules';
import type {
  AuditLogEntry,
  Employee,
  ExtendedTier,
  FollowUpAction,
  GlobalSettings,
  NotificationLog,
  OptimizerResult,
  ParticipationRecord,
  ParticipationStatus,
  Plan,
  School,
  SchoolStatusSummary,
  Supervision,
  SupervisionFeedback,
  SupervisionHistoryRecord,
  SupervisionOfficial,
  TierRuleConfig,
  UserRole,
} from '../types/domain';

interface AppContextValue {
  role: UserRole;
  setRole: (role: UserRole) => void;
  activeOfficialId: string;
  setActiveOfficialId: (id: string) => void;
  mfaVerified: boolean;
  setMfaVerified: (v: boolean) => void;

  schools: School[];
  schoolsMap: Map<string, School>;
  employees: Employee[];
  employeesMap: Map<string, Employee>;
  history: SupervisionHistoryRecord[];
  tierRules: TierRuleConfig[];
  globalSettings: GlobalSettings;
  plans: Plan[];
  activePlan: Plan;
  supervisions: Supervision[];
  lastOptimizerResult: OptimizerResult | null;
  isOptimizing: boolean;
  participation: ParticipationRecord[];
  feedbackList: SupervisionFeedback[];
  followUps: FollowUpAction[];
  notifications: NotificationLog[];
  auditLog: AuditLogEntry[];
  schoolStatusMap: Map<string, SchoolStatusSummary>;

  updateTierRules: (rules: TierRuleConfig[]) => void;
  updateGlobalSettings: (settings: GlobalSettings) => void;
  addEmployee: (emp: Omit<Employee, 'id'>) => void;
  updateEmployee: (emp: Employee) => void;
  deactivateEmployee: (empId: string) => void;
  commitEmployeeImport: (newEmployees: Employee[], batchId: string) => void;
  rollbackEmployeeBatch: (batchId: string) => void;
  commitHistoryImport: (records: SupervisionHistoryRecord[], batchId: string) => void;
  rollbackHistoryBatch: (batchId: string) => void;

  generatePlan: (params: {
    planName: string;
    periodStart: string;
    periodEnd: string;
    seed: string;
    whatIfKeepLocked: boolean;
  }) => Promise<OptimizerResult>;
  toggleLockSupervision: (supId: string) => void;
  moveSupervisionDate: (supId: string, newDate: string) => void;
  overrideSupervision: (params: {
    supId: string;
    officials: SupervisionOfficial[];
    tier: ExtendedTier;
    overrideNote: string;
  }) => void;
  scheduleManualRouteSupervisions: (
    items: Array<{
      schoolId: string;
      plannedDate: string;
      officials: SupervisionOfficial[];
      tier: ExtendedTier;
      roadKm: number;
      note: string;
    }>,
  ) => void;
  publishActivePlan: () => void;
  unpublishActivePlan: () => void;
  sendNotificationsBatch: (employeeIds: string[], explicitAdminConfirmed: boolean) => void;

  respondToVisit: (params: {
    supervisionId: string;
    employeeId: string;
    status: 'confirmed' | 'declined';
    declineReason?: string;
  }) => void;
  applySubstitute: (supervisionId: string, oldEmployeeId: string, newEmployeeId: string) => void;
  markTeamParticipation: (params: {
    supervisionId: string;
    employeeId: string;
    status: ParticipationStatus;
    remarks?: string;
  }) => void;
  submitFeedback: (fb: Omit<SupervisionFeedback, 'id' | 'submittedAt'>) => void;
  reviewFeedback: (feedbackId: string) => void;
  createFollowUp: (fu: Omit<FollowUpAction, 'id' | 'createdAt'>) => void;
  closeFollowUp: (followUpId: string, closureNote: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const REFERENCE_DATE = '2026-11-28';

const INITIAL_PLAN: Plan = {
  id: 'plan-2027-annual',
  name: '2027 National Schools Supervision Plan',
  periodStart: '2027-01-05',
  periodEnd: '2027-11-30',
  seed: 'NSSLP-2027-ALPHA',
  status: 'draft',
  version: 1,
  createdAt: '2026-11-28T10:00:00Z',
  configSnapshot: {
    tierRules: DEFAULT_TIER_RULES,
    globalSettings: DEFAULT_GLOBAL_SETTINGS,
  },
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [role, setRole] = useState<UserRole>('dmb_super_admin');
  const [activeOfficialId, setActiveOfficialId] = useState<string>(SYNTHETIC_EMPLOYEES[0]?.id ?? '');
  const [mfaVerified, setMfaVerified] = useState<boolean>(true);

  const [schools] = useState<School[]>(REAL_SCHOOLS);
  const [employees, setEmployees] = useState<Employee[]>(SYNTHETIC_EMPLOYEES);
  const [history, setHistory] = useState<SupervisionHistoryRecord[]>(SYNTHETIC_HISTORY);
  const [tierRules, setTierRules] = useState<TierRuleConfig[]>(DEFAULT_TIER_RULES);
  const [globalSettings, setGlobalSettings] = useState<GlobalSettings>(DEFAULT_GLOBAL_SETTINGS);

  // Run initial baseline optimisation synchronously once so dashboard & calendar are rich immediately
  const initialOpt = useMemo(
    () =>
      runOptimizer({
        planId: INITIAL_PLAN.id,
        periodStart: INITIAL_PLAN.periodStart,
        periodEnd: INITIAL_PLAN.periodEnd,
        seed: INITIAL_PLAN.seed,
        schools: REAL_SCHOOLS,
        employees: SYNTHETIC_EMPLOYEES,
        history: SYNTHETIC_HISTORY,
        followUps: SYNTHETIC_FOLLOWUPS,
        tierRules: DEFAULT_TIER_RULES,
        settings: DEFAULT_GLOBAL_SETTINGS,
      }),
    [],
  );

  const [plans, setPlans] = useState<Plan[]>([INITIAL_PLAN]);
  const [supervisions, setSupervisions] = useState<Supervision[]>(initialOpt.supervisions);
  const [lastOptimizerResult, setLastOptimizerResult] = useState<OptimizerResult | null>(initialOpt);
  const [isOptimizing, setIsOptimizing] = useState(false);

  const [participation, setParticipation] = useState<ParticipationRecord[]>(() =>
    initialOpt.supervisions.slice(0, 60).flatMap((sup) =>
      sup.officials.map((o) => ({
        id: `part-${sup.id}-${o.employeeId}`,
        supervisionId: sup.id,
        employeeId: o.employeeId,
        role: o.role,
        status: 'invited' as ParticipationStatus,
      })),
    ),
  );
  const [feedbackList, setFeedbackList] = useState<SupervisionFeedback[]>(SYNTHETIC_FEEDBACK);
  const [followUps, setFollowUps] = useState<FollowUpAction[]>(SYNTHETIC_FOLLOWUPS);
  const [notifications, setNotifications] = useState<NotificationLog[]>([]);
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>(INITIAL_AUDIT_LOG);

  const schoolsMap = useMemo(() => new Map(schools.map((s) => [s.id, s])), [schools]);
  const employeesMap = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const activePlan = plans[0];

  const appendAudit = useCallback(
    (action: string, entity: string, entityId?: string, before?: unknown, after?: unknown) => {
      setAuditLog((prev) => [
        {
          id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId: role === 'official' ? activeOfficialId : `user-${role}`,
          userRole: role,
          action,
          entity,
          entityId,
          before,
          after,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    },
    [role, activeOfficialId],
  );

  const schoolStatusMap = useMemo(() => {
    const map = new Map<string, SchoolStatusSummary>();
    for (const sch of schools) {
      map.set(
        sch.id,
        computeSchoolStatusSummary(
          sch,
          history,
          followUps,
          supervisions,
          globalSettings.trafficLightThresholds,
          REFERENCE_DATE,
        ),
      );
    }
    return map;
  }, [schools, history, followUps, supervisions, globalSettings.trafficLightThresholds]);

  const updateTierRules = useCallback(
    (rules: TierRuleConfig[]) => {
      if (role !== 'dmb_super_admin' && role !== 'nsb_admin') return;
      appendAudit('UPDATE_TIER_RULES', 'rule_config', 'tiers', tierRules, rules);
      setTierRules(rules);
    },
    [role, tierRules, appendAudit],
  );

  const updateGlobalSettings = useCallback(
    (settings: GlobalSettings) => {
      if (role !== 'dmb_super_admin' && role !== 'nsb_admin') return;
      appendAudit('UPDATE_GLOBAL_SETTINGS', 'global_settings', '1', globalSettings, settings);
      setGlobalSettings(settings);
    },
    [role, globalSettings, appendAudit],
  );

  const addEmployee = useCallback(
    (emp: Omit<Employee, 'id'>) => {
      const created: Employee = { ...emp, id: `emp-${Date.now()}` };
      setEmployees((prev) => [created, ...prev]);
      appendAudit('CREATE_EMPLOYEE', 'employees', created.id, null, {
        employeeNo: created.employeeNo,
        division: created.division,
      });
    },
    [appendAudit],
  );

  const updateEmployee = useCallback(
    (emp: Employee) => {
      setEmployees((prev) => prev.map((e) => (e.id === emp.id ? emp : e)));
      appendAudit('UPDATE_EMPLOYEE', 'employees', emp.id, null, { status: emp.status });
    },
    [appendAudit],
  );

  const deactivateEmployee = useCallback(
    (empId: string) => {
      setEmployees((prev) =>
        prev.map((e) => (e.id === empId ? { ...e, status: 'retired' } : e)),
      );
      appendAudit('DEACTIVATE_EMPLOYEE', 'employees', empId, { status: 'active' }, { status: 'retired' });
    },
    [appendAudit],
  );

  const commitEmployeeImport = useCallback(
    (newEmployees: Employee[], batchId: string) => {
      setEmployees((prev) => [...newEmployees, ...prev]);
      appendAudit('BULK_IMPORT_EMPLOYEES', 'employees', batchId, null, { count: newEmployees.length });
    },
    [appendAudit],
  );

  const rollbackEmployeeBatch = useCallback(
    (batchId: string) => {
      setEmployees((prev) => prev.filter((e) => e.importBatchId !== batchId));
      appendAudit('ROLLBACK_EMPLOYEE_IMPORT', 'employees', batchId);
    },
    [appendAudit],
  );

  const commitHistoryImport = useCallback(
    (records: SupervisionHistoryRecord[], batchId: string) => {
      setHistory((prev) => [...records, ...prev]);
      appendAudit('BULK_IMPORT_HISTORY', 'supervision_history', batchId, null, { count: records.length });
    },
    [appendAudit],
  );

  const rollbackHistoryBatch = useCallback(
    (batchId: string) => {
      setHistory((prev) => prev.filter((h) => h.importBatchId !== batchId));
      appendAudit('ROLLBACK_HISTORY_IMPORT', 'supervision_history', batchId);
    },
    [appendAudit],
  );

  const generatePlan = useCallback(
    async (params: {
      planName: string;
      periodStart: string;
      periodEnd: string;
      seed: string;
      whatIfKeepLocked: boolean;
    }): Promise<OptimizerResult> => {
      setIsOptimizing(true);
      const nextVersion = activePlan.version + 1;
      const newPlanId = `plan-v${nextVersion}-${Date.now()}`;
      const lockedItems = params.whatIfKeepLocked
        ? supervisions
            .filter((s) => s.locked)
            .map((s) => ({ ...s, planId: newPlanId }))
        : [];
      const rollovers = supervisions
        .filter((s) => s.outcome === 'cancelled' || s.outcome === 'postponed')
        .map((s) => ({ schoolId: s.schoolId, fromPlanId: activePlan.id }));

      const optInput = {
        planId: newPlanId,
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        seed: params.seed,
        schools,
        employees,
        history,
        followUps,
        tierRules,
        settings: globalSettings,
        lockedSupervisions: lockedItems,
        rolloverSchoolIds: rollovers,
      };

      const result = await new Promise<OptimizerResult>((resolve, reject) => {
        if (typeof Worker !== 'undefined') {
          try {
            const worker = new Worker(new URL('../engine/optimizer.worker.ts', import.meta.url), {
              type: 'module',
            });
            worker.onmessage = (e) => {
              worker.terminate();
              if (e.data.ok) resolve(e.data.result);
              else reject(new Error(e.data.error));
            };
            worker.onerror = () => {
              worker.terminate();
              resolve(runOptimizer(optInput));
            };
            worker.postMessage(optInput);
            return;
          } catch {
            // Fallback
          }
        }
        resolve(runOptimizer(optInput));
      });

      const newPlan: Plan = {
        id: newPlanId,
        name: params.planName,
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        seed: params.seed,
        status: 'draft',
        version: nextVersion,
        createdAt: new Date().toISOString(),
        configSnapshot: { tierRules, globalSettings },
      };

      setPlans((prev) => [newPlan, ...prev]);
      setSupervisions(result.supervisions);
      setLastOptimizerResult(result);
      setParticipation(
        result.supervisions.flatMap((sup) =>
          sup.officials.map((o) => ({
            id: `part-${sup.id}-${o.employeeId}`,
            supervisionId: sup.id,
            employeeId: o.employeeId,
            role: o.role,
            status: 'invited' as ParticipationStatus,
          })),
        ),
      );
      appendAudit(
        params.whatIfKeepLocked ? 'WHAT_IF_REOPTIMIZE' : 'GENERATE_PLAN',
        'plans',
        newPlanId,
        null,
        {
          seed: params.seed,
          scheduled: result.supervisions.length,
          durationMs: result.objectiveBreakdown.durationMs,
        },
      );
      setIsOptimizing(false);
      return result;
    },
    [activePlan, supervisions, schools, employees, history, followUps, tierRules, globalSettings, appendAudit],
  );

  const toggleLockSupervision = useCallback(
    (supId: string) => {
      setSupervisions((prev) =>
        prev.map((s) => (s.id === supId ? { ...s, locked: !s.locked } : s)),
      );
      appendAudit('TOGGLE_LOCK_SUPERVISION', 'supervisions', supId);
    },
    [appendAudit],
  );

  const moveSupervisionDate = useCallback(
    (supId: string, newDate: string) => {
      setSupervisions((prev) =>
        prev.map((s) =>
          s.id === supId && !s.locked ? { ...s, plannedDate: newDate, endDate: newDate } : s,
        ),
      );
      appendAudit('MOVE_SUPERVISION_DATE', 'supervisions', supId, null, { plannedDate: newDate });
    },
    [appendAudit],
  );

  const overrideSupervision = useCallback(
    (params: {
      supId: string;
      officials: SupervisionOfficial[];
      tier: ExtendedTier;
      overrideNote: string;
    }) => {
      if (!params.overrideNote.trim()) return;
      setSupervisions((prev) =>
        prev.map((s) =>
          s.id === params.supId
            ? {
                ...s,
                officials: params.officials,
                tier: params.tier,
                overrideNote: params.overrideNote.trim(),
                locked: true,
              }
            : s,
        ),
      );
      appendAudit('MANUAL_OVERRIDE', 'supervisions', params.supId, null, {
        overrideNote: params.overrideNote,
        tier: params.tier,
      });
    },
    [appendAudit],
  );

  const scheduleManualRouteSupervisions = useCallback(
    (
      items: Array<{
        schoolId: string;
        plannedDate: string;
        officials: SupervisionOfficial[];
        tier: ExtendedTier;
        roadKm: number;
        note: string;
      }>,
    ) => {
      if (items.length === 0) return;
      const itemMap = new Map(items.map((it) => [it.schoolId, it]));
      const createdOrUpdatedIds: Array<{ schoolId: string; supId: string; officials: SupervisionOfficial[] }> = [];

      setSupervisions((prev) => {
        const next = prev.map((s) => {
          const match = itemMap.get(s.schoolId);
          if (!match) return s;
          itemMap.delete(s.schoolId);
          createdOrUpdatedIds.push({ schoolId: s.schoolId, supId: s.id, officials: match.officials });
          return {
            ...s,
            plannedDate: match.plannedDate,
            endDate: match.plannedDate,
            officials: match.officials,
            tier: match.tier,
            estimatedTravelKm: match.roadKm,
            overrideNote: match.note || 'Manual GIS route planning assignment',
            reasonText: `Manual route assignment (${match.tier}, ${match.roadKm} km road)`,
            locked: true,
          };
        });
        const nowTs = Date.now();
        let idx = 0;
        for (const match of itemMap.values()) {
          const newId = `sup-manual-${nowTs}-${idx++}`;
          createdOrUpdatedIds.push({ schoolId: match.schoolId, supId: newId, officials: match.officials });
          next.push({
            id: newId,
            planId: activePlan.id,
            schoolId: match.schoolId,
            plannedDate: match.plannedDate,
            endDate: match.plannedDate,
            status: activePlan.status === 'published' ? 'published' : 'draft',
            outcome: 'planned',
            tier: match.tier,
            reasonText: `Manual route assignment (${match.tier}, ${match.roadKm} km road)`,
            overrideNote: match.note || 'Manual GIS route planning assignment',
            locked: true,
            officials: match.officials,
            estimatedTravelKm: match.roadKm,
            objectiveScore: 100,
          });
        }
        return next;
      });

      setParticipation((prev) => {
        const updatedSupIds = new Set(createdOrUpdatedIds.map((c) => c.supId));
        const filtered = prev.filter((p) => !updatedSupIds.has(p.supervisionId));
        const additions: ParticipationRecord[] = createdOrUpdatedIds.flatMap((c) =>
          c.officials.map((o) => ({
            id: `part-${c.supId}-${o.employeeId}`,
            supervisionId: c.supId,
            employeeId: o.employeeId,
            role: o.role,
            status: 'invited' as ParticipationStatus,
          })),
        );
        return [...filtered, ...additions];
      });

      appendAudit('MANUAL_ROUTE_PLAN', 'supervisions', activePlan.id, null, {
        stopCount: items.length,
        schoolIds: items.map((i) => i.schoolId),
      });
    },
    [activePlan.id, activePlan.status, appendAudit],
  );

  const publishActivePlan = useCallback(() => {
    const now = new Date().toISOString();
    setPlans((prev) =>
      prev.map((p, idx) =>
        idx === 0 ? { ...p, status: 'published', publishedAt: now, publishedBy: role } : p,
      ),
    );
    setSupervisions((prev) => prev.map((s) => ({ ...s, status: 'published' })));
    appendAudit('PUBLISH_PLAN', 'plans', activePlan.id, { status: activePlan.status }, { status: 'published' });
  }, [activePlan, role, appendAudit]);

  const unpublishActivePlan = useCallback(() => {
    setPlans((prev) => prev.map((p, idx) => (idx === 0 ? { ...p, status: 'draft' } : p)));
    setSupervisions((prev) => prev.map((s) => ({ ...s, status: 'draft' })));
    appendAudit('UNPUBLISH_PLAN', 'plans', activePlan.id, { status: 'published' }, { status: 'draft' });
  }, [activePlan, appendAudit]);

  const sendNotificationsBatch = useCallback(
    (employeeIds: string[], explicitAdminConfirmed: boolean) => {
      if (!explicitAdminConfirmed) return;
      const now = new Date().toISOString();
      const newLogs: NotificationLog[] = employeeIds.map((empId) => ({
        id: `notif-${Date.now()}-${empId}`,
        planId: activePlan.id,
        employeeId: empId,
        channel: 'email',
        status: 'sent',
        sentAt: now,
      }));
      setNotifications((prev) => [...newLogs, ...prev]);
      appendAudit('SEND_NOTIFICATIONS', 'notifications', activePlan.id, null, {
        recipientCount: employeeIds.length,
      });
    },
    [activePlan.id, appendAudit],
  );

  const respondToVisit = useCallback(
    (params: {
      supervisionId: string;
      employeeId: string;
      status: 'confirmed' | 'declined';
      declineReason?: string;
    }) => {
      setParticipation((prev) => {
        const exists = prev.some(
          (p) => p.supervisionId === params.supervisionId && p.employeeId === params.employeeId,
        );
        if (!exists) {
          return [
            ...prev,
            {
              id: `part-${params.supervisionId}-${params.employeeId}`,
              supervisionId: params.supervisionId,
              employeeId: params.employeeId,
              role: 'member',
              status: params.status,
              declineReason: params.declineReason,
              markedAt: new Date().toISOString(),
            },
          ];
        }
        return prev.map((p) =>
          p.supervisionId === params.supervisionId && p.employeeId === params.employeeId
            ? {
                ...p,
                status: params.status,
                declineReason: params.declineReason,
                markedAt: new Date().toISOString(),
              }
            : p,
        );
      });
      appendAudit(`OFFICIAL_${params.status.toUpperCase()}`, 'participation', params.supervisionId, null, {
        employeeId: params.employeeId,
        declineReason: params.declineReason,
      });
    },
    [appendAudit],
  );

  const applySubstitute = useCallback(
    (supervisionId: string, oldEmployeeId: string, newEmployeeId: string) => {
      setSupervisions((prev) =>
        prev.map((s) => {
          if (s.id !== supervisionId) return s;
          return {
            ...s,
            officials: s.officials.map((o) =>
              o.employeeId === oldEmployeeId ? { ...o, employeeId: newEmployeeId } : o,
            ),
          };
        }),
      );
      setParticipation((prev) =>
        prev.map((p) =>
          p.supervisionId === supervisionId && p.employeeId === oldEmployeeId
            ? { ...p, status: 'substituted', substituteEmployeeId: newEmployeeId }
            : p,
        ),
      );
      appendAudit('SUBSTITUTE_OFFICIAL', 'supervisions', supervisionId, { oldEmployeeId }, { newEmployeeId });
    },
    [appendAudit],
  );

  const markTeamParticipation = useCallback(
    (params: {
      supervisionId: string;
      employeeId: string;
      status: ParticipationStatus;
      remarks?: string;
    }) => {
      setParticipation((prev) =>
        prev.map((p) =>
          p.supervisionId === params.supervisionId && p.employeeId === params.employeeId
            ? {
                ...p,
                status: params.status,
                remarks: params.remarks,
                markedBy: activeOfficialId,
                markedAt: new Date().toISOString(),
              }
            : p,
        ),
      );
      appendAudit('MARK_PARTICIPATION', 'participation', params.supervisionId, null, params);
    },
    [activeOfficialId, appendAudit],
  );

  const submitFeedback = useCallback(
    (fb: Omit<SupervisionFeedback, 'id' | 'submittedAt'>) => {
      const created: SupervisionFeedback = {
        ...fb,
        id: `fb-${Date.now()}`,
        submittedAt: new Date().toISOString(),
      };
      setFeedbackList((prev) => [created, ...prev.filter((x) => x.supervisionId !== fb.supervisionId)]);
      appendAudit('SUBMIT_FEEDBACK', 'feedback', created.id, null, {
        supervisionId: fb.supervisionId,
        overallRating: fb.overallRating,
      });
    },
    [appendAudit],
  );

  const reviewFeedback = useCallback(
    (feedbackId: string) => {
      const fb = feedbackList.find((f) => f.id === feedbackId);
      if (!fb) return;
      const sup = supervisions.find((s) => s.id === fb.supervisionId);

      setFeedbackList((prev) =>
        prev.map((f) =>
          f.id === feedbackId
            ? { ...f, reviewStatus: 'reviewed', reviewedBy: role, reviewedAt: new Date().toISOString() }
            : f,
        ),
      );

      if (sup) {
        setSupervisions((prev) =>
          prev.map((s) =>
            s.id === sup.id ? { ...s, status: 'done', outcome: 'completed' } : s,
          ),
        );
        // Feed reviewed visit into school history (updates School Traffic Light automatically!)
        setHistory((prev) => [
          {
            id: `hist-sys-${Date.now()}`,
            schoolId: sup.schoolId,
            visitDate: sup.plannedDate,
            officialIds: sup.officials.map((o) => o.employeeId),
            source: 'system',
            rating: fb.overallRating,
            notes: fb.findings,
          },
          ...prev,
        ]);
      }

      appendAudit('REVIEW_FEEDBACK', 'feedback', feedbackId);
    },
    [feedbackList, supervisions, role, appendAudit],
  );

  const createFollowUp = useCallback(
    (fu: Omit<FollowUpAction, 'id' | 'createdAt'>) => {
      const created: FollowUpAction = {
        ...fu,
        id: `fu-${Date.now()}`,
        createdAt: new Date().toISOString(),
      };
      setFollowUps((prev) => [created, ...prev]);
      appendAudit('CREATE_FOLLOW_UP', 'follow_ups', created.id, null, {
        schoolId: fu.schoolId,
        type: fu.type,
      });
    },
    [appendAudit],
  );

  const closeFollowUp = useCallback(
    (followUpId: string, closureNote: string) => {
      if (!closureNote.trim()) return;
      setFollowUps((prev) =>
        prev.map((f) =>
          f.id === followUpId
            ? { ...f, status: 'done', closedAt: new Date().toISOString(), closureNote: closureNote.trim() }
            : f,
        ),
      );
      appendAudit('CLOSE_FOLLOW_UP', 'follow_ups', followUpId, null, { closureNote });
    },
    [appendAudit],
  );

  return (
    <AppContext.Provider
      value={{
        role,
        setRole,
        activeOfficialId,
        setActiveOfficialId,
        mfaVerified,
        setMfaVerified,
        schools,
        schoolsMap,
        employees,
        employeesMap,
        history,
        tierRules,
        globalSettings,
        plans,
        activePlan,
        supervisions,
        lastOptimizerResult,
        isOptimizing,
        participation,
        feedbackList,
        followUps,
        notifications,
        auditLog,
        schoolStatusMap,
        updateTierRules,
        updateGlobalSettings,
        addEmployee,
        updateEmployee,
        deactivateEmployee,
        commitEmployeeImport,
        rollbackEmployeeBatch,
        commitHistoryImport,
        rollbackHistoryBatch,
        generatePlan,
        toggleLockSupervision,
        moveSupervisionDate,
        overrideSupervision,
        scheduleManualRouteSupervisions,
        publishActivePlan,
        unpublishActivePlan,
        sendNotificationsBatch,
        respondToVisit,
        applySubstitute,
        markTeamParticipation,
        submitFeedback,
        reviewFeedback,
        createFollowUp,
        closeFollowUp,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useAppStore(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppStore must be used inside AppProvider');
  return ctx;
}
