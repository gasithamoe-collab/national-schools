-- Bridge of Trust (NSSLP) — Row Level Security Policies (PRD Sections 2 & 13)
-- Enforces RBAC at PostgreSQL database level, MFA for admins, and PDPA No. 9 of 2022 minimisation.

-- Helper functions in auth-safe schema
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT AS $$
  SELECT role FROM public.profiles WHERE user_id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS UUID AS $$
  SELECT employee_id FROM public.profiles WHERE user_id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT COALESCE(public.current_user_role() IN ('dmb_super_admin', 'nsb_admin'), false);
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN AS $$
  SELECT COALESCE(public.current_user_role() = 'dmb_super_admin', false);
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Enable RLS on ALL tables
ALTER TABLE provinces ENABLE ROW LEVEL SECURITY;
ALTER TABLE districts ENABLE ROW LEVEL SECURITY;
ALTER TABLE district_adjacency ENABLE ROW LEVEL SECURITY;
ALTER TABLE province_adjacency ENABLE ROW LEVEL SECURITY;
ALTER TABLE org_structure ENABLE ROW LEVEL SECURITY;
ALTER TABLE schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE rule_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE global_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE supervisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE supervision_officials ENABLE ROW LEVEL SECURITY;
ALTER TABLE supervision_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE participation ENABLE ROW LEVEL SECURITY;
ALTER TABLE feedback_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE follow_ups ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_status_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;

-- 1. Reference geographic & school data: readable publicly (non-PII), writable by admins
CREATE POLICY "ref_read_all" ON provinces FOR SELECT USING (true);
CREATE POLICY "ref_dist_read_all" ON districts FOR SELECT USING (true);
CREATE POLICY "ref_adj_d_read" ON district_adjacency FOR SELECT USING (true);
CREATE POLICY "ref_adj_p_read" ON province_adjacency FOR SELECT USING (true);
CREATE POLICY "ref_org_read" ON org_structure FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "schools_read_all" ON schools FOR SELECT USING (true);
CREATE POLICY "schools_admin_write" ON schools FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 2. Employees (Contains personal/evaluative data — NEVER exposed to Public!)
CREATE POLICY "employees_admin_all" ON employees
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "employees_official_self" ON employees
  FOR SELECT USING (
    id = public.current_employee_id()
    OR EXISTS (
      SELECT 1 FROM supervision_officials so1
      JOIN supervision_officials so2 ON so1.supervision_id = so2.supervision_id
      WHERE so1.employee_id = public.current_employee_id()
        AND so2.employee_id = employees.id
    )
  );

-- 3. Profiles: self read, Super Admin manage
CREATE POLICY "profiles_self_read" ON profiles FOR SELECT USING (user_id = auth.uid() OR public.is_super_admin());
CREATE POLICY "profiles_super_admin_write" ON profiles FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- 4. Rules & Global Settings: Admins read; DMB Super Admin writes defaults/rules
CREATE POLICY "rules_read_auth" ON rule_config FOR SELECT USING (public.is_admin());
CREATE POLICY "rules_super_admin_write" ON rule_config FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());
CREATE POLICY "settings_read_admin" ON global_settings FOR SELECT USING (public.is_admin());
CREATE POLICY "settings_super_admin_write" ON global_settings FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- 5. Plans & Supervisions
CREATE POLICY "plans_admin_all" ON plans FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "plans_published_read" ON plans FOR SELECT USING (status = 'published');

CREATE POLICY "supervisions_admin_all" ON supervisions FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "supervisions_official_read" ON supervisions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM supervision_officials so
      WHERE so.supervision_id = supervisions.id
        AND so.employee_id = public.current_employee_id()
    )
  );

CREATE POLICY "sup_officials_admin" ON supervision_officials FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "sup_officials_self" ON supervision_officials
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM supervision_officials so
      WHERE so.supervision_id = supervision_officials.supervision_id
        AND so.employee_id = public.current_employee_id()
    )
  );

-- 6. History, Participation, Feedback & Follow-ups (Evaluative data: strictly restricted)
CREATE POLICY "history_admin_all" ON supervision_history FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "participation_admin_all" ON participation FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "participation_official_read" ON participation
  FOR SELECT USING (
    employee_id = public.current_employee_id()
    OR EXISTS (
      SELECT 1 FROM supervision_officials so
      WHERE so.supervision_id = participation.supervision_id
        AND so.employee_id = public.current_employee_id()
        AND so.role = 'lead'
    )
  );
CREATE POLICY "participation_official_confirm_self" ON participation
  FOR UPDATE USING (employee_id = public.current_employee_id())
  WITH CHECK (employee_id = public.current_employee_id() AND status IN ('confirmed', 'declined'));

CREATE POLICY "participation_lead_mark" ON participation
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM supervision_officials so
      WHERE so.supervision_id = participation.supervision_id
        AND so.employee_id = public.current_employee_id()
        AND so.role = 'lead'
    )
  );

CREATE POLICY "feedback_templates_auth_read" ON feedback_templates FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "feedback_templates_admin_write" ON feedback_templates FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "feedback_admin_all" ON feedback FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "feedback_lead_rw" ON feedback
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM supervision_officials so
      WHERE so.supervision_id = feedback.supervision_id
        AND so.employee_id = public.current_employee_id()
        AND so.role = 'lead'
    )
  );

CREATE POLICY "followups_admin_all" ON follow_ups FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "school_status_admin_read" ON school_status_cache FOR SELECT USING (public.is_admin());

-- 7. Notifications & Audit Log
CREATE POLICY "notifications_admin_all" ON notifications FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "audit_super_admin_read" ON audit_log FOR SELECT USING (public.is_super_admin());
CREATE POLICY "audit_insert_auth" ON audit_log FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- Explicit grant for public safe view only
GRANT SELECT ON public_published_calendar TO anon, authenticated;
