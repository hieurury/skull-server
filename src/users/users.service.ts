import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as bcrypt from 'bcryptjs';
import { Account } from './schemas/account.schema';
import { User } from './schemas/user.schema';
import { Usage } from './schemas/usage.schema';
import { Permission } from './schemas/permission.schema';

@Injectable()
export class UsersService {
  public static instance: UsersService | null = null;

  constructor(
    @InjectModel(Account.name) public accountModel: Model<Account>,
    @InjectModel(User.name) public userModel: Model<User>,
    @InjectModel(Usage.name) public usageModel: Model<Usage>,
    @InjectModel(Permission.name) public permissionModel: Model<Permission>,
  ) {
    UsersService.instance = this;
  }

  async findAccountByUsername(username: string) {
    return this.accountModel.findOne({ username }).exec();
  }

  async getAllUsers() {
    const users: any[] = await this.userModel.find().lean().exec();
    const result: any[] = [];
    for (const u of users) {
      const account = await this.accountModel.findById(u.accountId).select('-password').lean().exec();
      const usage = await this.usageModel.findOne({ userId: u._id }).lean().exec();
      result.push({
        account: account ? {
          id: account._id.toString(),
          username: account.username,
          is_active: account.is_active,
        } : null,
        user: {
          id: u._id.toString(),
          name: u.name,
          gender: u.gender,
          permission_level: u.permission_level,
          description: u.description,
          createdAt: u.createdAt,
        },
        usage: usage ? {
          tokens_per_day: usage.tokens_per_day,
          request_per_day: usage.request_per_day,
          current_tokens: usage.current_tokens,
          current_request: usage.current_request,
          last_reset: usage.last_reset,
        } : null,
      });
    }
    return result;
  }

  async getUserByIdOrUsername(query: string) {
    let user: any = null;
    if (Types.ObjectId.isValid(query)) {
      const objId = new Types.ObjectId(query);
      user = await this.userModel.findOne({ $or: [{ _id: objId }, { accountId: objId }] }).lean().exec();
    }
    if (!user) {
      const acc = await this.accountModel.findOne({ username: query }).lean().exec();
      if (acc) {
        user = await this.userModel.findOne({ accountId: acc._id }).lean().exec();
      }
    }
    if (!user) return null;

    const account = await this.accountModel.findById(user.accountId).select('-password').lean().exec();
    const usage = await this.usageModel.findOne({ userId: user._id }).lean().exec();
    const permission = await this.permissionModel.findOne({ level: user.permission_level }).lean().exec();

    return {
      account: account ? {
        id: account._id.toString(),
        username: account.username,
        is_active: account.is_active,
      } : null,
      user: {
        id: user._id.toString(),
        name: user.name,
        gender: user.gender,
        permission_level: user.permission_level,
        description: user.description,
        createdAt: user.createdAt,
      },
      usage: usage ? {
        tokens_per_day: usage.tokens_per_day,
        request_per_day: usage.request_per_day,
        current_tokens: usage.current_tokens,
        current_request: usage.current_request,
        last_reset: usage.last_reset,
      } : null,
      permission,
    };
  }
  
  async getUserAndCheckReset(accountId: string) {
    const accObjId = Types.ObjectId.isValid(accountId) ? new Types.ObjectId(accountId) : accountId;
    const user = await this.userModel.findOne({ accountId: accObjId }).exec();
    if (!user) return null;

    let usage = await this.usageModel.findOne({ userId: user._id }).exec();
    if (!usage) return { user, usage: null };

    const permission = await this.permissionModel.findOne({ level: user.permission_level }).exec();

    if (permission && permission.reset === 'day') {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const lastReset = new Date(usage.last_reset);
      lastReset.setHours(0, 0, 0, 0);

      if (today.getTime() !== lastReset.getTime()) {
        usage.current_tokens = usage.tokens_per_day;
        usage.current_request = usage.request_per_day;
        usage.last_reset = new Date();
        await usage.save();
      }
    }

    return { user, usage };
  }

  async createUser(data: any) {
    const existing = await this.accountModel.findOne({ username: data.username }).exec();
    if (existing) {
      throw new Error('Username already exists');
    }

    const { username, password, name, gender, description, permission_level, custom_tokens, custom_requests } = data;
    
    // Hash password nếu chưa được hash
    let hashedPassword = password;
    if (password && !password.startsWith('$2a$') && !password.startsWith('$2b$')) {
      hashedPassword = await bcrypt.hash(password, 10);
    }

    // Create Account
    const account = new this.accountModel({ username, password: hashedPassword, is_active: true });
    await account.save();

    // Create User
    const user = new this.userModel({
      accountId: account._id,
      name,
      gender,
      description,
      permission_level
    });
    await user.save();

    // Determine default quotas based on permission or custom
    let tokens = custom_tokens ?? (permission_level === 0 ? 100000 : 0);
    let requests = custom_requests ?? (permission_level === 0 ? 10 : 0);

    const perm = await this.permissionModel.findOne({ level: permission_level ?? 0 }).exec();
    if (perm) {
      tokens = custom_tokens ?? perm.tokens;
      requests = custom_requests ?? perm.request;
    }

    // Create Usage
    const usage = new this.usageModel({
      userId: user._id,
      tokens_per_day: tokens,
      request_per_day: requests,
      current_tokens: tokens,
      current_request: requests,
      last_reset: new Date()
    });
    await usage.save();

    return { account, user, usage };
  }

  async updateProfile(userId: string | Types.ObjectId, data: any) {
    const userObjId = Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : userId;
    return this.userModel.findByIdAndUpdate(userObjId, data, { returnDocument: 'after' }).exec();
  }

  async deleteAccount(accountId: string) {
    const accObjId = Types.ObjectId.isValid(accountId) ? new Types.ObjectId(accountId) : accountId;
    const user = await this.userModel.findOne({ accountId: accObjId }).exec();
    if (user) {
      await this.usageModel.deleteOne({ userId: user._id }).exec();
      await this.userModel.deleteOne({ _id: user._id }).exec();
    }
    return this.accountModel.findByIdAndDelete(accountId).exec();
  }

  async freezeAccount(accountId: string, is_active: boolean) {
    return this.accountModel.findByIdAndUpdate(accountId, { is_active }, { returnDocument: 'after' }).exec();
  }

  async addUsage(userId: string | Types.ObjectId, tokensDelta: number, requestDelta: number) {
    const userObjId = Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : userId;
    return this.usageModel.findOneAndUpdate(
      { userId: userObjId },
      {
        $inc: {
          current_tokens: tokensDelta,
          current_request: requestDelta
        }
      },
      { returnDocument: 'after' }
    ).exec();
  }

  async updatePermission(level: number, data: any) {
    return this.permissionModel.findOneAndUpdate({ level }, data, { returnDocument: 'after', upsert: true }).exec();
  }
}

