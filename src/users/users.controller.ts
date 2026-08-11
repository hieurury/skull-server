import { Controller, Get, Patch, Delete, Body, Param, UseGuards, Request, ForbiddenException } from '@nestjs/common';
import { UsersService } from './users.service';
import { AuthGuard } from '../auth/auth.guard';

@UseGuards(AuthGuard)
@Controller('users')
export class UsersController {
  constructor(private usersService: UsersService) {}

  // Lấy thông tin cá nhân và hạn mức sử dụng hiện tại
  @Get('me')
  async getProfile(@Request() req) {
    const userDetail = await this.usersService.getUserAndCheckReset(req.user.sub);
    return {
      account: {
        id: req.user.sub,
        username: req.user.username,
      },
      user: userDetail?.user,
      usage: userDetail?.usage,
    };
  }

  // Cấp 1,2,3 có thể cập nhật thông tin cá nhân
  @Patch('me')
  async updateProfile(@Request() req, @Body() data: any) {
    if (req.user.permission_level === 0) {
      throw new ForbiddenException('Level 0 users cannot update their profile');
    }
    
    // Chỉ cho phép update một số field nhất định
    const allowedFields = {
      name: data.name,
      gender: data.gender,
      description: data.description,
    };

    // Xoá undefined keys
    Object.keys(allowedFields).forEach(key => allowedFields[key] === undefined && delete allowedFields[key]);

    return this.usersService.updateProfile(req.user.userId, allowedFields);
  }

  // Tự xoá tài khoản cá nhân (áp dụng cho mọi cấp độ)
  @Delete('me')
  async deleteMyAccount(@Request() req) {
    await this.usersService.deleteAccount(req.user.sub);
    return { message: 'Tài khoản của bạn đã được xoá thành công.' };
  }

  // --- CÁC ROUTE ADMIN DƯỚI ĐÂY CHỈ DÀNH CHO CẤP 3 ---
  
  // Xoá account
  @Delete(':accountId')
  async deleteAccount(@Request() req, @Param('accountId') accountId: string) {
    if (req.user.permission_level !== 3) throw new ForbiddenException();
    return this.usersService.deleteAccount(accountId);
  }

  // Đóng băng hoặc mở khoá account (body: { is_active: boolean })
  @Patch(':accountId/freeze')
  async freezeAccount(@Request() req, @Param('accountId') accountId: string, @Body('is_active') is_active: boolean) {
    if (req.user.permission_level !== 3) throw new ForbiddenException();
    return this.usersService.freezeAccount(accountId, is_active);
  }

  // Cộng/Trừ token và request (body: { tokens: number, requests: number })
  @Patch(':userId/usage')
  async addUsage(@Request() req, @Param('userId') userId: string, @Body() body: any) {
    if (req.user.permission_level !== 3) throw new ForbiddenException();
    
    const tokensDelta = body.tokens || 0;
    const requestDelta = body.requests || 0;

    return this.usersService.addUsage(userId, tokensDelta, requestDelta);
  }

  // Cập nhật Permission (body: { tokens: number, request: number, reset: string })
  @Patch('/permissions/:level')
  async updatePermission(@Request() req, @Param('level') level: string, @Body() body: any) {
    if (req.user.permission_level !== 3) throw new ForbiddenException();
    
    return this.usersService.updatePermission(parseInt(level, 10), body);
  }
}
