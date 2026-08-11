import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards, Req } from '@nestjs/common';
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
    const userId = req.user.userId;
    return this.plansService.createPlan(userId, dto);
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
    const userId = req.user.userId;
    return this.plansService.createPlanWithTasks(userId, dto);
  }

  @Get()
  async findAll(@Req() req: any, @Query('status') status?: string, @Query('search') search?: string) {
    const userId = req.user.userId;
    return this.plansService.findAll(userId, { status, search });
  }

  @Get(':id')
  async findOne(@Req() req: any, @Param('id') id: string) {
    const userId = req.user.userId;
    return this.plansService.findOne(userId, id);
  }

  @Patch(':id')
  async update(@Req() req: any, @Param('id') id: string, @Body() dto: UpdatePlanDto) {
    const userId = req.user.userId;
    return this.plansService.update(userId, id, dto);
  }

  @Post(':id/tasks')
  async addTask(@Req() req: any, @Param('id') planId: string, @Body() body: { taskId: string; note?: string }) {
    const userId = req.user.userId;
    return this.plansService.addTaskToPlan(userId, planId, body.taskId, body.note);
  }

  @Delete(':id/tasks/:taskId')
  async removeTask(@Req() req: any, @Param('id') planId: string, @Param('taskId') taskId: string) {
    const userId = req.user.userId;
    return this.plansService.removeTaskFromPlan(userId, planId, taskId);
  }

  @Patch(':id/reorder')
  async reorderTasks(
    @Req() req: any,
    @Param('id') planId: string,
    @Body() body: { items: { taskId: string; order: number }[] },
  ) {
    const userId = req.user.userId;
    return this.plansService.reorderTasks(userId, planId, body.items);
  }

  @Delete(':id')
  async remove(@Req() req: any, @Param('id') id: string, @Query('deleteTasks') deleteTasks?: string) {
    const userId = req.user.userId;
    return this.plansService.remove(userId, id, deleteTasks === 'true');
  }
}
