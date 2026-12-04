import ExcelJS from 'exceljs';
import { resolveDistrictByName } from '../data/geography';
import type { Employee, School, SupervisionHistoryRecord, TrafficLight } from '../types/domain';
import { isValidOfficialEmail, validateImportFile } from './security';

export interface EmployeeImportPreviewRow {
  rowNum: number;
  employeeNo: string;
  name: string;
  designation: string;
  grade: string;
  division: string;
  branch: string;
  subUnit: string | null;
  email: string;
  permanentDistrictName: string;
  permanentDistrictId: string | null;
  temporaryDistrictName: string;
  temporaryDistrictId: string | null;
  pastStationsRaw: string;
  preferredDistrictsRaw: string;
  errors: string[];
  isDuplicate: boolean;
}

export interface HistoryImportPreviewRow {
  rowNum: number;
  censusNo: string;
  schoolId: string | null;
  schoolName: string;
  visitDate: string;
  officialRefs: string[];
  officialIds: string[];
  rating: TrafficLight;
  notes: string;
  errors: string[];
}

function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell !== '')) rows.push(row);
  }
  return rows;
}

/**
 * Parses Bridge_of_Trust_Employee_Template (.xlsx or .csv) with PDPA district-only minimisation.
 * Street address columns are read only for validation feedback and NEVER persisted into Employee objects.
 */
export async function parseEmployeeImportFile(
  file: File,
  existingEmployees: Employee[],
  schools: School[],
): Promise<{ rows: EmployeeImportPreviewRow[]; fileError?: string }> {
  const check = validateImportFile(file);
  if (!check.ok) return { rows: [], fileError: check.error };

  let rawRows: string[][] = [];
  if (file.name.toLowerCase().endsWith('.csv')) {
    const text = await file.text();
    rawRows = parseCsvLines(text);
  } else {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const ws = wb.getWorksheet('Employee_Data') ?? wb.worksheets[0];
    if (!ws) return { rows: [], fileError: 'No worksheet found in Excel file.' };
    ws.eachRow((row) => {
      const vals: string[] = [];
      for (let c = 1; c <= 17; c++) {
        const cellVal = row.getCell(c).value;
        vals.push(cellVal === null || cellVal === undefined ? '' : String(cellVal).trim());
      }
      if (vals.some((v) => v !== '')) rawRows.push(vals);
    });
  }

  const existingByEmpNo = new Set(existingEmployees.map((e) => e.employeeNo));
  const existingByEmail = new Set(existingEmployees.map((e) => e.email.toLowerCase()));
  const seenEmpNos = new Set<string>();
  const schoolByName = new Map(schools.map((s) => [s.name.toLowerCase(), s.id]));
  const schoolByCensus = new Map(schools.map((s) => [s.censusNo, s.id]));

  const preview: EmployeeImportPreviewRow[] = [];
  const startIdx = rawRows[0]?.[0]?.toLowerCase().includes('employee') ? 1 : 0;

  for (let i = startIdx; i < rawRows.length; i++) {
    const r = rawRows[i];
    const employeeNo = r[0] ?? '';
    const name = r[1] ?? '';
    const designation = r[2] ?? '';
    const grade = r[3] ?? '';
    const division = r[4] ?? '';
    const branch = r[5] ?? '';
    const subUnit = r[6] ? r[6] : null;
    const email = r[7] ?? '';
    // r[8] mobile, r[10] perm address, r[13] temp address -> NOT persisted for PDPA minimisation!
    const pastStationsRaw = r[9] ?? '';
    const permDistName = r[11] ?? '';
    const tempDistName = r[14] ?? '';
    const preferredRaw = r[16] ?? '';

    if (!employeeNo && !name && !email) continue;

    const errors: string[] = [];
    if (!employeeNo) errors.push('Missing Employee No');
    if (!name) errors.push('Missing Full Name');
    if (!designation) errors.push('Missing Designation');
    if (!email || !isValidOfficialEmail(email)) errors.push('Invalid Official Email');

    const permDist = resolveDistrictByName(permDistName);
    if (!permDist) errors.push(`Unknown Permanent District: "${permDistName}"`);

    const tempDist = tempDistName ? resolveDistrictByName(tempDistName) : undefined;
    if (tempDistName && !tempDist) errors.push(`Unknown Temporary District: "${tempDistName}"`);

    const isDuplicate =
      existingByEmpNo.has(employeeNo) ||
      existingByEmail.has(email.toLowerCase()) ||
      seenEmpNos.has(employeeNo);
    if (isDuplicate) errors.push('Duplicate Employee No or Email');
    if (employeeNo) seenEmpNos.add(employeeNo);

    // Resolve optional past stations check
    void schoolByName;
    void schoolByCensus;

    preview.push({
      rowNum: i + 1,
      employeeNo,
      name,
      designation,
      grade: grade || 'SLEAS Class II',
      division: division || 'School Affairs',
      branch: branch || 'National Schools',
      subUnit,
      email,
      permanentDistrictName: permDist?.name ?? permDistName,
      permanentDistrictId: permDist?.id ?? null,
      temporaryDistrictName: tempDist?.name ?? tempDistName,
      temporaryDistrictId: tempDist?.id ?? null,
      pastStationsRaw,
      preferredDistrictsRaw: preferredRaw,
      errors,
      isDuplicate,
    });
  }

  return { rows: preview };
}

export function commitEmployeeImportRows(
  previewRows: EmployeeImportPreviewRow[],
  schools: School[],
  batchId: string,
): Employee[] {
  const schoolByName = new Map(schools.map((s) => [s.name.toLowerCase(), s.id]));
  const schoolByCensus = new Map(schools.map((s) => [s.censusNo.replace(/^0+/, ''), s.id]));

  return previewRows
    .filter((r) => r.errors.length === 0 && r.permanentDistrictId)
    .map((r) => {
      const pastIds = r.pastStationsRaw
        .split(/[;,]/)
        .map((x) => x.trim())
        .filter(Boolean)
        .map((token) => schoolByCensus.get(token.replace(/^0+/, '')) ?? schoolByName.get(token.toLowerCase()))
        .filter((id): id is string => Boolean(id));

      const prefIds = r.preferredDistrictsRaw
        .split(/[;,]/)
        .map((x) => resolveDistrictByName(x)?.id)
        .filter((id): id is string => Boolean(id));

      const isLead = /director|secretary|special grade|class i\b/i.test(`${r.designation} ${r.grade}`);

      return {
        id: `emp-imp-${batchId.slice(0, 8)}-${r.employeeNo}`,
        employeeNo: r.employeeNo,
        name: r.name,
        designation: r.designation,
        grade: r.grade,
        division: r.division,
        branch: r.branch,
        subUnit: r.subUnit,
        email: r.email,
        status: 'active',
        permanentDistrictId: r.permanentDistrictId!,
        temporaryDistrictId: r.temporaryDistrictId,
        workStationSchoolId: null,
        pastStationSchoolIds: pastIds,
        conflictSchoolIds: [],
        preferredDistrictIds: prefIds,
        maxVisitsPerMonth: 3,
        maxVisitsPerYear: 24,
        unavailableDates: [],
        isLeadEligible: isLead,
        importBatchId: batchId,
      } satisfies Employee;
    });
}

export async function parseHistoryImportFile(
  file: File,
  schools: School[],
  employees: Employee[],
): Promise<{ rows: HistoryImportPreviewRow[]; fileError?: string }> {
  const check = validateImportFile(file);
  if (!check.ok) return { rows: [], fileError: check.error };

  let rawRows: string[][] = [];
  if (file.name.toLowerCase().endsWith('.csv')) {
    rawRows = parseCsvLines(await file.text());
  } else {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const ws = wb.worksheets[0];
    if (!ws) return { rows: [], fileError: 'Empty workbook.' };
    ws.eachRow((row) => {
      const vals = [1, 2, 3, 4, 5].map((c) => {
        const v = row.getCell(c).value;
        return v === null || v === undefined ? '' : String(v).trim();
      });
      if (vals.some((v) => v !== '')) rawRows.push(vals);
    });
  }

  const schoolByCensus = new Map(schools.map((s) => [s.censusNo.replace(/^0+/, ''), s]));
  const empByNo = new Map(employees.map((e) => [e.employeeNo, e.id]));

  const startIdx = rawRows[0]?.[0]?.toLowerCase().includes('census') ? 1 : 0;
  const rows: HistoryImportPreviewRow[] = [];

  for (let i = startIdx; i < rawRows.length; i++) {
    const r = rawRows[i];
    const censusNo = (r[0] ?? '').replace(/^0+/, '');
    const visitDate = r[1] ?? '';
    const officialRefs = (r[2] ?? '').split(/[;,]/).map((x) => x.trim()).filter(Boolean);
    const ratingRaw = (r[3] ?? 'green').toLowerCase();
    const notes = r[4] ?? '';

    const sch = schoolByCensus.get(censusNo);
    const errors: string[] = [];
    if (!sch) errors.push(`Unknown school census no "${r[0] ?? ''}"`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(visitDate)) errors.push(`Invalid date "${visitDate}" (expected YYYY-MM-DD)`);
    if (!['green', 'amber', 'red'].includes(ratingRaw)) errors.push(`Invalid rating "${ratingRaw}"`);

    const officialIds = officialRefs.map((ref) => empByNo.get(ref)).filter((id): id is string => Boolean(id));

    rows.push({
      rowNum: i + 1,
      censusNo: r[0] ?? '',
      schoolId: sch?.id ?? null,
      schoolName: sch?.name ?? 'Unknown',
      visitDate,
      officialRefs,
      officialIds,
      rating: (['green', 'amber', 'red'].includes(ratingRaw) ? ratingRaw : 'amber') as TrafficLight,
      notes,
      errors,
    });
  }

  return { rows };
}

export function commitHistoryImportRows(
  rows: HistoryImportPreviewRow[],
  batchId: string,
): SupervisionHistoryRecord[] {
  return rows
    .filter((r) => r.errors.length === 0 && r.schoolId)
    .map((r, idx) => ({
      id: `hist-imp-${batchId.slice(0, 8)}-${idx + 1}`,
      schoolId: r.schoolId!,
      visitDate: r.visitDate,
      officialIds: r.officialIds,
      source: 'imported',
      rating: r.rating,
      notes: r.notes || 'Imported historical record',
      importBatchId: batchId,
    }));
}
