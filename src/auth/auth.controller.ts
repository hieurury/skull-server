import { Get, Header } from '@nestjs/common';
import { RecoveryService } from './recovery.service';
import { Res } from '@nestjs/common';
import type { Response } from 'express';
import { PasswordService } from './password.service';
import { checkPassword } from './password-policy';
import { throttleAuth, clientAddress } from './auth-throttle';
import {
  Controller,
  Post,
  Body,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthGuard } from './auth.guard';
import { UsersService } from '../users/users.service';
import * as bcrypt from 'bcryptjs';

@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private usersService: UsersService,
    private passwords: PasswordService,
    private recovery: RecoveryService,
  ) {}

  @HttpCode(HttpStatus.OK)
  @Post('login')
  signIn(@Body() signInDto: Record<string, any>, @Request() req) {
    throttleAuth(clientAddress(req), 'login');
    return this.authService.signIn(signInDto.username, signInDto.password);
  }

  @UseGuards(AuthGuard)
  @Post('register')
  async register(@Request() req, @Body() registerDto: Record<string, any>) {
    // Only level 3 can register others
    if (req.user.permission_level !== 3) {
      throw new ForbiddenException(
        'Only level 3 users can register new accounts',
      );
    }

    try {
      checkPassword(registerDto.password);
      if (
        typeof registerDto.username !== 'string' ||
        !/^[A-Za-z0-9_.-]{3,64}$/.test(registerDto.username) ||
        typeof registerDto.name !== 'string' ||
        !registerDto.name.trim() ||
        registerDto.name.length > 120 ||
        !Number.isInteger(registerDto.permission_level) ||
        registerDto.permission_level < 0 ||
        registerDto.permission_level > 3
      )
        throw new BadRequestException('Thông tin tài khoản chưa hợp lệ.');
      const hashedPassword = await bcrypt.hash(registerDto.password, 10);
      const result = await this.usersService.createUser({
        username: registerDto.username,
        name: registerDto.name,
        permission_level: registerDto.permission_level,
        password: hashedPassword,
      });
      return {
        message: 'User created successfully',
        username: result.account.username,
      };
    } catch (e) {
      throw new BadRequestException(e.message);
    }
  }
  @HttpCode(200)
  @Post('session')
  async session(
    @Body() body: any,
    @Request() req,
    @Res({ passthrough: true }) res: Response,
  ) {
    throttleAuth(clientAddress(req), 'login');
    const result = await this.authService.signIn(
      body?.username,
      body?.password,
    );
    res.cookie('skull_session', result.access_token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
      path: '/',
      maxAge: 86400000,
    });
    res.setHeader('Cache-Control', 'no-store');
    return { ok: true };
  }
  @HttpCode(200)
  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie('skull_session', {
      path: '/',
      httpOnly: true,
      sameSite: 'strict',
    });
    return { ok: true };
  }
  @UseGuards(AuthGuard)
  @Post('change-password')
  async changePassword(
    @Request() req,
    @Body() body: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    throttleAuth(clientAddress(req), 'password');
    const result = await this.passwords.change(
      req.user.sub,
      body?.currentPassword,
      body?.password,
    );
    res.clearCookie('skull_session', { path: '/' });
    return result;
  }
  @HttpCode(200)
  @Post('reset-password')
  resetPassword(@Request() req, @Body() body: any) {
    throttleAuth(clientAddress(req), 'reset');
    return this.passwords.reset(body?.token, body?.password);
  }
  @UseGuards(AuthGuard)
  @Get('recovery-email')
  @Header('Cache-Control', 'no-store')
  recoveryState(@Request() req) {
    return this.recovery.state(req.user.sub);
  }

  @UseGuards(AuthGuard)
  @Post('recovery-email')
  @HttpCode(200)
  requestRecoveryEmail(@Request() req, @Body() body: any) {
    throttleAuth(clientAddress(req), 'verify-email');
    return this.recovery.requestVerification(
      req.user.sub,
      body?.email,
      body?.currentPassword,
    );
  }
  @Post('verify-recovery-email')
  @HttpCode(200)
  verifyRecoveryEmail(@Request() req, @Body() body: any) {
    throttleAuth(clientAddress(req), 'verify-token');
    return this.recovery.verify(body?.token);
  }
  @Post('forgot-password')
  @HttpCode(200)
  async forgotPassword(
    @Request() req,
    @Body() body: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    throttleAuth(clientAddress(req), 'forgot-password');
    res.setHeader('Cache-Control', 'no-store');
    return this.recovery.forgot(body?.identifier);
  }
}
