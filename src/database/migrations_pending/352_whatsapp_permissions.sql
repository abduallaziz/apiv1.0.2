-- 352_whatsapp_permissions.sql   (PENDING — dev/test only). DESIGN_WHATSAPP_PHASE5 v4.2 §14 (phase B keys).
-- Additive. Platform administration uses resource 'superadmin' so tenant owners never inherit it
-- ("owner has everything" excludes resource = 'superadmin'). Sensitive tenant keys by ROLE NAME only.

INSERT INTO permissions (name, resource, action, description) VALUES
  ('whatsapp.view',            'whatsapp',   'view',     'WhatsApp status, wallet, purchases and usage (all branches)'),
  ('whatsapp.view.branch',     'whatsapp',   'view',     'WhatsApp usage of own branch only'),
  ('whatsapp.manage',          'whatsapp',   'manage',   'Connect / disconnect, enable, events, limits, low-balance threshold'),
  ('whatsapp.purchase',        'whatsapp',   'purchase', 'Buy WhatsApp credit and request refunds'),
  ('platform.whatsapp.manage', 'superadmin', 'manage',   'Sefay admin: gates, rates, packages, tax policy, adjustments, refunds, incidents')
ON CONFLICT (name) DO NOTHING;

INSERT INTO role_permissions (role, permission_key, is_granted) VALUES
  ('superadmin', 'whatsapp.view',            true),
  ('superadmin', 'whatsapp.view.branch',     true),
  ('superadmin', 'whatsapp.manage',          true),
  ('superadmin', 'whatsapp.purchase',        true),
  ('superadmin', 'platform.whatsapp.manage', true),
  ('owner',      'whatsapp.view',            true),
  ('owner',      'whatsapp.manage',          true),
  ('owner',      'whatsapp.purchase',        true),
  ('manager',    'whatsapp.view',            true),
  ('manager',    'whatsapp.view.branch',     true)
ON CONFLICT (role, permission_key) DO NOTHING;

-- ROLLBACK (down): DELETE FROM permissions WHERE name LIKE 'whatsapp.%' OR name = 'platform.whatsapp.manage';
