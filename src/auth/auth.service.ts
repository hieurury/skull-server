import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
  ) {}

  async signIn(username: string, pass: string) {
    if (
      typeof username !== 'string' ||
      !username.trim() ||
      username.length > 200 ||
      typeof pass !== 'string' ||
      pass.length > 1000
    )
      throw new UnauthorizedException('Sai tên đăng nhập hoặc mật khẩu');
    const account = await this.usersService.findAccountByUsername(username);
    if (!account || !account.password) {
      throw new UnauthorizedException('Sai tên đăng nhập hoặc mật khẩu');
    }
    if (!account.is_active) {
      throw new UnauthorizedException(
        'Tài khoản đã bị đóng băng hoặc ngưng hoạt động',
      );
    }
    const isMatch = await bcrypt.compare(pass, account.password);
    if (!isMatch) {
      throw new UnauthorizedException('Sai tên đăng nhập hoặc mật khẩu');
    }

    // Get user details to put in payload
    const userDetail = await this.usersService.getUserAndCheckReset(
      account._id.toString(),
    );

    const payload = {
      sub: account._id.toString(),
      ver: account.authVersion || 0,
      username: account.username,
      userId: userDetail?.user?._id?.toString(),
      permission_level: userDetail?.user?.permission_level ?? 0,
      name: userDetail?.user?.name,
    };

    return {
      access_token: await this.jwtService.signAsync(payload),
    };
  }
}
