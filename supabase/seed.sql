-- Bridge of Trust (NSSLP) — Reference Seed (Provinces, Districts & Default Rule Config)
-- Note: Synthetic personnel/schools are loaded via the app seed or NSB CSV/Excel import; never commit real PII here.

INSERT INTO provinces (id, code, name) VALUES
  ('prov-1', 1, 'Western'),
  ('prov-2', 2, 'Central'),
  ('prov-3', 3, 'Southern'),
  ('prov-4', 4, 'Northern'),
  ('prov-5', 5, 'Eastern'),
  ('prov-6', 6, 'North Western'),
  ('prov-7', 7, 'North Central'),
  ('prov-8', 8, 'Uva'),
  ('prov-9', 9, 'Sabaragamuwa')
ON CONFLICT (id) DO NOTHING;

INSERT INTO districts (id, code, province_id, name) VALUES
  ('dist-11', 11, 'prov-1', 'Colombo'),
  ('dist-12', 12, 'prov-1', 'Gampaha'),
  ('dist-13', 13, 'prov-1', 'Kalutara'),
  ('dist-21', 21, 'prov-2', 'Kandy'),
  ('dist-22', 22, 'prov-2', 'Matale'),
  ('dist-23', 23, 'prov-2', 'Nuwara Eliya'),
  ('dist-31', 31, 'prov-3', 'Galle'),
  ('dist-32', 32, 'prov-3', 'Matara'),
  ('dist-33', 33, 'prov-3', 'Hambantota'),
  ('dist-41', 41, 'prov-4', 'Jaffna'),
  ('dist-42', 42, 'prov-4', 'Mannar'),
  ('dist-43', 43, 'prov-4', 'Vavuniya'),
  ('dist-44', 44, 'prov-4', 'Mullaitivu'),
  ('dist-45', 45, 'prov-4', 'Kilinochchi'),
  ('dist-51', 51, 'prov-5', 'Batticaloa'),
  ('dist-52', 52, 'prov-5', 'Ampara'),
  ('dist-53', 53, 'prov-5', 'Trincomalee'),
  ('dist-61', 61, 'prov-6', 'Kurunegala'),
  ('dist-62', 62, 'prov-6', 'Puttalam'),
  ('dist-71', 71, 'prov-7', 'Anuradhapura'),
  ('dist-72', 72, 'prov-7', 'Polonnaruwa'),
  ('dist-81', 81, 'prov-8', 'Badulla'),
  ('dist-82', 82, 'prov-8', 'Monaragala'),
  ('dist-91', 91, 'prov-9', 'Ratnapura'),
  ('dist-92', 92, 'prov-9', 'Kegalle')
ON CONFLICT (id) DO NOTHING;

INSERT INTO rule_config (id, tier_key, percentage, basis, min_per_scope, enabled, sort_order) VALUES
  ('tier-1', 'T1', 10, 'TOTAL', 1, true, 1),
  ('tier-2', 'T2', 10, 'TOTAL', 1, true, 2),
  ('tier-3', 'T3', 10, 'TOTAL', 1, true, 3),
  ('tier-4', 'T4', 10, 'TOTAL', 1, true, 4),
  ('tier-5', 'T5', 10, 'TOTAL', 1, true, 5),
  ('tier-6', 'T6', 10, 'TOTAL', 1, true, 6),
  ('tier-7', 'T7', 40, 'TOTAL', 0, true, 7)
ON CONFLICT (id) DO NOTHING;

INSERT INTO global_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
