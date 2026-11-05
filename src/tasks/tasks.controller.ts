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
import { TasksService } from './tasks.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { AuthGuard } from '../auth/auth.guard';

@Controller('tasks')
@UseGuards(AuthGuard)
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Post()
  async create(@Req() req: any, @Body() dto: CreateTaskDto) {
    const actor = principalFromRequest(req.user);
    return this.tasksService.createTask(actor, dto);
  }

  @Get()
  async findAll(
    @Req() req: any,
    @Query('type') type?: string,
    @Query('status') status?: string,
    @Query('date') date?: string,
    @Query('planId') planId?: string,
    @Query('search') search?: string,
  ) {
    const actor = principalFromRequest(req.user);
    return this.tasksService.findAll(actor, {
      type,
      status,
      date,
      planId,
      search,
    });
  }

  @Get(':id')
  async findOne(@Req() req: any, @Param('id') id: string) {
    const actor = principalFromRequest(req.user);
    return this.tasksService.findOne(actor, id);
  }

  @Patch(':id')
  async update(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: UpdateTaskDto,
  ) {
    const actor = principalFromRequest(req.user);
    return this.tasksService.update(actor, id, dto);
  }

  @Delete(':id')
  async remove(@Req() req: any, @Param('id') id: string) {
    const actor = principalFromRequest(req.user);
    return this.tasksService.remove(actor, id);
  }
}
