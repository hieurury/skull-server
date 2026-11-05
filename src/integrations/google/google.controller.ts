import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../auth/auth.guard';
import { principalFromRequest } from '../../auth/execution-context';
import { GoogleService } from './google.service';
const COOKIE = 'skull_google_oauth_state';
const COOKIE_PATH = '/integrations/google/callback';
@Controller('integrations/google')
export class GoogleController {
  constructor(private readonly service: GoogleService) {}
  @Get()
  @UseGuards(AuthGuard)
  list(@Req() req: any) {
    return this.service.list(principalFromRequest(req.user));
  }
  @Post('authorize')
  @UseGuards(AuthGuard)
  @Header('Cache-Control', 'no-store')
  async authorize(
    @Req() req: any,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: any,
  ) {
    const result = await this.service.start(
      principalFromRequest(req.user),
      body,
    );
    res.cookie(COOKIE, result.state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: result.secureCookie,
      path: COOKIE_PATH,
      maxAge: 600000,
    });
    return { authorizationUrl: result.url, expiresInSeconds: 600 };
  }
  @Get('callback')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  async callback(
    @Query() query: unknown,
    @Req() req: any,
    @Res({ passthrough: true }) res: any,
  ) {
    // No cookie-parser dependency: accept only our exact cookie and URL-safe value.
    const raw =
      typeof req.headers.cookie === 'string' ? req.headers.cookie : '';
    const state = raw
      .split(';')
      .map((v: string) => v.trim())
      .find((v: string) => v.startsWith(`${COOKIE}=`))
      ?.slice(COOKIE.length + 1);
    res.clearCookie(COOKIE, { path: COOKIE_PATH });
    return this.service.callback(query, state);
  }
  @Delete(':id')
  @UseGuards(AuthGuard)
  disconnect(@Req() req: any, @Param('id') id: string) {
    return this.service.disconnect(principalFromRequest(req.user), id);
  }
}
