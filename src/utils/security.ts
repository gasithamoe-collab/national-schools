import type { Employee, School, Supervision } from '../types/domain';

/**
 * Neutralizes Spreadsheet/CSV Formula Injection (OWASP CSV Injection / CWE-1236).
 * Prefixes any string starting with =, +, -, @, tab, or CR with an apostrophe.
 */
export function sanitizeSpreadsheetCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Escapes ICS text fields per RFC 5545 and strips CR/LF injection vectors.
 */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Validates uploaded spreadsheet files (size cap + extension allowlist) to prevent DoS / Zip bombs.
 */
export function validateImportFile(file: File, maxBytes = 5 * 1024 * 1024): { ok: boolean; error?: string } {
  const allowedExt = /\.(xlsx|csv)$/i;
  if (!allowedExt.test(file.name)) {
    return { ok: false, error: 'Unsupported file type. Only .xlsx and .csv files are permitted.' };
  }
  if (file.size <= 0) {
    return { ok: false, error: 'File is empty.' };
  }
  if (file.size > maxBytes) {
    return { ok: false, error: `File exceeds maximum allowed size (${Math.round(maxBytes / 1024 / 1024)} MB).` };
  }
  return { ok: true };
}

/**
 * Validates email format cleanly without catastrophic backtracking (ReDoS-safe).
 */
export function isValidOfficialEmail(email: string): boolean {
  if (email.length > 254) return false;
  return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email.trim());
}

/**
 * Strips all Personal Identifiers before sending context to external LLM / AI assistant (PRD Sec 12 & PDPA).
 */
export function buildAnonymisedAiContext(params: {
  schools: School[];
  employees: Employee[];
  supervisions: Supervision[];
  redSchoolsCount: number;
  amberSchoolsCount: number;
  greenSchoolsCount: number;
  openFollowUpsCount: number;
  overdueFollowUpsCount: number;
}) {
  const byProvince: Record<string, { totalSchools: number; plannedVisits: number }> = {};
  for (const s of params.schools) {
    if (!byProvince[s.provinceName]) {
      byProvince[s.provinceName] = { totalSchools: 0, plannedVisits: 0 };
    }
    byProvince[s.provinceName].totalSchools++;
  }
  const schoolMap = new Map(params.schools.map((s) => [s.id, s]));
  for (const sup of params.supervisions) {
    const sch = schoolMap.get(sup.schoolId);
    if (sch && byProvince[sch.provinceName]) {
      byProvince[sch.provinceName].plannedVisits++;
    }
  }

  const tierBreakdown: Record<string, number> = {};
  for (const sup of params.supervisions) {
    tierBreakdown[sup.tier] = (tierBreakdown[sup.tier] ?? 0) + 1;
  }

  const overloadedOfficialRefs = params.employees
    .map((e, i) => {
      const assigned = params.supervisions.filter((s) =>
        s.officials.some((o) => o.employeeId === e.id),
      ).length;
      return {
        anonRef: `OFF-${String(i + 1).padStart(3, '0')}`,
        districtId: e.permanentDistrictId,
        assigned,
        cap: e.maxVisitsPerYear,
      };
    })
    .filter((x) => x.assigned >= x.cap * 0.7);

  return {
    pdpaNotice: 'STRICTLY ANONYMISED: No names, addresses, emails, or phone numbers included.',
    totalSchools: params.schools.length,
    totalPlannedVisits: params.supervisions.length,
    schoolTrafficLights: {
      green: params.greenSchoolsCount,
      amber: params.amberSchoolsCount,
      red: params.redSchoolsCount,
    },
    followUps: {
      open: params.openFollowUpsCount,
      overdue: params.overdueFollowUpsCount,
    },
    byProvince,
    tierBreakdown,
    highWorkloadRefs: overloadedOfficialRefs,
  };
}
