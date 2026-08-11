import { Controller, Post, Body, UseGuards, Request, HttpCode, HttpStatus, ForbiddenException, BadRequestException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthGuard } from './auth.guard';
import { UsersService } from '../users/users.service';
import * as bcrypt from 'bcryptjs';

@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private usersService: UsersService
  ) {}

  @HttpCode(HttpStatus.OK)
  @Post('login')
  signIn(@Body() signInDto: Record<string, any>) {
    return this.authService.signIn(signInDto.username, signInDto.password);
  }

  @UseGuards(AuthGuard)
  @Post('register')
  async register(@Request() req, @Body() registerDto: Record<string, any>) {
    // Only level 3 can register others
    if (req.user.permission_level !== 3) {
      throw new ForbiddenException('Only level 3 users can register new accounts');
    }

    try {
      const hashedPassword = await bcrypt.hash(registerDto.password, 10);
      const result = await this.usersService.createUser({
        ...registerDto,
        password: hashedPassword
      });
      return { message: 'User created successfully', username: result.account.username };
    } catch (e) {
      throw new BadRequestException(e.message);
    }
  }
}
