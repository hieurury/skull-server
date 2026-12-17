import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    if (context.switchToHttp().getRequest().user?.permission_level !== 3)
      throw new ForbiddenException(
        'Chỉ quản trị viên cấp 3 được vào khu vực này.',
      );
    return true;
  }
}
