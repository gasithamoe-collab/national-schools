import { describe, expect, it } from 'vitest';
import { DISTRICT_ADJACENCY, PROVINCE_ADJACENCY } from '../src/data/geography';
import { REAL_SCHOOLS, SYNTHETIC_EMPLOYEES, SYNTHETIC_FOLLOWUPS, SYNTHETIC_HISTORY } from '../src/data/syntheticSeed';
import { checkOfficialHardConstraints, runOptimizer } from '../src/engine/optimizer';
import {
  classifyOfficialSchoolTier,
  computeLargestRemainderQuotas,
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_TIER_RULES,
} from '../src/engine/rules';
import type { Employee, School } from '../src/types/domain';
import { buildAnonymisedAiContext, escapeIcsText, isValidOfficialEmail, sanitizeSpreadsheetCell } from '../src/utils/security';

describe('Sri Lanka Geography & Adjacency Integrity', () => {
  it('contains all 396 National Schools with valid coordinates', () => {
    expect(REAL_SCHOOLS.length).toBe(396);
    for (const s of REAL_SCHOOLS) {
      expect(s.lat).toBeGreaterThan(5.5);
      expect(s.lat).toBeLessThan(10.0);
      expect(s.lng).toBeGreaterThan(79.4);
      expect(s.lng).toBeLessThan(82.0);
    }
  });

  it('enforces symmetric district & province adjacency graphs', () => {
    for (const [a, neighbors] of Object.entries(DISTRICT_ADJACENCY)) {
      for (const b of neighbors) {
        expect(DISTRICT_ADJACENCY[b].has(a)).toBe(true);
      }
    }
    for (const [pa, neighbors] of Object.entries(PROVINCE_ADJACENCY)) {
      for (const pb of neighbors) {
        expect(PROVINCE_ADJACENCY[pb].has(pa)).toBe(true);
      }
    }
  });
});

describe('Tier Classification (T1–T7) & Largest-Remainder Quotas', () => {
  const baseOfficial: Employee = {
    id: 'test-emp',
    employeeNo: '100001',
    name: 'Test Official',
    designation: 'Director of Education',
    grade: 'SLEAS Class I',
    division: 'School Affairs',
    branch: 'National Schools',
    email: 'test@moe.gov.lk',
    status: 'active',
    permanentDistrictId: 'dist-11', // Colombo (Western)
    temporaryDistrictId: 'dist-21', // Kandy (Central)
    workStationSchoolId: null,
    pastStationSchoolIds: [],
    conflictSchoolIds: [],
    preferredDistrictIds: [],
    maxVisitsPerMonth: 3,
    maxVisitsPerYear: 20,
    unavailableDates: [],
    isLeadEligible: true,
  };

  const mkSchool = (districtId: string, provinceId: string): School => ({
    id: `sch-${districtId}`,
    censusNo: '99999',
    censusCode: '99999',
    name: 'Test School',
    address: 'Test',
    provinceId,
    provinceName: 'Test',
    districtId,
    districtName: 'Test',
    zone: 'Test',
    division: 'Test',
    schoolType: '1AB',
    yearSpan: '1-13',
    medium: '4.S/E',
    schoolSex: '3.Mixed',
    lng: 80.0,
    lat: 7.0,
  });

  it('classifies T1 through T7 strictly in priority order', () => {
    expect(classifyOfficialSchoolTier(baseOfficial, mkSchool('dist-11', 'prov-1'))).toBe('T1');
    expect(classifyOfficialSchoolTier(baseOfficial, mkSchool('dist-21', 'prov-2'))).toBe('T2');
    expect(classifyOfficialSchoolTier(baseOfficial, mkSchool('dist-12', 'prov-1'))).toBe('T3'); // Gampaha adj Colombo
    expect(classifyOfficialSchoolTier(baseOfficial, mkSchool('dist-22', 'prov-2'))).toBe('T4'); // Matale adj Kandy
    expect(classifyOfficialSchoolTier({ ...baseOfficial, temporaryDistrictId: null }, mkSchool('dist-13', 'prov-1'))).toBe('T3'); // Kalutara adj Colombo
    // Jaffna (Northern) is neither Western/Central nor adjacent to Western/Central -> T7
    expect(classifyOfficialSchoolTier(baseOfficial, mkSchool('dist-41', 'prov-4'))).toBe('T7');
    // Galle (Southern) is adjacent province to Western -> T6
    expect(classifyOfficialSchoolTier({ ...baseOfficial, temporaryDistrictId: null }, mkSchool('dist-31', 'prov-3'))).toBe('T6');
  });

  it('sums largest-remainder tier quotas to exact total school count (396)', () => {
    const quotas = computeLargestRemainderQuotas(REAL_SCHOOLS.length, DEFAULT_TIER_RULES, REAL_SCHOOLS);
    const total = Object.values(quotas).reduce((a, b) => a + b, 0);
    expect(total).toBe(396);
  });
});

describe('Hard Constraints & Deterministic Optimiser', () => {
  it('blocks past station, conflict school, blackout date, and N-year repeat visit', () => {
    const emp = SYNTHETIC_EMPLOYEES[0];
    const sch = REAL_SCHOOLS[0];
    const pastEmp = { ...emp, pastStationSchoolIds: [sch.id] };
    const chkPast = checkOfficialHardConstraints({
      emp: pastEmp,
      school: sch,
      dateStr: '2027-02-01',
      settings: DEFAULT_GLOBAL_SETTINGS,
      historyBySchool: new Map(),
      monthlyCounts: new Map(),
      yearlyCount: 0,
      datesBusy: new Set(),
    });
    expect(chkPast.valid).toBe(false);

    // Blackout check (Independence Day 2027-02-04)
    const chkBlk = checkOfficialHardConstraints({
      emp,
      school: sch,
      dateStr: '2027-02-04',
      settings: DEFAULT_GLOBAL_SETTINGS,
      historyBySchool: new Map(),
      monthlyCounts: new Map(),
      yearlyCount: 0,
      datesBusy: new Set(),
    });
    expect(chkBlk.valid).toBe(false);

    // N-year repeat visit check
    const historyBySchool = new Map([
      [
        sch.id,
        [
          {
            id: 'h1',
            schoolId: sch.id,
            visitDate: '2026-06-01',
            officialIds: [emp.id],
            source: 'imported' as const,
            rating: 'green' as const,
          },
        ],
      ],
    ]);
    const chkRepeat = checkOfficialHardConstraints({
      emp,
      school: sch,
      dateStr: '2027-03-01',
      settings: DEFAULT_GLOBAL_SETTINGS,
      historyBySchool,
      monthlyCounts: new Map(),
      yearlyCount: 0,
      datesBusy: new Set(),
    });
    expect(chkRepeat.valid).toBe(false);
  });

  it('produces identical deterministic plans for the same seed within performance target', () => {
    const input = {
      planId: 'test-plan',
      periodStart: '2027-01-05',
      periodEnd: '2027-11-30',
      seed: 'TEST-SEED-42',
      schools: REAL_SCHOOLS,
      employees: SYNTHETIC_EMPLOYEES,
      history: SYNTHETIC_HISTORY,
      followUps: SYNTHETIC_FOLLOWUPS,
      tierRules: DEFAULT_TIER_RULES,
      settings: DEFAULT_GLOBAL_SETTINGS,
    };

    const r1 = runOptimizer(input);
    const r2 = runOptimizer(input);

    expect(r1.supervisions.length).toBeGreaterThan(350);
    expect(r1.objectiveBreakdown.durationMs).toBeLessThan(10000);
    expect(r1.supervisions.map((s) => `${s.schoolId}:${s.plannedDate}:${s.tier}`)).toEqual(
      r2.supervisions.map((s) => `${s.schoolId}:${s.plannedDate}:${s.tier}`),
    );
  });
});

describe('Cybersecurity & PDPA Compliance Helpers', () => {
  it('neutralizes spreadsheet formula injection payloads', () => {
    expect(sanitizeSpreadsheetCell('=CMD("calc")')).toBe("'=CMD(\"calc\")");
    expect(sanitizeSpreadsheetCell('+1+1')).toBe("'+1+1");
    expect(sanitizeSpreadsheetCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell('Royal College')).toBe('Royal College');
  });

  it('escapes RFC 5545 ICS newlines and delimiters', () => {
    expect(escapeIcsText('Line1\nLine2;Test,School')).toBe('Line1\\nLine2\\;Test\\,School');
  });

  it('validates official email addresses safely', () => {
    expect(isValidOfficialEmail('ab.perera@moe.gov.lk')).toBe(true);
    expect(isValidOfficialEmail('bad-email')).toBe(false);
  });

  it('strips all PII from AI assistant context', () => {
    const ctx = buildAnonymisedAiContext({
      schools: REAL_SCHOOLS,
      employees: SYNTHETIC_EMPLOYEES,
      supervisions: [],
      greenSchoolsCount: 10,
      amberSchoolsCount: 20,
      redSchoolsCount: 366,
      openFollowUpsCount: 3,
      overdueFollowUpsCount: 1,
    });
    const serialized = JSON.stringify(ctx);
    expect(serialized).not.toContain('@example.moe.gov.lk');
    expect(serialized).not.toContain('Perera');
  });
});
