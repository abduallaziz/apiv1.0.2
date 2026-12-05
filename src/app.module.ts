import {
  Module,
  MiddlewareConsumer,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { BranchScopeInterceptor } from './core/security/branch-scope.interceptor';
import { ScheduleModule } from '@nestjs/schedule';
import { createThrottlers } from './core/security/throttler.config';
import { RedisThrottlerStorage } from './core/security/redis-throttler.storage';
import { TenantThrottlerGuard } from './core/security/tenant-throttler.guard';
import { IpMiddleware } from './core/security/ip.middleware';
import { SupabaseModule } from './shared/supabase/supabase.module';
import { StorageModule } from './shared/storage/storage.module';
import { TenantSessionModule } from './core/tenant/tenant-session.module';
import { SecurityModule } from './core/security/security.module';
import { PermissionsModule } from './core/permissions/permissions.module';
import { PricingModule } from './core/pricing/pricing.module';
import { FeatureFlagsModule } from './core/feature-flags/feature-flags.module';
import { CoreAuthModule } from './core/auth/auth.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { BranchesModule } from './modules/branches/branches.module';
import { ActivityProfilesModule } from './modules/activity-profiles/activity-profiles.module';
import { ItemsModule } from './modules/items/items.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { ManufacturingModule } from './modules/manufacturing/manufacturing.module';
import { QualityModule } from './modules/quality/quality.module';
import { ScannerModule } from './modules/scanner/scanner.module';
import { OwnershipModule } from './modules/ownership/ownership.module';
import { PurchasingModule } from './modules/purchasing/purchasing.module';
import { InvoicesModule } from './modules/invoices/invoices.module';
import { SalesReturnsModule } from './modules/sales-returns/sales-returns.module';
import { WashQueueModule } from './modules/wash-queue/wash-queue.module';
import { AccountingModule } from './modules/accounting/accounting.module';
import { ShiftsModule } from './modules/shifts/shifts.module';
import { PosRegistersModule } from './modules/pos-registers/pos-registers.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { ExpensesV2Module } from './modules/expenses-v2/expenses-v2.module';
import { CustomersModule } from './modules/customers/customers.module';
import { HrModule } from './modules/hr/hr.module';
import { AccessControlModule } from './modules/access-control/access-control.module';
import { TablesModule } from './modules/tables/tables.module';
import { BookingModule } from './modules/booking/booking.module';
import { WhatsAppModule } from './modules/whatsapp/whatsapp.module';
import { CouponsModule } from './modules/coupons/coupons.module';
import { RewardsModule } from './modules/rewards/rewards.module';
import { NotePresetsModule } from './modules/note-presets/note-presets.module';
import { BillingModule } from './core/billing/billing.module';
import { PlansModule } from './modules/plans/plans.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SuperAdminModule } from './modules/superadmin/superadmin.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { PrintModule } from './modules/print/print.module';
import { ZatcaModule } from './modules/zatca/zatca.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { QueueModule } from './core/queue/queue.module';
import { OutboxModule } from './core/outbox/outbox.module';
import { NotificationModule } from './core/notification/notification.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { I18nModule } from './core/i18n/i18n.module';
import { LoggerModule } from './core/logger/logger.module';
import { MetricsModule } from './core/metrics/metrics.module';
import { BackupModule } from './core/backup/backup.module';
import { SecretsModule } from './core/secrets/secrets.module';
import { envValidationSchema } from './core/secrets/config/env.validation';
import {
  RedisCacheModule,
  REDIS_CLIENT,
} from './core/cache/redis-cache.module';
import { PerfTrackingModule } from './core/perf/perf-tracking.module';
import { AiUsageTrackingModule } from './core/ai-usage/ai-usage-tracking.module';
import Redis from 'ioredis';
import { RootController } from './root.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envValidationSchema,
      validationOptions: {
        abortEarly: false,
        allowUnknown: true,
      },
    }),
    RedisCacheModule,
    ThrottlerModule.forRootAsync({
      imports: [RedisCacheModule],
      inject: [REDIS_CLIENT],
      useFactory: (redis: Redis) => ({
        throttlers: createThrottlers(redis),
        storage: new RedisThrottlerStorage(redis),
      }),
    }),
    ScheduleModule.forRoot(),
    SecretsModule,
    PerfTrackingModule,
    AiUsageTrackingModule,
    LoggerModule,
    SupabaseModule,
    StorageModule,
    TenantSessionModule,
    SecurityModule,
    PermissionsModule,
    PricingModule,
    FeatureFlagsModule,
    CoreAuthModule,
    BillingModule,
    AuthModule,
    UsersModule,
    BranchesModule,
    ActivityProfilesModule,
    ItemsModule,
    InventoryModule,
    ManufacturingModule,
    QualityModule,
    ScannerModule,
    OwnershipModule,
    PurchasingModule,
    InvoicesModule,
    SalesReturnsModule,
    WashQueueModule,
    AccountingModule,
    ShiftsModule,
    PosRegistersModule,
    ExpensesModule,
    ExpensesV2Module,
    CustomersModule,
    HrModule,
    AccessControlModule,
    TablesModule,
    BookingModule,
    WhatsAppModule,
    CouponsModule,
    RewardsModule,
    NotePresetsModule,
    PlansModule,
    SubscriptionsModule,
    ReportsModule,
    SuperAdminModule,
    TenantsModule,
    PrintModule,
    ZatcaModule,
    DocumentsModule,
    PaymentsModule,
    QueueModule,
    OutboxModule,
    NotificationModule,
    NotificationsModule,
    I18nModule,
    MetricsModule,
    BackupModule,
  ],
  controllers: [RootController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: TenantThrottlerGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: BranchScopeInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(IpMiddleware)
      .forRoutes({ path: '*path', method: RequestMethod.ALL });
  }
}
