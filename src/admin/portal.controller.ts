import {
  Controller,
  Get,
  Res,
  Request,
  Injectable,
  CanActivate,
  ExecutionContext,
  UseGuards,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import type { Response } from 'express';
import { randomBytes } from 'crypto';
import { AuthGuard } from '../auth/auth.guard';
import { AdminGuard } from './admin.guard';
import {
  verifyEmailPage,
  loginPage,
  accountPage,
  passwordPage,
  dashboardPage,
} from './portal-pages';
@Injectable()
export class DashboardAccessGuard implements CanActivate {
  constructor(
    private readonly auth: AuthGuard,
    private readonly admin: AdminGuard,
  ) {}
  async canActivate(context: ExecutionContext) {
    try {
      await this.auth.canActivate(context);
      this.admin.canActivate(context);
      return true;
    } catch (e) {
      if (
        !(e instanceof UnauthorizedException) &&
        !(e instanceof ForbiddenException)
      )
        throw e;
      context
        .switchToHttp()
        .getResponse()
        .redirect(
          '/login' + (e instanceof ForbiddenException ? '?denied=1' : ''),
        );
      return false;
    }
  }
}
export function portalResponse(
  res: Response,
  render: (nonce: string) => string,
) {
  const nonce = randomBytes(18).toString('base64');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Security-Policy',
    `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
  );
  return res.type('html').send(render(nonce));
}
@Controller()
export class PortalController {
  @Get() root(@Res() res: Response) {
    return res.redirect('/login');
  }
  @Get('login') login(@Res() res: Response) {
    return portalResponse(res, loginPage);
  }
  @UseGuards(AuthGuard)
  @Get('account')
  account(@Res() res: Response) {
    return portalResponse(res, accountPage);
  }
  @UseGuards(AuthGuard)
  @Get('change-password')
  change(@Res() res: Response) {
    return portalResponse(res, (n) => passwordPage(n, 'change'));
  }
  @Get('forgot-password') forgot(@Res() res: Response) {
    return portalResponse(res, (n) => passwordPage(n, 'forgot'));
  }
  @Get('verify-email') verifyEmail(@Res() res: Response) {
    return portalResponse(res, verifyEmailPage);
  }
  @Get('reset-password') reset(@Res() res: Response) {
    return portalResponse(res, (n) => passwordPage(n, 'reset'));
  }
  @UseGuards(DashboardAccessGuard)
  @Get('dashboard')
  dashboard(@Res() res: Response) {
    return portalResponse(res, dashboardPage);
  }
}
