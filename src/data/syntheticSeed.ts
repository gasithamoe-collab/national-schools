import schoolsJson from './schoolsSeed.json';
import orgJson from './orgStructureSeed.json';
import listsJson from './referenceListsSeed.json';
import { DISTRICTS } from './geography';
import type {
  AuditLogEntry,
  Employee,
  FollowUpAction,
  OrgUnit,
  School,
  SupervisionFeedback,
  SupervisionHistoryRecord,
} from '../types/domain';

export const REAL_SCHOOLS: School[] = (schoolsJson as School[]).map((s, idx) => ({
  ...s,
  priorityScore: 45 + ((idx * 17) % 50), // Synthetic initial priority score until NSB supplies historical weights
}));

export const ORG_STRUCTURE: OrgUnit[] = orgJson as OrgUnit[];
export const DESIGNATIONS: string[] = listsJson.designations;
export const SERVICE_GRADES: string[] = listsJson.grades;

// SYNTHETIC DEMO PERSONNEL (PRD Section 0 & 13: No real personnel PII committed to repository)
const FIRST_INITIALS = ['A. B.', 'K. M.', 'S. R.', 'N. P.', 'R. D.', 'M. F.', 'T. S.', 'D. W.', 'P. G.', 'H. L.', 'W. C.', 'G. V.'];
const SURNAMES = [
  'Perera', 'Silva', 'Fernando', 'Jayawardena', 'Bandara', 'Wickramasinghe',
  'Senanayake', 'Rajapaksa', 'Nadarajah', 'Mohamed', 'Ratnayake', 'Dissanayake',
  'Gunasekara', 'Herath', 'Karunaratne', 'Alwis', 'Thangarajah', 'Ibrahim',
  'Weerasinghe', 'Ekanayake', 'Kularatne', 'Ranasinghe', 'Premaratne', 'Samarasinghe',
];

export const SYNTHETIC_EMPLOYEES: Employee[] = DISTRICTS.flatMap((dist, dIdx) => {
  // 2 synthetic officials per district => 50 officials total across all 25 districts
  return [0, 1].map((slot) => {
    const idx = dIdx * 2 + slot;
    const org = ORG_STRUCTURE[idx % ORG_STRUCTURE.length];
    const isLead = slot === 0 || idx % 3 === 0;
    const desigIdx = isLead ? (idx % 4) + 1 : 3 + (idx % 6);
    const designation = DESIGNATIONS[desigIdx % DESIGNATIONS.length] ?? 'Deputy Director of Education';
    const grade = SERVICE_GRADES[desigIdx % SERVICE_GRADES.length] ?? 'SLEAS Class II';
    const tempDist =
      idx % 3 === 0
        ? null
        : DISTRICTS[(dIdx + (slot === 0 ? 1 : 4)) % DISTRICTS.length].id;

    // Assign realistic past stations from schools in that district (never assigned for 3 yrs)
    const distSchools = REAL_SCHOOLS.filter((s) => s.districtId === dist.id);
    const pastStation = distSchools.length > 0 ? [distSchools[0].id] : [];
    const conflictSchool = distSchools.length > 1 && idx % 5 === 0 ? [distSchools[1].id] : [];

    const name = `${FIRST_INITIALS[idx % FIRST_INITIALS.length]} ${SURNAMES[idx % SURNAMES.length]} (Demo)`;
    const empNo = String(900100 + idx);

    return {
      id: `emp-demo-${idx + 1}`,
      employeeNo: empNo,
      name,
      designation,
      grade,
      division: org.division,
      branch: org.branch,
      subUnit: org.subUnit,
      email: `demo.official${idx + 1}@example.moe.gov.lk`,
      status: idx === 47 ? 'leave' : 'active',
      permanentDistrictId: dist.id,
      temporaryDistrictId: tempDist,
      workStationSchoolId: null,
      pastStationSchoolIds: pastStation,
      conflictSchoolIds: conflictSchool,
      preferredDistrictIds: [DISTRICTS[(dIdx + 2) % DISTRICTS.length].id],
      maxVisitsPerMonth: 3,
      maxVisitsPerYear: 26,
      unavailableDates: idx % 4 === 0 ? ['2027-02-10', '2027-02-11'] : [],
      isLeadEligible: isLead,
    } satisfies Employee;
  });
});

// SYNTHETIC 5-YEAR SUPERVISION HISTORY (covers ~75% of schools so Green/Amber/Red & Never-Visited are all represented)
export const SYNTHETIC_HISTORY: SupervisionHistoryRecord[] = REAL_SCHOOLS.flatMap((school, idx) => {
  if (idx % 4 === 0) {
    // 25% never supervised -> RED
    return [];
  }
  const records: SupervisionHistoryRecord[] = [];
  const offA = SYNTHETIC_EMPLOYEES[(idx * 3) % SYNTHETIC_EMPLOYEES.length].id;
  const offB = SYNTHETIC_EMPLOYEES[(idx * 3 + 7) % SYNTHETIC_EMPLOYEES.length].id;

  if (idx % 4 === 1) {
    // Supervised within last 12 months (2026) -> GREEN/AMBER/RED by rating
    const rating = idx % 12 === 1 ? 'red' : idx % 8 === 1 ? 'amber' : 'green';
    records.push({
      id: `hist-${school.censusNo}-1`,
      schoolId: school.id,
      visitDate: `2026-0${(idx % 8) + 2}-15`,
      officialIds: [offA, offB],
      source: 'imported',
      rating,
      notes: 'Synthetic baseline supervision record (2026)',
    });
  } else if (idx % 4 === 2) {
    // Supervised 12-24 months ago (2025) -> AMBER
    records.push({
      id: `hist-${school.censusNo}-1`,
      schoolId: school.id,
      visitDate: `2025-0${(idx % 8) + 2}-12`,
      officialIds: [offA, offB],
      source: 'imported',
      rating: idx % 10 === 2 ? 'red' : 'amber',
      notes: 'Synthetic baseline supervision record (2025)',
    });
  } else {
    // Supervised >24 months ago (2023/2024) -> RED
    records.push({
      id: `hist-${school.censusNo}-1`,
      schoolId: school.id,
      visitDate: `2023-0${(idx % 8) + 2}-18`,
      officialIds: [offA, offB],
      source: 'imported',
      rating: 'green',
      notes: 'Synthetic baseline supervision record (2023)',
    });
  }
  return records;
});

export const SYNTHETIC_FOLLOWUPS: FollowUpAction[] = [
  {
    id: 'fu-1',
    schoolId: REAL_SCHOOLS[1]?.id ?? 'sch-00045',
    actionText: 'Verify STEM laboratory safety equipment installation and chemical storage logs.',
    ownerType: 'school',
    ownerName: 'Principal — Colombo Zone',
    dueDate: '2027-02-28',
    type: 'revisit',
    status: 'open',
    createdAt: '2026-09-10T09:00:00Z',
  },
  {
    id: 'fu-2',
    schoolId: REAL_SCHOOLS[10]?.id ?? 'sch-00077',
    actionText: 'Submit updated Teacher Cadre & ICT lab utilization report to NSB.',
    ownerType: 'zonal',
    ownerName: 'ZDE Colombo South',
    dueDate: '2026-10-15',
    type: 'report_required',
    status: 'overdue',
    createdAt: '2026-07-01T09:00:00Z',
  },
  {
    id: 'fu-3',
    schoolId: REAL_SCHOOLS[45]?.id ?? 'sch-01136',
    actionText: 'Mandatory revisit to inspect hostel sanitation & welfare upgrades.',
    ownerType: 'provincial',
    ownerName: 'PDE Western',
    dueDate: '2027-03-15',
    type: 'revisit',
    status: 'in_progress',
    createdAt: '2026-08-20T10:30:00Z',
  },
  {
    id: 'fu-4',
    schoolId: REAL_SCHOOLS[120]?.id ?? 'sch-06366',
    actionText: 'Remote check on O/L remediation timetable compliance.',
    ownerType: 'nsb',
    ownerName: 'NSB Monitoring Desk',
    dueDate: '2027-04-01',
    type: 'remote_check',
    status: 'open',
    createdAt: '2026-10-05T11:15:00Z',
  },
];

export const FEEDBACK_TEMPLATE_SECTIONS = [
  { key: 'academic', title: 'Academic & Curriculum Delivery' },
  { key: 'management', title: 'School Leadership & Management' },
  { key: 'infrastructure', title: 'Physical Infrastructure & Facilities' },
  { key: 'ict_digital', title: 'ICT & Digital Education' },
  { key: 'safety_welfare', title: 'Student Safety, Health & Welfare' },
  { key: 'records', title: 'Administrative & Financial Records' },
];

export const SYNTHETIC_FEEDBACK: SupervisionFeedback[] = [];

export const INITIAL_AUDIT_LOG: AuditLogEntry[] = [
  {
    id: 'aud-1',
    userId: 'system-seed',
    userRole: 'dmb_super_admin',
    action: 'SEED_INITIALIZED',
    entity: 'system',
    after: { schoolsCount: REAL_SCHOOLS.length, syntheticOfficials: SYNTHETIC_EMPLOYEES.length },
    createdAt: '2026-11-28T10:00:00Z',
  },
];
