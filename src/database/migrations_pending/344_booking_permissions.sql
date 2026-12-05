-- 344_booking_permissions.sql   (PENDING — dev/test only). Design §6 + §8.
-- Additive: new permission keys + grants. `tables.manage` itself is untouched.
-- Sensitive keys are granted by ROLE NAME only — never derived from tables.manage; custom roles get
-- them only by a manual grant.

INSERT INTO permissions (name, resource, action, description) VALUES
  ('booking.view',             'booking',  'view',     'View the bookings / waitlist board'),
  ('booking.operate',          'booking',  'operate',  'Add, call, check in, assign, seat, end session, move'),
  ('booking.cancel',           'booking',  'cancel',   'Cancel reservations and waitlist entries'),
  ('booking.override_no_show', 'booking',  'override', 'Accept a customer after no-show'),
  ('booking.reorder',          'booking',  'reorder',  'Change the waitlist order'),
  ('booking.resources.manage', 'booking',  'manage',   'Create / edit / disable booking resources and services'),
  ('booking.settings',         'booking',  'settings', 'Edit booking settings for the tenant and any branch'),
  ('booking.settings.branch',  'booking',  'settings', 'Edit booking settings for own branch only'),
  ('branches.access_all',      'branches', 'access',   'Explicit access to all branches (tenant-wide scope)')
ON CONFLICT (name) DO NOTHING;

-- system roles: view + operate wherever tables.manage is granted today (keeps current operation)
INSERT INTO role_permissions (role, permission_key, is_granted)
SELECT rp.role, k.key, true
  FROM role_permissions rp CROSS JOIN (VALUES ('booking.view'), ('booking.operate')) k(key)
 WHERE rp.permission_key = 'tables.manage' AND rp.is_granted
ON CONFLICT (role, permission_key) DO NOTHING;

-- cancel: cashier only if it can operate tables today; managers/owners always
INSERT INTO role_permissions (role, permission_key, is_granted)
SELECT rp.role, 'booking.cancel', true FROM role_permissions rp
 WHERE rp.permission_key = 'tables.manage' AND rp.is_granted AND rp.role = 'cashier'
ON CONFLICT (role, permission_key) DO NOTHING;

INSERT INTO role_permissions (role, permission_key, is_granted)
SELECT r.role, k.key, true
  FROM (VALUES ('superadmin'), ('owner'), ('manager')) r(role)
 CROSS JOIN (VALUES ('booking.view'), ('booking.operate'), ('booking.cancel'), ('booking.override_no_show'),
                    ('booking.reorder'), ('booking.resources.manage'), ('branches.access_all')) k(key)
ON CONFLICT (role, permission_key) DO NOTHING;

INSERT INTO role_permissions (role, permission_key, is_granted) VALUES
  ('superadmin', 'booking.settings', true),
  ('owner',      'booking.settings', true),
  ('manager',    'booking.settings.branch', true)
ON CONFLICT (role, permission_key) DO NOTHING;

-- per-tenant role overrides of tables.manage (system or custom roles) -> mirror to view + operate only
INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted)
SELECT t.tenant_id, t.role_id, k.key, t.is_granted
  FROM tenant_role_permissions t CROSS JOIN (VALUES ('booking.view'), ('booking.operate')) k(key)
 WHERE t.permission_key = 'tables.manage'
ON CONFLICT (tenant_id, role_id, permission_key) DO NOTHING;

-- per-user overrides of tables.manage -> mirror (GRANT or DENY) to view + operate only
INSERT INTO user_permissions_override (user_id, permission_key, action, is_active)
SELECT u.user_id, k.key, u.action, true
  FROM user_permissions_override u CROSS JOIN (VALUES ('booking.view'), ('booking.operate')) k(key)
 WHERE u.permission_key = 'tables.manage' AND u.is_active
   AND NOT EXISTS (SELECT 1 FROM user_permissions_override x
                    WHERE x.user_id = u.user_id AND x.permission_key = k.key AND x.is_active);

-- ROLLBACK (down): DELETE FROM permissions WHERE name LIKE 'booking.%' OR name = 'branches.access_all';
--   (ON DELETE CASCADE removes the derived grant rows; tables.manage rows were never touched.)
