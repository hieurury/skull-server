import { Body, Controller, Header, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { principalFromRequest } from '../auth/execution-context';
import { TelegramLinksService } from './telegram-links.service';
@Controller('integrations/telegram')
@UseGuards(AuthGuard)
export class TelegramController {
  constructor(private readonly links: TelegramLinksService) {}
  @Post('link-code')
  @Header('Cache-Control', 'no-store')
  issue(@Req() req: any, @Body() body: unknown) {
    return this.links.issue(principalFromRequest(req.user), body);
  }
}
