import {
  Controller,
  Get,
  Patch,
  Post,
  Body,
  Param,
  Request,
  UseGuards,
  Header,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';
import { UsersService } from '../users/users.service';
import { principalFromRequest } from '../auth/execution-context';
@UseGuards(AuthGuard, AdminGuard)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly users: UsersService,
  ) {}
  @Get('overview') @Header('Cache-Control', 'no-store') overview() {
    return this.admin.overview();
  }
  @Get('users') @Header('Cache-Control', 'no-store') listUsers() {
    return this.users.getAllUsers();
  }
  @Get('agents') @Header('Cache-Control', 'no-store') listAgents() {
    return this.admin.listAgents();
  }
  @Patch('agents/:name') updateAgent(
    @Request() req,
    @Param('name') name: string,
    @Body() body: unknown,
  ) {
    return this.admin.updateAgent(principalFromRequest(req.user), name, body);
  }
  @Patch('users/:id') updateUser(
    @Request() req,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.admin.updateUser(principalFromRequest(req.user), id, body);
  }
  @Post('users/:id/reset-link') recovery(
    @Request() req,
    @Param('id') id: string,
  ) {
    return this.admin.recovery(principalFromRequest(req.user), id);
  }
}
