import { Global, Module } from '@nestjs/common';
import { BranchValidatorService } from './branch-validator.service';
import { BranchAuthorizationService } from './branch-authorization.service';
import { BranchScopeInterceptor } from './branch-scope.interceptor';
import { TenantIsolationService } from './tenant-isolation.service';
import { EntitlementsService } from './entitlements.service';
import { InvoiceViewScopeService } from './invoice-view-scope';
import { SupabaseModule } from '../../shared/supabase/supabase.module';

@Global()
@Module({
  imports: [SupabaseModule],
  providers: [
    BranchValidatorService,
    BranchAuthorizationService,
    BranchScopeInterceptor,
    TenantIsolationService,
    EntitlementsService,
    InvoiceViewScopeService,
  ],
  exports: [
    BranchValidatorService,
    BranchAuthorizationService,
    BranchScopeInterceptor,
    TenantIsolationService,
    EntitlementsService,
    InvoiceViewScopeService,
  ],
})
export class SecurityModule {}
