import { jwtTtlSeconds } from './jwt-policy';
import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../users/users.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private jwtService: JwtService,
    private configService: ConfigService,
    private usersService: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const bearer = this.extractTokenFromHeader(request);
    const cookie = request.headers.cookie
      ?.split(';')
      .map((x: string) => x.trim())
      .find((x: string) => x.startsWith('skull_session='))
      ?.slice(14);
    const token = bearer || cookie;
    if (
      !bearer &&
      cookie &&
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method)
    ) {
      const origin = request.headers.origin;
      const allowed = new Set(
        [
          process.env.APP_PUBLIC_URL,
          'http://' + request.headers.host,
          'https://' + request.headers.host,
        ].filter(Boolean),
      );
      if (!origin || !allowed.has(origin))
        throw new UnauthorizedException('Yêu cầu không hợp lệ.');
    }
    if (!token) {
      throw new UnauthorizedException('Missing authorization token');
    }
    try {
      const payload = await this.jwtService.verifyAsync(token, {
        secret: this.configService.get<string>('JWT_SECRET'),
        maxAge: jwtTtlSeconds(this.configService),
      });

      // Kiểm tra xem account có tồn tại và active không
      const account = await this.usersService.accountModel
        .findById(payload.sub)
        .exec();
      if (!account || !account.is_active) {
        throw new UnauthorizedException(
          'Account is inactive, frozen or deleted',
        );
      }

      if ((payload.ver || 0) !== (account.authVersion || 0))
        throw new UnauthorizedException(
          'Mật khẩu đã thay đổi. Vui lòng đăng nhập lại.',
        );

      // Lấy thông tin user mới nhất & tự động trigger daily reset nếu có
      const userDetail = await this.usersService.getUserAndCheckReset(
        account._id.toString(),
      );
      if (!userDetail || !userDetail.user) {
        throw new UnauthorizedException('User profile not found');
      }

      request['user'] = {
        sub: account._id.toString(),
        username: account.username,
        userId: userDetail.user._id.toString(),
        permission_level: userDetail.user.permission_level,
        name: userDetail.user.name,
        user: userDetail.user,
        usage: userDetail.usage,
      };
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        throw err;
      }
      throw new UnauthorizedException(
        err?.message ?? 'Invalid or expired token',
      );
    }
    return true;
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
