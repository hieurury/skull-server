import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { principalFromRequest } from '../auth/execution-context';
import { WorkspacesService } from './workspaces.service';
@Controller('workspaces')
@UseGuards(AuthGuard)
export class WorkspacesController {
  constructor(private readonly service: WorkspacesService) {}
  @Post() create(@Req() req: any, @Body() body: unknown) {
    return this.service.create(principalFromRequest(req.user), body);
  }
  @Get() list(@Req() req: any) {
    return this.service.list(principalFromRequest(req.user));
  }
  @Get(':id') get(@Req() req: any, @Param('id') id: string) {
    return this.service.requireMember(principalFromRequest(req.user), id);
  }
  @Put(':id/members') setMember(
    @Req() req: any,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.service.setMember(principalFromRequest(req.user), id, body);
  }
  @Delete(':id/members/:userId') removeMember(
    @Req() req: any,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ) {
    return this.service.removeMember(
      principalFromRequest(req.user),
      id,
      userId,
    );
  }
}
