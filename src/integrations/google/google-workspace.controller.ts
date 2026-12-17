import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../../auth/auth.guard';
import { principalFromRequest } from '../../auth/execution-context';
import { validate } from '../../tasks/input-validation';
import { GoogleWorkspaceService } from './google-workspace.service';
@Controller('integrations/google/:connectionId/workspace')
@UseGuards(AuthGuard)
export class GoogleWorkspaceController {
  constructor(private readonly workspace: GoogleWorkspaceService) {}
  @Post('read')
  @Header('Cache-Control', 'no-store')
  read(
    @Req() req: any,
    @Param('connectionId') id: string,
    @Body() body: unknown,
  ) {
    return this.workspace.read(principalFromRequest(req.user), id, body);
  }
  @Post('prepare')
  @Header('Cache-Control', 'no-store')
  prepare(
    @Req() req: any,
    @Param('connectionId') id: string,
    @Body() body: unknown,
  ) {
    return this.workspace.prepare(principalFromRequest(req.user), id, body);
  }
  @Post('confirm')
  @Header('Cache-Control', 'no-store')
  confirm(
    @Req() req: any,
    @Param('connectionId') id: string,
    @Body() body: unknown,
  ) {
    const { confirmation } = validate(
      z.object({ confirmation: z.string() }).strict(),
      body,
    );
    return this.workspace.confirm(
      principalFromRequest(req.user),
      id,
      confirmation,
    );
  }
  @Get('picker')
  @Header('Cache-Control', 'no-store')
  picker(@Req() req: any, @Param('connectionId') id: string) {
    return this.workspace.picker(principalFromRequest(req.user), id);
  }
}
