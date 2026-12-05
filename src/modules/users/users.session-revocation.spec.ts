import { UsersService } from './users.service';
import { AuthControlService } from '../superadmin/services/auth-control.service';

const tenant = { tenantId: 't1' } as any;
const existing = {
  id: 'u2',
  name: 'N',
  email: 'e@x.y',
  role: 'cashier',
  is_active: true,
  attendance_enabled: true,
};

function build() {
  const repo: any = {
    findById: jest.fn().mockResolvedValue({ data: existing, error: null }),
    update: jest.fn().mockResolvedValue({ data: { ...existing }, error: null }),
    softDelete: jest.fn().mockResolvedValue({ error: null }),
    revokeAttendanceAccess: jest.fn().mockResolvedValue(undefined),
    findBranchOf: jest.fn().mockResolvedValue(null),
  };
  const auth: any = {
    revokeAllSessionsForUser: jest.fn().mockResolvedValue(0),
  };
  const audit: any = { log: jest.fn().mockResolvedValue(undefined) };
  const revocation = {
    revoke: jest.fn().mockResolvedValue(undefined),
    clear: jest.fn().mockResolvedValue(undefined),
  };
  const svc = new UsersService(
    repo,
    audit,
    {} as any,
    auth,
    { invalidateUser: jest.fn() } as any,
    { assertActiveBranch: jest.fn() } as any,
    revocation as any,
  );
  return { svc, revocation };
}

describe('session revocation on disable / delete / re-enable', () => {
  it('soft delete flags the user', async () => {
    const { svc, revocation } = build();
    await svc.remove('u2', tenant, 'actor');
    expect(revocation.revoke).toHaveBeenCalledWith('u2');
  });

  it('disabling a user flags them; re-enabling clears the flag', async () => {
    const off = build();
    await off.svc.update('u2', { is_active: false }, tenant, 'actor');
    expect(off.revocation.revoke).toHaveBeenCalledWith('u2');
    expect(off.revocation.clear).not.toHaveBeenCalled();

    const on = build();
    await on.svc.update('u2', { is_active: true }, tenant, 'actor');
    expect(on.revocation.clear).toHaveBeenCalledWith('u2');
    expect(on.revocation.revoke).not.toHaveBeenCalled();
  });

  it('an update that does not touch is_active leaves the flag alone', async () => {
    const { svc, revocation } = build();
    await svc.update('u2', { name: 'X' }, tenant, 'actor');
    expect(revocation.revoke).not.toHaveBeenCalled();
    expect(revocation.clear).not.toHaveBeenCalled();
  });
});

describe('superadmin toggleActive', () => {
  const make = () => {
    const chain: any = {
      update: jest.fn().mockReturnThis(),
      eq: jest.fn().mockResolvedValue({ error: null, count: 1 }),
    };
    const supabase: any = { from: jest.fn().mockReturnValue(chain) };
    const revocation = {
      revoke: jest.fn().mockResolvedValue(undefined),
      clear: jest.fn().mockResolvedValue(undefined),
    };
    return {
      svc: new AuthControlService(supabase, revocation as any),
      revocation,
    };
  };

  it('deactivate flags, activate clears', async () => {
    const a = make();
    await a.svc.toggleActive('u9', false);
    expect(a.revocation.revoke).toHaveBeenCalledWith('u9');
    const b = make();
    await b.svc.toggleActive('u9', true);
    expect(b.revocation.clear).toHaveBeenCalledWith('u9');
  });
});
