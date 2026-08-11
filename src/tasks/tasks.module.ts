import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Task, TaskSchema } from './schemas/task.schema';
import { Plan, PlanSchema } from './schemas/plan.schema';
import { TasksService } from './tasks.service';
import { PlansService } from './plans.service';
import { TasksController } from './tasks.controller';
import { PlansController } from './plans.controller';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Task.name, schema: TaskSchema },
      { name: Plan.name, schema: PlanSchema },
    ]),
    forwardRef(() => AuthModule),
    forwardRef(() => UsersModule),
  ],
  controllers: [TasksController, PlansController],
  providers: [TasksService, PlansService],
  exports: [TasksService, PlansService, MongooseModule],
})
export class TasksModule {}
