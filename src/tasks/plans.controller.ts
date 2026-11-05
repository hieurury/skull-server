import { principalFromRequest } from '../auth/execution-context';
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';
import { PlansService } from './plans.service';
import { CreatePlanDto } from './dto/create-plan.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { AuthGuard } from '../auth/auth.guard';

@Controller('plans')
@UseGuards(AuthGuard)
export class PlansController {
  constructor(private readonly plansService: PlansService) {}

  @Post()
  async create(@Req() req: any, @Body() dto: CreatePlanDto) {
    const actor = principalFromRequest(req.user);
    return this.plansService.createPlan(actor, dto);
  }

  @Post('with-tasks')
  async createWithTasks(
    @Req() req: any,
    @Body()
    dto: {
      title: string;
      description?: string;
      startDate?: string;
      targetDate?: string;
      status?: 'active' | 'completed' | 'archived';
      tasks: any[];
    },
  ) {
    const actor = principalFromRequest(req.user);
    return this.plansService.createPlanWithTasks(actor, dto);
  }

  @Get()
  async findAll(
    @Req() req: any,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    const actor = principalFromRequest(req.user);
    return this.plansService.findAll(actor, { status, search });
  }

  @Get(':id')
  async findOne(@Req() req: any, @Param('id') id: string) {
    const actor = principalFromRequest(req.user);
    return this.plansService.findOne(actor, id);
  }

  @Patch(':id')
  async update(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: UpdatePlanDto,
  ) {
    const actor = principalFromRequest(req.user);
    return this.plansService.update(actor, id, dto);
  }

  @Post(':id/tasks')
  async addTask(
    @Req() req: any,
    @Param('id') planId: string,
    @Body() body: { taskId: string; note?: string },
  ) {
    const actor = principalFromRequest(req.user);
    return this.plansService.addTaskToPlan(
      actor,
      planId,
      body.taskId,
      body.note,
    );
  }

  @Delete(':id/tasks/:taskId')
  async removeTask(
    @Req() req: any,
    @Param('id') planId: string,
    @Param('taskId') taskId: string,
  ) {
    const actor = principalFromRequest(req.user);
    return this.plansService.removeTaskFromPlan(actor, planId, taskId);
  }

  @Patch(':id/reorder')
  async reorderTasks(
    @Req() req: any,
    @Param('id') planId: string,
    @Body() body: { items: { taskId: string; order: number }[] },
  ) {
    const actor = principalFromRequest(req.user);
    return this.plansService.reorderTasks(actor, planId, body.items);
  }

  @Delete(':id')
  async remove(
    @Req() req: any,
    @Param('id') id: string,
    @Query('deleteTasks') deleteTasks?: string,
  ) {
    const actor = principalFromRequest(req.user);
    return this.plansService.remove(actor, id, deleteTasks === 'true');
  }
}
