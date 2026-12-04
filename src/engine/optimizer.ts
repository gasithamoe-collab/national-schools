import { DISTRICT_CENTROIDS, DISTRICT_MAP, haversineKm } from '../data/geography';
import type {
  Employee,
  ExtendedTier,
  FollowUpAction,
  GlobalSettings,
  OptimizerResult,
  School,
  Supervision,
  SupervisionHistoryRecord,
  SupervisionOfficial,
  TierKey,
  TierRuleConfig,
  UnassignedSchoolReason,
} from '../types/domain';
import {
  classifyOfficialSchoolTier,
  computeLargestRemainderQuotas,
  isBlackoutDate,
  monthsBetween,
} from './rules';

export interface OptimizerInput {
  planId: string;
  periodStart: string;
  periodEnd: string;
  seed: string;
  schools: School[];
  employees: Employee[];
  history: SupervisionHistoryRecord[];
  followUps: FollowUpAction[];
  tierRules: TierRuleConfig[];
  settings: GlobalSettings;
  lockedSupervisions?: Supervision[];
  rolloverSchoolIds?: Array<{ schoolId: string; fromPlanId: string }>;
}

/** Deterministic PRNG (Mulberry32) from string seed */
export function createSeededRng(seedStr: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Generate valid working dates in [start, end] excluding weekends & blackout dates */
export function buildAvailableDates(
  periodStart: string,
  periodEnd: string,
  blackouts: GlobalSettings['blackoutDates'],
): string[] {
  const dates: string[] = [];
  const cur = new Date(`${periodStart}T00:00:00Z`);
  const end = new Date(`${periodEnd}T00:00:00Z`);
  while (cur <= end) {
    const iso = cur.toISOString().slice(0, 10);
    if (!isBlackoutDate(iso, blackouts)) {
      dates.push(iso);
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

export function estimateOfficialTravelKm(emp: Employee, school: School): number {
  const permCenter = DISTRICT_CENTROIDS[emp.permanentDistrictId];
  const tempCenter = emp.temporaryDistrictId ? DISTRICT_CENTROIDS[emp.temporaryDistrictId] : null;
  const dPerm = permCenter ? haversineKm(permCenter.lat, permCenter.lng, school.lat, school.lng) : 120;
  const dTemp = tempCenter ? haversineKm(tempCenter.lat, tempCenter.lng, school.lat, school.lng) : Infinity;
  return Math.round(Math.min(dPerm, dTemp));
}

export interface HardConstraintCheckResult {
  valid: boolean;
  reasons: string[];
}

export function checkOfficialHardConstraints(params: {
  emp: Employee;
  school: School;
  dateStr: string;
  settings: GlobalSettings;
  historyBySchool: Map<string, SupervisionHistoryRecord[]>;
  monthlyCounts: Map<string, number>;
  yearlyCount: number;
  datesBusy: Set<string>;
}): HardConstraintCheckResult {
  const { emp, school, dateStr, settings, historyBySchool, monthlyCounts, yearlyCount, datesBusy } = params;
  const reasons: string[] = [];

  if (emp.status !== 'active') {
    reasons.push(`Official status is '${emp.status}'`);
  }
  if (emp.workStationSchoolId === school.id) {
    reasons.push('Current work station conflict');
  }
  if (emp.pastStationSchoolIds.includes(school.id)) {
    reasons.push('Past station conflict (last 3 years)');
  }
  if (emp.conflictSchoolIds.includes(school.id)) {
    reasons.push('Declared conflict-of-interest school');
  }
  if (emp.unavailableDates.includes(dateStr)) {
    reasons.push(`Official unavailable on ${dateStr}`);
  }
  if (datesBusy.has(dateStr)) {
    reasons.push(`Already scheduled on ${dateStr}`);
  }

  const blk = isBlackoutDate(dateStr, settings.blackoutDates);
  if (blk) {
    reasons.push(`Blackout date (${blk})`);
  }

  const monthKey = dateStr.slice(0, 7);
  const mCount = monthlyCounts.get(monthKey) ?? 0;
  if (mCount >= emp.maxVisitsPerMonth) {
    reasons.push(`Monthly cap reached (${mCount}/${emp.maxVisitsPerMonth})`);
  }
  if (yearlyCount >= emp.maxVisitsPerYear) {
    reasons.push(`Annual cap reached (${yearlyCount}/${emp.maxVisitsPerYear})`);
  }

  const travelKm = estimateOfficialTravelKm(emp, school);
  if (travelKm > settings.maxTravelKmPerDay) {
    reasons.push(`Travel ${travelKm}km exceeds daily limit (${settings.maxTravelKmPerDay}km)`);
  }

  // N-year repeat rule
  const schoolHist = historyBySchool.get(school.id) ?? [];
  const blockMonths = settings.repeatSchoolBlockYears * 12;
  for (const h of schoolHist) {
    if (h.officialIds.includes(emp.id)) {
      const mDiff = Math.abs(monthsBetween(h.visitDate, dateStr));
      if (mDiff < blockMonths) {
        reasons.push(`Visited this school within ${settings.repeatSchoolBlockYears} years (${h.visitDate})`);
        break;
      }
    }
  }

  return { valid: reasons.length === 0, reasons };
}

/**
 * Deterministic Seeded Supervision Plan Optimiser (PRD Section 5.5).
 * Runs T1-T6 quota filling + T7 weighted greedy + local search date/official swaps.
 */
export function runOptimizer(input: OptimizerInput): OptimizerResult {
  const t0 = performance.now();
  const rng = createSeededRng(input.seed);
  const { schools, employees, history, followUps, tierRules, settings, periodStart, periodEnd, planId } = input;
  const warnings: string[] = [];

  const availableDates = buildAvailableDates(periodStart, periodEnd, settings.blackoutDates);
  if (availableDates.length === 0) {
    return {
      supervisions: input.lockedSupervisions ?? [],
      unassignedSchools: schools.map((s) => ({
        schoolId: s.id,
        schoolName: s.name,
        districtName: s.districtName,
        reason: 'No valid working dates available in period (all weekends/blackouts).',
      })),
      tierCounts: { T1: 0, T2: 0, T3: 0, T4: 0, T5: 0, T6: 0, T7: 0, MANUAL: 0 },
      tierTargets: computeLargestRemainderQuotas(schools.length, tierRules, schools),
      objectiveBreakdown: {
        totalScore: 0,
        avgTravelKm: 0,
        workloadStdDev: 0,
        coveragePct: 0,
        forcedRevisitsScheduled: 0,
        rolloversScheduled: 0,
        durationMs: Math.round(performance.now() - t0),
      },
      warnings: ['No valid working dates in selected period.'],
      seed: input.seed,
    };
  }

  // Pre-index history
  const historyBySchool = new Map<string, SupervisionHistoryRecord[]>();
  const historyCountByOfficial3y = new Map<string, number>();
  const latestHistoryBySchool = new Map<string, SupervisionHistoryRecord>();
  const threeYearsAgo = new Date(periodStart);
  threeYearsAgo.setFullYear(threeYearsAgo.getFullYear() - 3);
  const threeYStr = threeYearsAgo.toISOString().slice(0, 10);

  for (const h of history) {
    const arr = historyBySchool.get(h.schoolId) ?? [];
    arr.push(h);
    historyBySchool.set(h.schoolId, arr);

    const prev = latestHistoryBySchool.get(h.schoolId);
    if (!prev || h.visitDate > prev.visitDate) {
      latestHistoryBySchool.set(h.schoolId, h);
    }
    if (h.visitDate >= threeYStr) {
      for (const oid of h.officialIds) {
        historyCountByOfficial3y.set(oid, (historyCountByOfficial3y.get(oid) ?? 0) + 1);
      }
    }
  }

  // Pre-index forced revisit follow-ups and rollovers
  const revisitDueBySchool = new Map<string, string>();
  const openFollowUpsBySchool = new Map<string, FollowUpAction[]>();
  for (const fu of followUps) {
    if (fu.status === 'done') continue;
    const arr = openFollowUpsBySchool.get(fu.schoolId) ?? [];
    arr.push(fu);
    openFollowUpsBySchool.set(fu.schoolId, arr);
    if (fu.type === 'revisit') {
      const prevDue = revisitDueBySchool.get(fu.schoolId);
      if (!prevDue || fu.dueDate < prevDue) {
        revisitDueBySchool.set(fu.schoolId, fu.dueDate);
      }
    }
  }

  const rolloverMap = new Map<string, string>();
  for (const r of input.rolloverSchoolIds ?? []) {
    rolloverMap.set(r.schoolId, r.fromPlanId);
  }

  // Track official usage
  const monthlyCounts = new Map<string, Map<string, number>>();
  const yearlyCounts = new Map<string, number>();
  const busyDates = new Map<string, Set<string>>();
  const monthLoadCounts = new Map<string, number>();

  for (const emp of employees) {
    monthlyCounts.set(emp.id, new Map());
    yearlyCounts.set(emp.id, 0);
    busyDates.set(emp.id, new Set());
  }

  const locked = [...(input.lockedSupervisions ?? [])];
  const assignedSchoolIds = new Set<string>();
  const results: Supervision[] = [];

  for (const sup of locked) {
    assignedSchoolIds.add(sup.schoolId);
    results.push(sup);
    const mKey = sup.plannedDate.slice(0, 7);
    monthLoadCounts.set(mKey, (monthLoadCounts.get(mKey) ?? 0) + 1);
    for (const off of sup.officials) {
      const mc = monthlyCounts.get(off.employeeId);
      if (mc) mc.set(mKey, (mc.get(mKey) ?? 0) + 1);
      yearlyCounts.set(off.employeeId, (yearlyCounts.get(off.employeeId) ?? 0) + 1);
      busyDates.get(off.employeeId)?.add(sup.plannedDate);
    }
  }

  const activeEmployees = employees.filter((e) => e.status === 'active');
  const tierTargets = computeLargestRemainderQuotas(schools.length, tierRules, schools);
  const tierCounts: Record<ExtendedTier, number> = {
    T1: 0,
    T2: 0,
    T3: 0,
    T4: 0,
    T5: 0,
    T6: 0,
    T7: 0,
    MANUAL: 0,
  };
  for (const sup of locked) {
    tierCounts[sup.tier] = (tierCounts[sup.tier] ?? 0) + 1;
  }

  // School urgency score (higher = schedule sooner)
  const schoolUrgency = new Map<string, number>();
  for (const sch of schools) {
    const latest = latestHistoryBySchool.get(sch.id);
    const recencyScore = latest ? Math.min(60, monthsBetween(latest.visitDate, periodStart)) : 72;
    const ratingBoost = latest?.rating === 'red' ? 30 : latest?.rating === 'amber' ? 15 : 0;
    const revisitBoost = revisitDueBySchool.has(sch.id) ? 100 : 0;
    const rolloverBoost = rolloverMap.has(sch.id) ? 80 : 0;
    const fuBoost = (openFollowUpsBySchool.get(sch.id)?.length ?? 0) * 12;
    const basePriority = sch.priorityScore ?? 50;
    schoolUrgency.set(
      sch.id,
      revisitBoost + rolloverBoost + recencyScore + ratingBoost + fuBoost + basePriority * 0.4 + rng() * 2,
    );
  }

  // Precompute official-school tier matrix and travel km
  const tierMatrix = new Map<string, TierKey>();
  const travelMatrix = new Map<string, number>();
  for (const emp of activeEmployees) {
    for (const sch of schools) {
      const key = `${emp.id}|${sch.id}`;
      tierMatrix.set(key, classifyOfficialSchoolTier(emp, sch));
      travelMatrix.set(key, estimateOfficialTravelKm(emp, sch));
    }
  }

  const remainingSchools = schools
    .filter((s) => !assignedSchoolIds.has(s.id))
    .sort((a, b) => (schoolUrgency.get(b.id) ?? 0) - (schoolUrgency.get(a.id) ?? 0));

  // Helper to pick best date + team of 2..3 officials for a school & optional target tier
  const tryAssignSchool = (
    school: School,
    requiredTier: TierKey | null,
    relaxTravelCap = false,
  ): { ok: true; supervision: Supervision } | { ok: false; reason: string } => {
    const revisitDue = revisitDueBySchool.get(school.id);
    // Filter candidate dates (if revisit due date exists, prefer dates <= dueDate)
    const candidateDates = revisitDue
      ? availableDates.filter((d) => d <= revisitDue)
      : availableDates;
    const datePool = candidateDates.length > 0 ? candidateDates : availableDates;

    // Sample up to 18 evenly-spaced dates biased toward months with fewer visits (spread evenly across months)
    const step = Math.max(1, Math.floor(datePool.length / 18));
    const sampledDates: string[] = [];
    for (let i = 0; i < datePool.length; i += step) {
      sampledDates.push(datePool[i]);
    }
    sampledDates.sort(
      (a, b) =>
        (monthLoadCounts.get(a.slice(0, 7)) ?? 0) - (monthLoadCounts.get(b.slice(0, 7)) ?? 0) ||
        rng() - 0.5,
    );

    const effectiveSettings = relaxTravelCap
      ? { ...settings, maxTravelKmPerDay: Math.max(settings.maxTravelKmPerDay, 450) }
      : settings;

    let bestTeam: Employee[] | null = null;
    let bestDate = '';
    let bestScore = -Infinity;
    let bestTier: TierKey = 'T7';
    let lastRejection = 'No eligible officials pass hard constraints';

    for (const dateStr of sampledDates.slice(0, 8)) {
      const eligible: Array<{ emp: Employee; tier: TierKey; score: number }> = [];

      for (const emp of activeEmployees) {
        const tier = tierMatrix.get(`${emp.id}|${school.id}`) ?? 'T7';
        if (requiredTier && tier !== requiredTier) continue;

        const chk = checkOfficialHardConstraints({
          emp,
          school,
          dateStr,
          settings: effectiveSettings,
          historyBySchool,
          monthlyCounts: monthlyCounts.get(emp.id)!,
          yearlyCount: yearlyCounts.get(emp.id) ?? 0,
          datesBusy: busyDates.get(emp.id)!,
        });
        if (!chk.valid) {
          lastRejection = chk.reasons[0];
          continue;
        }

        const km = travelMatrix.get(`${emp.id}|${school.id}`) ?? 120;
        const cumWorkload = (historyCountByOfficial3y.get(emp.id) ?? 0) + (yearlyCounts.get(emp.id) ?? 0);
        const prefBonus = emp.preferredDistrictIds.includes(school.districtId) ? 8 : 0;

        // Weighted score (higher is better)
        const travelTerm = settings.weights.travel * Math.max(0, 100 - km * 0.5);
        const workloadTerm = settings.weights.workload * Math.max(0, 100 - cumWorkload * 3.5);
        const rotTerm = settings.weights.rotationSpread * (emp.isLeadEligible ? 12 : 8);
        const score = travelTerm + workloadTerm + rotTerm + prefBonus + rng() * 1.5;
        eligible.push({ emp, tier, score });
      }

      if (eligible.length < settings.teamSizeMin) {
        if (requiredTier) {
          // For T1-T6, allow lead + member where at least lead matches requiredTier, or fill second member from adjacent/any
          if (eligible.length >= 1) {
            // Find partner from general eligible pool on same date
            const partners: Array<{ emp: Employee; tier: TierKey; score: number }> = [];
            for (const emp of activeEmployees) {
              if (eligible.some((e) => e.emp.id === emp.id)) continue;
              const chk = checkOfficialHardConstraints({
                emp,
                school,
                dateStr,
                settings: effectiveSettings,
                historyBySchool,
                monthlyCounts: monthlyCounts.get(emp.id)!,
                yearlyCount: yearlyCounts.get(emp.id) ?? 0,
                datesBusy: busyDates.get(emp.id)!,
              });
              if (!chk.valid) continue;
              const km = travelMatrix.get(`${emp.id}|${school.id}`) ?? 120;
              const cumW = (historyCountByOfficial3y.get(emp.id) ?? 0) + (yearlyCounts.get(emp.id) ?? 0);
              partners.push({
                emp,
                tier: tierMatrix.get(`${emp.id}|${school.id}`) ?? 'T7',
                score: Math.max(0, 100 - km * 0.5) * settings.weights.travel + Math.max(0, 100 - cumW * 3.5) * settings.weights.workload,
              });
            }
            partners.sort((a, b) => b.score - a.score);
            const leadCand = eligible.find((e) => e.emp.isLeadEligible) ?? eligible[0];
            const partnerCand = partners.find((p) => leadCand.emp.isLeadEligible || p.emp.isLeadEligible);
            if (partnerCand) {
              const team = [leadCand.emp, partnerCand.emp];
              if (team.some((t) => t.isLeadEligible)) {
                const avgScore = (leadCand.score + partnerCand.score) / 2;
                if (avgScore > bestScore) {
                  bestScore = avgScore;
                  bestTeam = team;
                  bestDate = dateStr;
                  bestTier = requiredTier;
                }
              }
            }
          }
        }
        continue;
      }

      eligible.sort((a, b) => b.score - a.score);
      const leadCand = eligible.find((e) => e.emp.isLeadEligible);
      if (!leadCand) {
        lastRejection = 'No lead-eligible official available';
        continue;
      }

      // Mix experienced (lead) and junior/other members
      const others = eligible.filter((e) => e.emp.id !== leadCand.emp.id);
      const member1 = others.find((o) => !o.emp.isLeadEligible) ?? others[0];
      if (!member1) continue;

      const team = [leadCand.emp, member1.emp];
      if (settings.teamSizeMax >= 3 && others.length >= 2 && rng() > 0.7) {
        const member2 = others.find((o) => o.emp.id !== member1.emp.id);
        if (member2) team.push(member2.emp);
      }

      const avgScore =
        team.reduce((acc, member) => {
          const found = eligible.find((e) => e.emp.id === member.id);
          return acc + (found?.score ?? 0);
        }, 0) / team.length;

      if (avgScore > bestScore) {
        bestScore = avgScore;
        bestTeam = team;
        bestDate = dateStr;
        bestTier = requiredTier ?? leadCand.tier;
      }
    }

    if (!bestTeam) {
      return { ok: false, reason: lastRejection };
    }

    const officials: SupervisionOfficial[] = bestTeam.map((e, idx) => ({
      employeeId: e.id,
      role: idx === 0 && e.isLeadEligible ? 'lead' : e.isLeadEligible && !bestTeam![0].isLeadEligible ? 'lead' : 'member',
    }));
    // Guarantee at least one lead
    if (!officials.some((o) => o.role === 'lead')) {
      const leadIdx = bestTeam.findIndex((e) => e.isLeadEligible);
      officials[leadIdx >= 0 ? leadIdx : 0].role = 'lead';
    }

    const avgKm = Math.round(
      bestTeam.reduce((sum, e) => sum + (travelMatrix.get(`${e.id}|${school.id}`) ?? 0), 0) / bestTeam.length,
    );

    const reasonParts: string[] = [`Tier ${bestTier}`];
    if (revisitDue) reasonParts.push(`Forced revisit (due ${revisitDue})`);
    if (rolloverMap.has(school.id)) reasonParts.push('Rolled over from prior plan');
    reasonParts.push(`Avg travel ${avgKm} km`);

    const sup: Supervision = {
      id: `sup-${planId}-${school.censusNo}`,
      planId,
      schoolId: school.id,
      plannedDate: bestDate,
      endDate: bestDate,
      status: 'draft',
      outcome: 'planned',
      tier: bestTier,
      reasonText: reasonParts.join(' · '),
      locked: false,
      isRevisitForced: Boolean(revisitDue),
      rolledOverFromPlanId: rolloverMap.get(school.id),
      officials,
      estimatedTravelKm: avgKm,
      objectiveScore: Math.round(bestScore * 10) / 10,
    };

    return { ok: true, supervision: sup };
  };

  const commitSupervision = (sup: Supervision) => {
    assignedSchoolIds.add(sup.schoolId);
    results.push(sup);
    tierCounts[sup.tier] = (tierCounts[sup.tier] ?? 0) + 1;
    const mKey = sup.plannedDate.slice(0, 7);
    monthLoadCounts.set(mKey, (monthLoadCounts.get(mKey) ?? 0) + 1);
    for (const off of sup.officials) {
      const mc = monthlyCounts.get(off.employeeId);
      if (mc) mc.set(mKey, (mc.get(mKey) ?? 0) + 1);
      yearlyCounts.set(off.employeeId, (yearlyCounts.get(off.employeeId) ?? 0) + 1);
      busyDates.get(off.employeeId)?.add(sup.plannedDate);
    }
  };

  // Phase 1: Forced revisits & rollovers first (highest priority, assigned in their natural best tier or T7)
  for (const sch of remainingSchools) {
    if (revisitDueBySchool.has(sch.id) || rolloverMap.has(sch.id)) {
      const attempt = tryAssignSchool(sch, null, true);
      if (attempt.ok) {
        commitSupervision(attempt.supervision);
      }
    }
  }

  // Phase 2: Fill Tiers T1 to T6 in priority order up to quota
  const orderedTiers = [...tierRules]
    .filter((r) => r.enabled && r.tierKey !== 'T7')
    .sort((a, b) => a.sortOrder - b.sortOrder);

  for (const rule of orderedTiers) {
    const target = tierTargets[rule.tierKey];
    let current = tierCounts[rule.tierKey];
    if (current >= target) continue;

    for (const sch of remainingSchools) {
      if (current >= target) break;
      if (assignedSchoolIds.has(sch.id)) continue;

      const attempt = tryAssignSchool(sch, rule.tierKey, false);
      if (attempt.ok) {
        commitSupervision(attempt.supervision);
        current++;
      }
    }

    if (current < target) {
      warnings.push(
        `Tier ${rule.tierKey} filled ${current}/${target} schools (${target - current} shortfall due to eligibility/caps).`,
      );
    }
  }

  // Phase 3: Fill remaining schools via T7 Weighted Optimiser
  const unassignedSchools: UnassignedSchoolReason[] = [];
  for (const sch of remainingSchools) {
    if (assignedSchoolIds.has(sch.id)) continue;
    let attempt = tryAssignSchool(sch, null, false);
    if (!attempt.ok) {
      // Second pass allowing wider travel radius within island (still enforcing all hard caps/conflicts/repeats)
      attempt = tryAssignSchool(sch, null, true);
    }
    if (attempt.ok) {
      commitSupervision(attempt.supervision);
    } else {
      unassignedSchools.push({
        schoolId: sch.id,
        schoolName: sch.name,
        districtName: sch.districtName,
        reason: attempt.reason,
      });
    }
  }

  // Phase 4: Local search pass — improve monthly spread by moving unlocked visits from peak months to lighter months
  const unlocked = results.filter((s) => !s.locked && !s.isRevisitForced);
  for (let pass = 0; pass < Math.min(40, unlocked.length); pass++) {
    const sup = unlocked[pass];
    const curMonth = sup.plannedDate.slice(0, 7);
    const curLoad = monthLoadCounts.get(curMonth) ?? 0;

    // Find a lighter month date
    const lighterDate = availableDates.find((d) => {
      const m = d.slice(0, 7);
      return (monthLoadCounts.get(m) ?? 0) + 2 < curLoad;
    });
    if (!lighterDate) continue;

    const sch = schools.find((s) => s.id === sup.schoolId);
    if (!sch) continue;

    const canAllMove = sup.officials.every((off) => {
      const emp = employees.find((e) => e.id === off.employeeId);
      if (!emp) return false;
      return checkOfficialHardConstraints({
        emp,
        school: sch,
        dateStr: lighterDate,
        settings,
        historyBySchool,
        monthlyCounts: monthlyCounts.get(emp.id)!,
        yearlyCount: yearlyCounts.get(emp.id) ?? 0,
        datesBusy: busyDates.get(emp.id)!,
      }).valid;
    });

    if (canAllMove) {
      monthLoadCounts.set(curMonth, curLoad - 1);
      const newMonth = lighterDate.slice(0, 7);
      monthLoadCounts.set(newMonth, (monthLoadCounts.get(newMonth) ?? 0) + 1);
      for (const off of sup.officials) {
        const mc = monthlyCounts.get(off.employeeId);
        if (mc) {
          mc.set(curMonth, Math.max(0, (mc.get(curMonth) ?? 1) - 1));
          mc.set(newMonth, (mc.get(newMonth) ?? 0) + 1);
        }
        busyDates.get(off.employeeId)?.delete(sup.plannedDate);
        busyDates.get(off.employeeId)?.add(lighterDate);
      }
      sup.plannedDate = lighterDate;
      sup.endDate = lighterDate;
    }
  }

  // Compute summary metrics
  const totalScore = Math.round(results.reduce((s, r) => s + r.objectiveScore, 0));
  const avgTravelKm =
    results.length > 0
      ? Math.round(results.reduce((s, r) => s + r.estimatedTravelKm, 0) / results.length)
      : 0;

  const activeCounts = activeEmployees.map((e) => yearlyCounts.get(e.id) ?? 0);
  const meanLoad = activeCounts.reduce((a, b) => a + b, 0) / Math.max(1, activeCounts.length);
  const variance =
    activeCounts.reduce((a, b) => a + (b - meanLoad) ** 2, 0) / Math.max(1, activeCounts.length);
  const workloadStdDev = Math.round(Math.sqrt(variance) * 100) / 100;

  return {
    supervisions: results.sort((a, b) => a.plannedDate.localeCompare(b.plannedDate)),
    unassignedSchools,
    tierCounts,
    tierTargets,
    objectiveBreakdown: {
      totalScore,
      avgTravelKm,
      workloadStdDev,
      coveragePct: schools.length > 0 ? Math.round((results.length / schools.length) * 1000) / 10 : 0,
      forcedRevisitsScheduled: results.filter((s) => s.isRevisitForced).length,
      rolloversScheduled: results.filter((s) => Boolean(s.rolledOverFromPlanId)).length,
      durationMs: Math.round(performance.now() - t0),
    },
    warnings,
    seed: input.seed,
  };
}

/**
 * Suggests valid substitute officials when an assigned official declines a visit (PRD Section 10.1).
 */
export function suggestSubstitutes(params: {
  school: School;
  dateStr: string;
  excludeEmployeeIds: string[];
  employees: Employee[];
  history: SupervisionHistoryRecord[];
  currentSupervisions: Supervision[];
  settings: GlobalSettings;
}): Array<{ employee: Employee; tier: TierKey; travelKm: number; districtName: string }> {
  const { school, dateStr, excludeEmployeeIds, employees, history, currentSupervisions, settings } = params;
  const historyBySchool = new Map<string, SupervisionHistoryRecord[]>();
  for (const h of history) {
    const arr = historyBySchool.get(h.schoolId) ?? [];
    arr.push(h);
    historyBySchool.set(h.schoolId, arr);
  }

  const mKey = dateStr.slice(0, 7);
  const candidates: Array<{ employee: Employee; tier: TierKey; travelKm: number; districtName: string }> = [];

  for (const emp of employees) {
    if (emp.status !== 'active' || excludeEmployeeIds.includes(emp.id)) continue;

    const empVisits = currentSupervisions.filter((s) =>
      s.officials.some((o) => o.employeeId === emp.id),
    );
    const mc = new Map<string, number>();
    const busy = new Set<string>();
    for (const v of empVisits) {
      const vm = v.plannedDate.slice(0, 7);
      mc.set(vm, (mc.get(vm) ?? 0) + 1);
      busy.add(v.plannedDate);
    }

    const chk = checkOfficialHardConstraints({
      emp,
      school,
      dateStr,
      settings: { ...settings, maxTravelKmPerDay: 450 },
      historyBySchool,
      monthlyCounts: mc,
      yearlyCount: empVisits.length,
      datesBusy: busy,
    });
    if (!chk.valid) continue;

    // Prefer lighter monthly load
    if ((mc.get(mKey) ?? 0) >= emp.maxVisitsPerMonth) continue;

    candidates.push({
      employee: emp,
      tier: classifyOfficialSchoolTier(emp, school),
      travelKm: estimateOfficialTravelKm(emp, school),
      districtName: DISTRICT_MAP.get(emp.permanentDistrictId)?.name ?? '',
    });
  }

  return candidates.sort((a, b) => a.travelKm - b.travelKm).slice(0, 8);
}
