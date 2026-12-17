import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { AdminGuard } from './admin.guard';
import {
  ManagedAgent,
  ManagedAgentSchema,
  AdminAudit,
  AdminAuditSchema,
} from './admin.schema';
import { PortalController, DashboardAccessGuard } from './portal.controller';
@Module({
  imports: [
    AuthModule,
    UsersModule,
    MongooseModule.forFeature([
      { name: ManagedAgent.name, schema: ManagedAgentSchema },
      { name: AdminAudit.name, schema: AdminAuditSchema },
    ]),
  ],
  providers: [AdminService, AdminGuard, DashboardAccessGuard],
  controllers: [AdminController, PortalController],
})
export class AdminModule {}
