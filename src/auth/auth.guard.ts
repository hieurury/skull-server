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
    const token = this.extractTokenFromHeader(request);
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
