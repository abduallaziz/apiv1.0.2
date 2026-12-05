-- Legacy-shaped data for the booking engine migration tests (applied BEFORE 340–346).
-- Mirrors real states seen in production shapes: open dine-in orders, occupied table without an
-- order, cleaning table, overlapping confirmed reservations (possible today: no lock), historical
-- seated/cancelled/no_show rows, waitlist history, a soft-deleted table, custom role + user overrides.
-- Two tenants (restaurant A with two branches, cafe B). Times are relative to now().

INSERT INTO tenants (id, name, business_type, status) VALUES
  ('a0000000-0000-4000-8000-000000000000', 'Legacy Restaurant A', 'restaurant', 'active'),
  ('b0000000-0000-4000-8000-000000000000', 'Legacy Cafe B',       'cafe',       'active');

INSERT INTO branches (id, tenant_id, name) VALUES
  ('a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-000000000000', 'A1'),
  ('a0000000-0000-4000-8000-0000000000a2', 'a0000000-0000-4000-8000-000000000000', 'A2'),
  ('b0000000-0000-4000-8000-0000000000b1', 'b0000000-0000-4000-8000-000000000000', 'B1');

INSERT INTO users (id, tenant_id, branch_id, name, email, password_hash, role, is_active) VALUES
  ('a0000000-0000-4000-8000-000000007100', 'a0000000-0000-4000-8000-000000000000', NULL, 'A Owner', 'a-owner@legacy.invalid', 'x', 'owner', true),
  ('a0000000-0000-4000-8000-000000007200', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000a1', 'A Manager A1', 'a-mgr@legacy.invalid', 'x', 'manager', true),
  ('a0000000-0000-4000-8000-000000007300', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000a1', 'A Cashier A1', 'a-cash@legacy.invalid', 'x', 'cashier', true),
  ('a0000000-0000-4000-8000-000000007400', 'a0000000-0000-4000-8000-000000000000', NULL, 'A Central Cashier', 'a-cc@legacy.invalid', 'x', 'cashier', true),
  ('b0000000-0000-4000-8000-000000007100', 'b0000000-0000-4000-8000-000000000000', NULL, 'B Owner', 'b-owner@legacy.invalid', 'x', 'owner', true);

-- tables (A1: T1..T6, T6 soft-deleted; A2: T7; B1: C1, C2)
INSERT INTO tables (id, tenant_id, branch_id, name, capacity, status, deleted_at) VALUES
  ('a0000000-0000-4000-8000-0000000000d1', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000a1', 'T1', 4, 'occupied', NULL),
  ('a0000000-0000-4000-8000-0000000000d2', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000a1', 'T2', 4, 'occupied', NULL),
  ('a0000000-0000-4000-8000-0000000000d3', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000a1', 'T3', 2, 'cleaning', NULL),
  ('a0000000-0000-4000-8000-0000000000d4', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000a1', 'T4', 6, 'available', NULL),
  ('a0000000-0000-4000-8000-0000000000d5', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000a1', 'T5', 2, 'available', NULL),
  ('a0000000-0000-4000-8000-0000000000d6', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000a1', 'T6', 2, 'available', now() - interval '30 days'),
  ('a0000000-0000-4000-8000-0000000000d7', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000a2', 'T7', 4, 'available', NULL),
  ('b0000000-0000-4000-8000-0000000000c1', 'b0000000-0000-4000-8000-000000000000', 'b0000000-0000-4000-8000-0000000000b1', 'C1', 2, 'occupied', NULL),
  ('b0000000-0000-4000-8000-0000000000c2', 'b0000000-0000-4000-8000-000000000000', 'b0000000-0000-4000-8000-0000000000b1', 'C2', 4, 'available', NULL);

-- orders: open dine-in on T1 and C1, plus completed history
INSERT INTO orders (id, tenant_id, branch_id, cashier_id, table_id, status, subtotal, discount, tax, total, sale_attempt_id, created_at) VALUES
  ('a0000000-0000-4000-8000-0000000000f1', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-000000007300', 'a0000000-0000-4000-8000-0000000000d1', 'pending',   50, 0, 7.5, 57.5, uuid_generate_v4(), now() - interval '25 minutes'),
  ('a0000000-0000-4000-8000-0000000000f2', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-000000007300', 'a0000000-0000-4000-8000-0000000000d4', 'completed', 80, 0, 12,  92,   uuid_generate_v4(), now() - interval '3 days'),
  ('b0000000-0000-4000-8000-0000000000f1', 'b0000000-0000-4000-8000-000000000000', 'b0000000-0000-4000-8000-0000000000b1', 'b0000000-0000-4000-8000-000000007100', 'b0000000-0000-4000-8000-0000000000c1', 'pending',   20, 0, 3,   23,   uuid_generate_v4(), now() - interval '10 minutes');

-- reservations
INSERT INTO table_reservations (id, tenant_id, table_id, customer_name, customer_phone, party_size, reservation_time, status, created_at) VALUES
  ('a0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000d4', 'Older booking', '0500000001', 4, now() + interval '2 hours', 'confirmed', now() - interval '2 days'),
  ('a0000000-0000-4000-8000-0000000000e2', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000d4', 'Overlapping booking', '0500000002', 2, now() + interval '2 hours 30 minutes', 'confirmed', now() - interval '1 day'),
  ('a0000000-0000-4000-8000-0000000000e3', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000d5', 'Seated history', NULL, 2, now() - interval '5 days', 'seated', now() - interval '6 days'),
  ('a0000000-0000-4000-8000-0000000000e4', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000d5', 'Cancelled history', NULL, 2, now() - interval '4 days', 'cancelled', now() - interval '6 days'),
  ('a0000000-0000-4000-8000-0000000000e5', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000d5', 'No-show history', NULL, 2, now() - interval '3 days', 'no_show', now() - interval '6 days'),
  ('a0000000-0000-4000-8000-0000000000e6', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000d7', 'Branch A2 booking', NULL, 4, now() + interval '1 day', 'confirmed', now() - interval '1 hour'),
  ('b0000000-0000-4000-8000-0000000000e7', 'b0000000-0000-4000-8000-000000000000', 'b0000000-0000-4000-8000-0000000000c2', 'Cafe booking', NULL, 2, now() + interval '3 hours', 'confirmed', now() - interval '1 hour');

-- waitlist
INSERT INTO waitlist_entries (id, tenant_id, branch_id, customer_name, party_size, status, table_id, created_at, seated_at) VALUES
  ('a0000000-0000-4000-8000-000000000081', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000a1', 'Waiting 1', 2, 'waiting', NULL, now() - interval '20 minutes', NULL),
  ('a0000000-0000-4000-8000-000000000082', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000a1', 'Waiting 2', 4, 'waiting', NULL, now() - interval '10 minutes', NULL),
  ('a0000000-0000-4000-8000-000000000083', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000a1', 'Seated history', 2, 'seated', 'a0000000-0000-4000-8000-0000000000d5', now() - interval '2 days', now() - interval '2 days'),
  ('a0000000-0000-4000-8000-000000000084', 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000a1', 'Cancelled history', 2, 'cancelled', NULL, now() - interval '2 days', NULL),
  ('b0000000-0000-4000-8000-000000000085', 'b0000000-0000-4000-8000-000000000000', 'b0000000-0000-4000-8000-0000000000b1', 'Cafe waiting', 2, 'waiting', NULL, now() - interval '5 minutes', NULL);

-- permissions as the seed has them today (tables.manage for superadmin/owner/manager/cashier)
INSERT INTO permissions (name, resource, action, description) VALUES
  ('tables.manage', 'tables', 'manage', 'Manage tables, dine-in orders, reservations and waitlist')
ON CONFLICT (name) DO NOTHING;
INSERT INTO role_permissions (role, permission_key, is_granted) VALUES
  ('superadmin', 'tables.manage', true), ('owner', 'tables.manage', true),
  ('manager', 'tables.manage', true), ('cashier', 'tables.manage', true)
ON CONFLICT (role, permission_key) DO NOTHING;

-- custom tenant role "host" with tables.manage, and a per-user GRANT override
INSERT INTO roles (id, tenant_id, name, is_system) VALUES
  ('a0000000-0000-4000-8000-000000006601', 'a0000000-0000-4000-8000-000000000000', 'host', false);
INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES
  ('a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-000000006601', 'tables.manage', true);
INSERT INTO user_permissions_override (user_id, permission_key, action, is_active) VALUES
  ('a0000000-0000-4000-8000-000000007400', 'tables.manage', 'GRANT', true);
