-- Bridge of Trust (NSSLP) — Initial PostgreSQL / Supabase Schema
-- Compliant with Sri Lanka Personal Data Protection Act No. 9 of 2022 (PDPA)
-- Reference: PRD Section 4

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 4.1 REFERENCE DATA (Provinces, Districts, Adjacency)
-- ============================================================================
CREATE TABLE IF NOT EXISTS provinces (
  id TEXT PRIMARY KEY,
  code INT UNIQUE NOT NULL,
  name TEXT UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS districts (
  id TEXT PRIMARY KEY,
  code INT UNIQUE NOT NULL,
  province_id TEXT NOT NULL REFERENCES provinces(id) ON DELETE RESTRICT,
  name TEXT UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS district_adjacency (
  district_a TEXT NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
  district_b TEXT NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
  PRIMARY KEY (district_a, district_b),
  CHECK (district_a <> district_b)
);

CREATE TABLE IF NOT EXISTS province_adjacency (
  province_a TEXT NOT NULL REFERENCES provinces(id) ON DELETE CASCADE,
  province_b TEXT NOT NULL REFERENCES provinces(id) ON DELETE CASCADE,
  PRIMARY KEY (province_a, province_b),
  CHECK (province_a <> province_b)
);

CREATE TABLE IF NOT EXISTS org_structure (
  id INT PRIMARY KEY,
  division TEXT NOT NULL,
  branch TEXT NOT NULL,
  sub_unit TEXT,
  level TEXT NOT NULL CHECK (level IN ('Division', 'Branch', 'Sub-Unit'))
);

-- ============================================================================
-- 4.2 CORE ENTITIES
-- ============================================================================
CREATE TABLE IF NOT EXISTS schools (
  id TEXT PRIMARY KEY,
  census_no TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  district_id TEXT NOT NULL REFERENCES districts(id),
  province_id TEXT NOT NULL REFERENCES provinces(id),
  zone TEXT,
  division TEXT,
  address TEXT,
  school_type TEXT,
  year_span TEXT,
  medium TEXT,
  school_sex TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  last_supervised_date DATE,
  priority_score NUMERIC(6,2) NOT NULL DEFAULT 50.0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_schools_district ON schools(district_id);
CREATE INDEX IF NOT EXISTS idx_schools_province ON schools(province_id);

-- PDPA Minimisation: Residence stored strictly as district IDs (no street addresses)
CREATE TABLE IF NOT EXISTS employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_no TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  designation TEXT NOT NULL,
  grade TEXT NOT NULL,
  division TEXT NOT NULL,
  branch TEXT NOT NULL,
  sub_unit TEXT,
  email TEXT UNIQUE NOT NULL,
  mobile_number TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'leave', 'retired')),
  permanent_district_id TEXT NOT NULL REFERENCES districts(id),
  temporary_district_id TEXT REFERENCES districts(id),
  work_station_school_id TEXT REFERENCES schools(id),
  past_station_school_ids TEXT[] NOT NULL DEFAULT '{}',
  conflict_school_ids TEXT[] NOT NULL DEFAULT '{}',
  preferred_district_ids TEXT[] NOT NULL DEFAULT '{}',
  max_visits_per_month INT NOT NULL DEFAULT 3 CHECK (max_visits_per_month BETWEEN 1 AND 20),
  max_visits_per_year INT NOT NULL DEFAULT 18 CHECK (max_visits_per_year BETWEEN 1 AND 100),
  unavailable_dates DATE[] NOT NULL DEFAULT '{}',
  is_lead_eligible BOOLEAN NOT NULL DEFAULT false,
  import_batch_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employees_status ON employees(status);
CREATE INDEX IF NOT EXISTS idx_employees_perm_dist ON employees(permanent_district_id);

CREATE TABLE IF NOT EXISTS profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('dmb_super_admin', 'nsb_admin', 'official')),
  employee_id UUID REFERENCES employees(id) ON DELETE SET NULL,
  mfa_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 4.3 RULES & PLANNING
-- ============================================================================
CREATE TABLE IF NOT EXISTS rule_config (
  id TEXT PRIMARY KEY,
  tier_key TEXT UNIQUE NOT NULL CHECK (tier_key IN ('T1','T2','T3','T4','T5','T6','T7')),
  percentage NUMERIC(5,2) NOT NULL CHECK (percentage >= 0 AND percentage <= 100),
  basis TEXT NOT NULL DEFAULT 'TOTAL' CHECK (basis IN ('TOTAL', 'DISTRICT', 'PROVINCE')),
  min_per_scope INT NOT NULL DEFAULT 0 CHECK (min_per_scope >= 0),
  enabled BOOLEAN NOT NULL DEFAULT true,
  sort_order INT NOT NULL
);

CREATE TABLE IF NOT EXISTS global_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  team_size_min INT NOT NULL DEFAULT 2,
  team_size_max INT NOT NULL DEFAULT 3,
  visits_per_day INT NOT NULL DEFAULT 1,
  max_travel_km_per_day INT NOT NULL DEFAULT 140,
  repeat_school_block_years INT NOT NULL DEFAULT 3,
  blackout_dates JSONB NOT NULL DEFAULT '[]'::jsonb,
  traffic_light_thresholds JSONB NOT NULL DEFAULT '{"greenMonths":12,"amberMonths":24,"officialAmberPct":70,"officialRedPct":100}'::jsonb,
  weights JSONB NOT NULL DEFAULT '{"travel":0.25,"workload":0.25,"recency":0.25,"ratingFollowup":0.15,"rotationSpread":0.10}'::jsonb,
  public_show_official_names BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  seed TEXT NOT NULL,
  config_snapshot JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  version INT NOT NULL DEFAULT 1,
  published_at TIMESTAMPTZ,
  published_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS supervisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  school_id TEXT NOT NULL REFERENCES schools(id),
  planned_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'confirmed', 'published', 'done')),
  outcome TEXT NOT NULL DEFAULT 'planned' CHECK (outcome IN ('planned', 'completed', 'postponed', 'cancelled')),
  cancelled_reason TEXT,
  tier TEXT NOT NULL CHECK (tier IN ('T1','T2','T3','T4','T5','T6','T7','MANUAL')),
  reason_text TEXT,
  override_note TEXT,
  locked BOOLEAN NOT NULL DEFAULT false,
  is_revisit_forced BOOLEAN NOT NULL DEFAULT false,
  rolled_over_from_plan_id UUID REFERENCES plans(id),
  UNIQUE (plan_id, school_id, planned_date)
);

CREATE INDEX IF NOT EXISTS idx_supervisions_plan ON supervisions(plan_id);
CREATE INDEX IF NOT EXISTS idx_supervisions_date ON supervisions(planned_date);

CREATE TABLE IF NOT EXISTS supervision_officials (
  supervision_id UUID NOT NULL REFERENCES supervisions(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  role TEXT NOT NULL CHECK (role IN ('lead', 'member')),
  PRIMARY KEY (supervision_id, employee_id)
);

-- ============================================================================
-- 4.4 HISTORY, EXECUTION & MONITORING
-- ============================================================================
CREATE TABLE IF NOT EXISTS supervision_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id TEXT NOT NULL REFERENCES schools(id),
  visit_date DATE NOT NULL,
  official_ids UUID[] NOT NULL DEFAULT '{}',
  source TEXT NOT NULL CHECK (source IN ('imported', 'system')),
  rating TEXT CHECK (rating IN ('green', 'amber', 'red')),
  notes TEXT,
  import_batch_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_history_school ON supervision_history(school_id, visit_date DESC);

CREATE TABLE IF NOT EXISTS participation (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supervision_id UUID NOT NULL REFERENCES supervisions(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES employees(id),
  role TEXT NOT NULL CHECK (role IN ('lead', 'member')),
  status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'confirmed', 'declined', 'attended', 'absent', 'substituted')),
  decline_reason TEXT,
  substitute_employee_id UUID REFERENCES employees(id),
  marked_by UUID REFERENCES auth.users(id),
  marked_at TIMESTAMPTZ,
  remarks TEXT,
  UNIQUE (supervision_id, employee_id)
);

CREATE TABLE IF NOT EXISTS feedback_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  version INT NOT NULL DEFAULT 1,
  sections JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supervision_id UUID UNIQUE NOT NULL REFERENCES supervisions(id) ON DELETE CASCADE,
  template_id UUID REFERENCES feedback_templates(id),
  submitted_by UUID REFERENCES auth.users(id),
  submitted_at TIMESTAMPTZ,
  overall_rating TEXT NOT NULL CHECK (overall_rating IN ('green', 'amber', 'red')),
  section_scores JSONB NOT NULL,
  findings TEXT,
  recommendations TEXT,
  attachments TEXT[] NOT NULL DEFAULT '{}',
  review_status TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'submitted', 'reviewed')),
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS follow_ups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  feedback_id UUID REFERENCES feedback(id) ON DELETE SET NULL,
  school_id TEXT NOT NULL REFERENCES schools(id),
  action_text TEXT NOT NULL,
  owner_type TEXT NOT NULL CHECK (owner_type IN ('school', 'zonal', 'provincial', 'nsb')),
  owner_name TEXT NOT NULL,
  due_date DATE NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('remote_check', 'revisit', 'report_required')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'done', 'overdue')),
  closed_at TIMESTAMPTZ,
  closure_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS school_status_cache (
  school_id TEXT PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
  last_supervised DATE,
  times_supervised_5y INT NOT NULL DEFAULT 0,
  planned_in_current_plan BOOLEAN NOT NULL DEFAULT false,
  last_rating TEXT CHECK (last_rating IN ('green', 'amber', 'red')),
  open_follow_ups INT NOT NULL DEFAULT 0,
  traffic_light TEXT NOT NULL CHECK (traffic_light IN ('green', 'amber', 'red')),
  refreshed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 4.5 SYSTEM & AUDIT (PDPA IMMUTABLE LOG)
-- ============================================================================
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES employees(id),
  channel TEXT NOT NULL CHECK (channel IN ('email', 'google_calendar')),
  status TEXT NOT NULL CHECK (status IN ('queued', 'sent', 'failed')),
  sent_at TIMESTAMPTZ,
  error TEXT
);

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id),
  user_role TEXT,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  before JSONB,
  after JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Prevent UPDATE or DELETE on audit_log (tamper-evident trail)
CREATE OR REPLACE FUNCTION prevent_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Audit log is immutable and cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_no_update ON audit_log;
CREATE TRIGGER trg_audit_no_update
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();

-- Public-safe view (strictly excludes PII, ratings, feedback, follow-ups)
CREATE OR REPLACE VIEW public_published_calendar AS
SELECT
  s.id AS supervision_id,
  p.id AS plan_id,
  p.name AS plan_name,
  p.version AS plan_version,
  s.planned_date,
  s.end_date,
  sch.census_no,
  sch.name AS school_name,
  d.name AS district_name,
  pr.name AS province_name,
  CASE
    WHEN gs.public_show_official_names THEN (
      SELECT jsonb_agg(jsonb_build_object('name', e.name, 'designation', e.designation, 'role', so.role))
      FROM supervision_officials so
      JOIN employees e ON e.id = so.employee_id
      WHERE so.supervision_id = s.id
    )
    ELSE '[]'::jsonb
  END AS officials_public
FROM supervisions s
JOIN plans p ON p.id = s.plan_id
JOIN schools sch ON sch.id = s.school_id
JOIN districts d ON d.id = sch.district_id
JOIN provinces pr ON pr.id = sch.province_id
CROSS JOIN global_settings gs
WHERE p.status = 'published' AND s.outcome <> 'cancelled';
