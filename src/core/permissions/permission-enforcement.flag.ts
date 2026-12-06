// Single reader of the hybrid-permissions cutover flag, shared by
// resolveUserPermission (what the guard enforces) and PermissionsService
// (what GET /auth/me shows), so the two can never read it differently.
export function enforceHybridPermissions(): boolean {
  return process.env.ENFORCE_HYBRID_PERMISSIONS === 'true';
}
