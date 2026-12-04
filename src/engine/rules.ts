import { DISTRICT_ADJACENCY, DISTRICT_MAP, PROVINCE_ADJACENCY } from '../data/geography';
import type {
  Employee,
  FollowUpAction,
  GlobalSettings,
  School,
  SchoolStatusSummary,
  Supervision,
  SupervisionHistoryRecord,
  TierKey,
  TierPreviewRow,
  TierRuleConfig,
  TrafficLight,
} from '../types/domain';

export const DEFAULT_TIER_RULES: TierRuleConfig[] = [
  {
    id: 'tier-1',
    tierKey: 'T1',
    label: 'Tier 1 — Permanent District',
    description: "School's district equals official's permanent residence district",
    percentage: 10,
    basis: 'TOTAL',
    minPerScope: 1,
    enabled: true,
    sortOrder: 1,
  },
  {
    id: 'tier-2',
    tierKey: 'T2',
    label: 'Tier 2 — Temporary District',
    description: "School's district equals official's temporary residence district",
    percentage: 10,
    basis: 'TOTAL',
    minPerScope: 1,
    enabled: true,
    sortOrder: 2,
  },
  {
    id: 'tier-3',
    tierKey: 'T3',
    label: 'Tier 3 — Adjacent to Permanent',
    description: 'School in a district adjacent to permanent residence district',
    percentage: 10,
    basis: 'TOTAL',
    minPerScope: 1,
    enabled: true,
    sortOrder: 3,
  },
  {
    id: 'tier-4',
    tierKey: 'T4',
    label: 'Tier 4 — Adjacent to Temporary',
    description: 'School in a district adjacent to temporary residence district',
    percentage: 10,
    basis: 'TOTAL',
    minPerScope: 1,
    enabled: true,
    sortOrder: 4,
  },
  {
    id: 'tier-5',
    tierKey: 'T5',
    label: 'Tier 5 — Same Province',
    description: 'School in same province as official (excluding T1–T4)',
    percentage: 10,
    basis: 'TOTAL',
    minPerScope: 1,
    enabled: true,
    sortOrder: 5,
  },
  {
    id: 'tier-6',
    tierKey: 'T6',
    label: 'Tier 6 — Adjacent Province',
    description: 'School in an adjacent province (excluding T1–T5)',
    percentage: 10,
    basis: 'TOTAL',
    minPerScope: 1,
    enabled: true,
    sortOrder: 6,
  },
  {
    id: 'tier-7',
    tierKey: 'T7',
    label: 'Tier 7 — Fully Optimised Pool',
    description: 'All remaining schools assigned by weighted multi-objective optimiser',
    percentage: 40,
    basis: 'TOTAL',
    minPerScope: 0,
    enabled: true,
    sortOrder: 7,
  },
];

export const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = {
  teamSizeMin: 2,
  teamSizeMax: 3,
  visitsPerDay: 1,
  maxTravelKmPerDay: 180,
  repeatSchoolBlockYears: 3,
  blackoutDates: [
    {
      id: 'blk-1',
      label: 'Sinhala & Tamil New Year Vacation',
      category: 'school_vacation',
      startDate: '2027-04-08',
      endDate: '2027-04-20',
    },
    {
      id: 'blk-2',
      label: 'G.C.E. A/L Examination Window (Placeholder)',
      category: 'exam',
      startDate: '2027-08-04',
      endDate: '2027-08-29',
    },
    {
      id: 'blk-3',
      label: 'G.C.E. O/L Examination Window (Placeholder)',
      category: 'exam',
      startDate: '2027-05-10',
      endDate: '2027-05-22',
    },
    {
      id: 'blk-4',
      label: 'Grade 5 Scholarship Exam (Placeholder)',
      category: 'exam',
      startDate: '2027-09-12',
      endDate: '2027-09-14',
    },
    {
      id: 'blk-5',
      label: 'Vesak Full Moon Poya Holiday',
      category: 'poya',
      startDate: '2027-05-20',
      endDate: '2027-05-21',
    },
    {
      id: 'blk-6',
      label: 'Independence Day',
      category: 'public_holiday',
      startDate: '2027-02-04',
      endDate: '2027-02-04',
    },
  ],
  trafficLightThresholds: {
    greenMonths: 12,
    amberMonths: 24,
    officialAmberPct: 70,
    officialRedPct: 100,
  },
  weights: {
    travel: 0.25,
    workload: 0.25,
    recency: 0.25,
    ratingFollowup: 0.15,
    rotationSpread: 0.10,
  },
  publicShowOfficialNames: false,
};

/**
 * Classifies the relationship tier (T1..T7) between an official and a school (PRD Section 5.1).
 * Checks permanent and temporary residence districts strictly in priority order T1 -> T7.
 */
export function classifyOfficialSchoolTier(official: Employee, school: School): TierKey {
  const permDist = official.permanentDistrictId;
  const tempDist = official.temporaryDistrictId ?? null;
  const permProv = DISTRICT_MAP.get(permDist)?.provinceId;
  const tempProv = tempDist ? DISTRICT_MAP.get(tempDist)?.provinceId : undefined;

  // T1: School's district = official's permanent residence district
  if (school.districtId === permDist) return 'T1';

  // T2: School's district = official's temporary residence district
  if (tempDist && school.districtId === tempDist) return 'T2';

  // T3: School in a district adjacent to permanent residence district
  if (DISTRICT_ADJACENCY[permDist]?.has(school.districtId)) return 'T3';

  // T4: School in a district adjacent to temporary residence district
  if (tempDist && DISTRICT_ADJACENCY[tempDist]?.has(school.districtId)) return 'T4';

  // T5: School in the same province as official (excluding T1-T4)
  if (
    (permProv && school.provinceId === permProv) ||
    (tempProv && school.provinceId === tempProv)
  ) {
    return 'T5';
  }

  // T6: School in an adjacent province (excluding T1-T5)
  if (
    (permProv && PROVINCE_ADJACENCY[permProv]?.has(school.provinceId)) ||
    (tempProv && PROVINCE_ADJACENCY[tempProv]?.has(school.provinceId))
  ) {
    return 'T6';
  }

  // T7: All remaining schools
  return 'T7';
}

/**
 * Largest-remainder (Hamilton) method so tier quotas sum to exact school count (PRD Section 5.2).
 */
export function computeLargestRemainderQuotas(
  totalSchools: number,
  rules: TierRuleConfig[],
  schools: School[],
): Record<TierKey, number> {
  const ordered = [...rules].sort((a, b) => a.sortOrder - b.sortOrder);
  const rawTargets: Array<{ tierKey: TierKey; exact: number }> = [];

  // Count distinct scopes for DISTRICT / PROVINCE basis
  const districtCounts = new Map<string, number>();
  const provinceCounts = new Map<string, number>();
  for (const s of schools) {
    districtCounts.set(s.districtId, (districtCounts.get(s.districtId) ?? 0) + 1);
    provinceCounts.set(s.provinceId, (provinceCounts.get(s.provinceId) ?? 0) + 1);
  }

  let allocatedFirstSix = 0;
  for (const r of ordered) {
    if (!r.enabled || r.tierKey === 'T7') continue;

    let raw = 0;
    if (r.basis === 'TOTAL') {
      raw = (r.percentage / 100) * totalSchools;
    } else if (r.basis === 'DISTRICT') {
      for (const cnt of districtCounts.values()) {
        raw += Math.max(r.minPerScope, (r.percentage / 100) * cnt);
      }
    } else if (r.basis === 'PROVINCE') {
      for (const cnt of provinceCounts.values()) {
        raw += Math.max(r.minPerScope, (r.percentage / 100) * cnt);
      }
    }
    rawTargets.push({ tierKey: r.tierKey, exact: raw });
    allocatedFirstSix += raw;
  }

  // T7 absorbs remainder unless T1-T6 exceed totalSchools
  const t7Rule = ordered.find((r) => r.tierKey === 'T7');
  const t7Exact = t7Rule?.enabled ? Math.max(0, totalSchools - allocatedFirstSix) : 0;
  rawTargets.push({ tierKey: 'T7', exact: t7Exact });

  // Scale down proportionally if sum exceeds totalSchools
  const totalRaw = rawTargets.reduce((sum, x) => sum + x.exact, 0);
  const scale = totalRaw > 0 ? totalSchools / totalRaw : 1;

  const floored = rawTargets.map((item) => {
    const scaled = item.exact * scale;
    const floorVal = Math.floor(scaled);
    return {
      tierKey: item.tierKey,
      floorVal,
      remainder: scaled - floorVal,
    };
  });

  let remainderUnits = totalSchools - floored.reduce((s, x) => s + x.floorVal, 0);
  const byRemainder = [...floored].sort((a, b) => b.remainder - a.remainder);

  const result: Record<TierKey, number> = {
    T1: 0,
    T2: 0,
    T3: 0,
    T4: 0,
    T5: 0,
    T6: 0,
    T7: 0,
  };
  for (const item of floored) {
    result[item.tierKey] = item.floorVal;
  }
  for (let i = 0; i < remainderUnits && i < byRemainder.length; i++) {
    result[byRemainder[i].tierKey] += 1;
  }
  return result;
}

export function monthsBetween(earlierIso: string, laterIso: string): number {
  const d1 = new Date(earlierIso);
  const d2 = new Date(laterIso);
  return (d2.getFullYear() - d1.getFullYear()) * 12 + (d2.getMonth() - d1.getMonth());
}

export function computeSchoolStatusSummary(
  school: School,
  history: SupervisionHistoryRecord[],
  followUps: FollowUpAction[],
  currentPlanSupervisions: Supervision[],
  thresholds: GlobalSettings['trafficLightThresholds'],
  referenceDateIso: string,
): SchoolStatusSummary {
  const schoolHist = history
    .filter((h) => h.schoolId === school.id)
    .sort((a, b) => b.visitDate.localeCompare(a.visitDate));

  const latest = schoolHist[0] ?? null;
  const fiveYearsAgo = new Date(referenceDateIso);
  fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
  const fiveYStr = fiveYearsAgo.toISOString().slice(0, 10);

  const timesSupervised5y = schoolHist.filter((h) => h.visitDate >= fiveYStr).length;
  const schoolFollowUps = followUps.filter((f) => f.schoolId === school.id && f.status !== 'done');
  const overdueFollowUps = schoolFollowUps.filter(
    (f) => f.status === 'overdue' || f.dueDate < referenceDateIso,
  ).length;
  const hasOpenRevisit = schoolFollowUps.some((f) => f.type === 'revisit');
  const plannedInCurrentPlan = currentPlanSupervisions.some(
    (s) => s.schoolId === school.id && s.outcome !== 'cancelled',
  );

  const reasons: string[] = [];
  let light: TrafficLight = 'green';

  const monthsSince = latest ? monthsBetween(latest.visitDate, referenceDateIso) : Infinity;

  if (!latest || monthsSince > thresholds.amberMonths) {
    light = 'red';
    reasons.push(latest ? `Last supervised ${monthsSince} months ago (> ${thresholds.amberMonths}m)` : 'Never supervised');
  } else if (monthsSince > thresholds.greenMonths) {
    light = 'amber';
    reasons.push(`Last supervised ${monthsSince} months ago (${thresholds.greenMonths}–${thresholds.amberMonths}m)`);
  }

  if (latest?.rating === 'red') {
    light = 'red';
    reasons.push('Last rating was RED');
  } else if (latest?.rating === 'amber' && light === 'green') {
    light = 'amber';
    reasons.push('Last rating was AMBER');
  }

  if (overdueFollowUps > 0) {
    light = 'red';
    reasons.push(`${overdueFollowUps} overdue follow-up action(s)`);
  } else if (schoolFollowUps.length > 0 && light === 'green') {
    light = 'amber';
    reasons.push(`${schoolFollowUps.length} open follow-up action(s)`);
  }

  if (!plannedInCurrentPlan) {
    if (light !== 'red') {
      // Per PRD Sec 7: not yet assigned in current plan period raises RED alert when plan active
      if (currentPlanSupervisions.length > 0) {
        light = 'red';
        reasons.push('Not assigned in current plan');
      }
    }
  }

  if (reasons.length === 0) {
    reasons.push('Within 12-month cycle, last rating GREEN, no open actions');
  }

  let nextDueSuggestion: string | null = null;
  if (latest) {
    const addMonths = latest.rating === 'red' ? 6 : latest.rating === 'amber' ? 12 : 24;
    const due = new Date(latest.visitDate);
    due.setMonth(due.getMonth() + addMonths);
    nextDueSuggestion = due.toISOString().slice(0, 10);
  } else {
    nextDueSuggestion = referenceDateIso;
  }

  return {
    schoolId: school.id,
    lastSupervised: latest?.visitDate ?? null,
    timesSupervised5y,
    plannedInCurrentPlan,
    lastRating: latest?.rating ?? null,
    openFollowUps: schoolFollowUps.length,
    overdueFollowUps,
    hasOpenRevisit,
    trafficLight: light,
    reasons,
    nextDueSuggestion,
  };
}

export function computeOfficialWorkloadLight(
  plannedPlusActiveVisits: number,
  annualCap: number,
  thresholds: GlobalSettings['trafficLightThresholds'],
): { light: TrafficLight; pct: number } {
  const pct = annualCap > 0 ? Math.round((plannedPlusActiveVisits / annualCap) * 100) : 100;
  if (pct >= thresholds.officialRedPct) return { light: 'red', pct };
  if (pct >= thresholds.officialAmberPct) return { light: 'amber', pct };
  return { light: 'green', pct };
}

export function isBlackoutDate(dateStr: string, blackouts: GlobalSettings['blackoutDates']): string | null {
  const d = new Date(`${dateStr}T00:00:00Z`);
  const day = d.getUTCDay();
  if (day === 0 || day === 6) return 'Weekend';
  for (const b of blackouts) {
    if (dateStr >= b.startDate && dateStr <= b.endDate) {
      return b.label;
    }
  }
  return null;
}

/**
 * Generates Live Quota Preview with history breakdown per tier (PRD Section 5.2).
 */
export function computeQuotaPreview(
  schools: School[],
  employees: Employee[],
  rules: TierRuleConfig[],
  history: SupervisionHistoryRecord[],
  referenceDateIso: string,
): { rows: TierPreviewRow[]; officialsMissingTempDistrict: number } {
  const activeEmployees = employees.filter((e) => e.status === 'active');
  const officialsMissingTempDistrict = activeEmployees.filter((e) => !e.temporaryDistrictId).length;
  const targets = computeLargestRemainderQuotas(schools.length, rules, schools);

  const latestHistoryMap = new Map<string, string>();
  for (const h of history) {
    const prev = latestHistoryMap.get(h.schoolId);
    if (!prev || h.visitDate > prev) {
      latestHistoryMap.set(h.schoolId, h.visitDate);
    }
  }

  // For each school, find the earliest enabled tier any active official can satisfy
  const tierEligibleSchools: Record<TierKey, School[]> = {
    T1: [],
    T2: [],
    T3: [],
    T4: [],
    T5: [],
    T6: [],
    T7: [],
  };

  for (const school of schools) {
    const matchedTiers = new Set<TierKey>();
    for (const emp of activeEmployees) {
      if (emp.workStationSchoolId === school.id) continue;
      if (emp.pastStationSchoolIds.includes(school.id)) continue;
      if (emp.conflictSchoolIds.includes(school.id)) continue;
      matchedTiers.add(classifyOfficialSchoolTier(emp, school));
    }
    for (const tk of ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as TierKey[]) {
      if (matchedTiers.has(tk)) {
        tierEligibleSchools[tk].push(school);
      }
    }
  }

  const ordered = [...rules].sort((a, b) => a.sortOrder - b.sortOrder);
  const rows: TierPreviewRow[] = ordered.map((rule) => {
    const candidates = rule.enabled ? tierEligibleSchools[rule.tierKey] : [];
    const target = rule.enabled ? targets[rule.tierKey] : 0;
    const shortfall = Math.max(0, target - candidates.length);

    let within1y = 0;
    let between1y2y = 0;
    let over3y = 0;
    let never = 0;
    for (const sch of candidates) {
      const last = latestHistoryMap.get(sch.id);
      if (!last) {
        never++;
      } else {
        const m = monthsBetween(last, referenceDateIso);
        if (m <= 12) within1y++;
        else if (m <= 24) between1y2y++;
        else over3y++;
      }
    }

    let warning: string | undefined;
    if (rule.enabled && shortfall > 0) {
      warning = `Shortfall of ${shortfall} school(s): only ${candidates.length} candidate(s) qualify.`;
    } else if ((rule.tierKey === 'T2' || rule.tierKey === 'T4') && officialsMissingTempDistrict > 0) {
      warning = `${officialsMissingTempDistrict} official(s) have no temporary district (skipped for ${rule.tierKey}).`;
    }

    return {
      tierKey: rule.tierKey,
      label: rule.label,
      basis: rule.basis,
      percentage: rule.percentage,
      targetedCount: target,
      availableCandidates: candidates.length,
      shortfall,
      warning,
      historyBreakdown: { within1y, between1y2y, over3y, never },
    };
  });

  return { rows, officialsMissingTempDistrict };
}
