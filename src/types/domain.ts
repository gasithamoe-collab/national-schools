export type UserRole = 'dmb_super_admin' | 'nsb_admin' | 'official' | 'public';

export type TierKey = 'T1' | 'T2' | 'T3' | 'T4' | 'T5' | 'T6' | 'T7';
export type ExtendedTier = TierKey | 'MANUAL';
export type QuotaBasis = 'TOTAL' | 'DISTRICT' | 'PROVINCE';
export type TrafficLight = 'green' | 'amber' | 'red';
export type EmployeeStatus = 'active' | 'leave' | 'retired';
export type SupervisionStatus = 'draft' | 'confirmed' | 'published' | 'done';
export type SupervisionOutcome = 'planned' | 'completed' | 'postponed' | 'cancelled';
export type ParticipationStatus =
  | 'invited'
  | 'confirmed'
  | 'declined'
  | 'attended'
  | 'absent'
  | 'substituted';
export type FollowUpOwnerType = 'school' | 'zonal' | 'provincial' | 'nsb';
export type FollowUpType = 'remote_check' | 'revisit' | 'report_required';
export type FollowUpStatus = 'open' | 'in_progress' | 'done' | 'overdue';

export interface Province {
  id: string;
  code: number;
  name: string;
}

export interface District {
  id: string;
  code: number;
  provinceId: string;
  name: string;
}

export interface OrgUnit {
  id: number;
  division: string;
  branch: string;
  subUnit: string | null;
  level: string;
}

export interface School {
  id: string;
  censusNo: string;
  censusCode: string;
  name: string;
  address: string;
  provinceId: string;
  provinceName: string;
  districtId: string;
  districtName: string;
  zone: string;
  division: string;
  schoolType: string;
  yearSpan: string;
  medium: string;
  schoolSex: string;
  lng: number;
  lat: number;
  priorityScore?: number;
}

export interface Employee {
  id: string;
  employeeNo: string;
  name: string;
  designation: string;
  grade: string;
  division: string;
  branch: string;
  subUnit?: string | null;
  email: string;
  mobileNumber?: string;
  status: EmployeeStatus;
  permanentDistrictId: string;
  temporaryDistrictId?: string | null;
  workStationSchoolId?: string | null;
  pastStationSchoolIds: string[];
  conflictSchoolIds: string[];
  preferredDistrictIds: string[];
  maxVisitsPerMonth: number;
  maxVisitsPerYear: number;
  unavailableDates: string[];
  isLeadEligible: boolean;
  importBatchId?: string;
}

export interface TierRuleConfig {
  id: string;
  tierKey: TierKey;
  label: string;
  description: string;
  percentage: number;
  basis: QuotaBasis;
  minPerScope: number;
  enabled: boolean;
  sortOrder: number;
}

export interface BlackoutPeriod {
  id: string;
  label: string;
  category: 'public_holiday' | 'poya' | 'school_vacation' | 'exam' | 'admin_blackout';
  startDate: string;
  endDate: string;
}

export interface TrafficLightThresholds {
  greenMonths: number;
  amberMonths: number;
  officialAmberPct: number;
  officialRedPct: number;
}

export interface OptimizerWeights {
  travel: number;
  workload: number;
  recency: number;
  ratingFollowup: number;
  rotationSpread: number;
}

export interface GlobalSettings {
  teamSizeMin: number;
  teamSizeMax: number;
  visitsPerDay: number;
  maxTravelKmPerDay: number;
  repeatSchoolBlockYears: number;
  blackoutDates: BlackoutPeriod[];
  trafficLightThresholds: TrafficLightThresholds;
  weights: OptimizerWeights;
  publicShowOfficialNames: boolean;
}

export interface SupervisionOfficial {
  employeeId: string;
  role: 'lead' | 'member';
}

export interface Supervision {
  id: string;
  planId: string;
  schoolId: string;
  plannedDate: string;
  endDate: string;
  status: SupervisionStatus;
  outcome: SupervisionOutcome;
  cancelledReason?: string;
  tier: ExtendedTier;
  reasonText: string;
  overrideNote?: string;
  locked: boolean;
  isRevisitForced?: boolean;
  rolledOverFromPlanId?: string;
  officials: SupervisionOfficial[];
  estimatedTravelKm: number;
  objectiveScore: number;
}

export interface Plan {
  id: string;
  name: string;
  periodStart: string;
  periodEnd: string;
  seed: string;
  status: 'draft' | 'published' | 'archived';
  version: number;
  publishedAt?: string;
  publishedBy?: string;
  createdAt: string;
  configSnapshot: {
    tierRules: TierRuleConfig[];
    globalSettings: GlobalSettings;
  };
}

export interface SupervisionHistoryRecord {
  id: string;
  schoolId: string;
  visitDate: string;
  officialIds: string[];
  source: 'imported' | 'system';
  rating: TrafficLight;
  notes?: string;
  importBatchId?: string;
}

export interface ParticipationRecord {
  id: string;
  supervisionId: string;
  employeeId: string;
  role: 'lead' | 'member';
  status: ParticipationStatus;
  declineReason?: string;
  substituteEmployeeId?: string;
  markedBy?: string;
  markedAt?: string;
  remarks?: string;
}

export interface FeedbackSectionScore {
  sectionKey: string;
  sectionTitle: string;
  rating: TrafficLight;
  notes: string;
}

export interface SupervisionFeedback {
  id: string;
  supervisionId: string;
  submittedBy: string;
  submittedAt: string;
  overallRating: TrafficLight;
  sectionScores: FeedbackSectionScore[];
  findings: string;
  recommendations: string;
  attachments: string[];
  reviewStatus: 'draft' | 'submitted' | 'reviewed';
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface FollowUpAction {
  id: string;
  feedbackId?: string;
  schoolId: string;
  actionText: string;
  ownerType: FollowUpOwnerType;
  ownerName: string;
  dueDate: string;
  type: FollowUpType;
  status: FollowUpStatus;
  closedAt?: string;
  closureNote?: string;
  createdAt: string;
}

export interface NotificationLog {
  id: string;
  planId: string;
  employeeId: string;
  channel: 'email' | 'google_calendar';
  status: 'queued' | 'sent' | 'failed';
  sentAt?: string;
  error?: string;
}

export interface AuditLogEntry {
  id: string;
  userId: string;
  userRole: UserRole;
  action: string;
  entity: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  createdAt: string;
}

export interface SchoolStatusSummary {
  schoolId: string;
  lastSupervised: string | null;
  timesSupervised5y: number;
  plannedInCurrentPlan: boolean;
  lastRating: TrafficLight | null;
  openFollowUps: number;
  overdueFollowUps: number;
  hasOpenRevisit: boolean;
  trafficLight: TrafficLight;
  reasons: string[];
  nextDueSuggestion: string | null;
}

export interface TierPreviewRow {
  tierKey: TierKey;
  label: string;
  basis: QuotaBasis;
  percentage: number;
  targetedCount: number;
  availableCandidates: number;
  shortfall: number;
  warning?: string;
  historyBreakdown: {
    within1y: number;
    between1y2y: number;
    over3y: number;
    never: number;
  };
}

export interface UnassignedSchoolReason {
  schoolId: string;
  schoolName: string;
  districtName: string;
  reason: string;
}

export interface OptimizerResult {
  supervisions: Supervision[];
  unassignedSchools: UnassignedSchoolReason[];
  tierCounts: Record<ExtendedTier, number>;
  tierTargets: Record<TierKey, number>;
  objectiveBreakdown: {
    totalScore: number;
    avgTravelKm: number;
    workloadStdDev: number;
    coveragePct: number;
    forcedRevisitsScheduled: number;
    rolloversScheduled: number;
    durationMs: number;
  };
  warnings: string[];
  seed: string;
}
