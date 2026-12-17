import { managedAgentInput, managedUserInput } from './admin-input';
import { BadRequestException, Injectable, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { googleToolNames } from '../integrations/google/google-bot-tools';
import { ManagedAgent, AdminAudit } from './admin.schema';
import { UsersService } from '../users/users.service';
import { agentRegistry } from '../agents/registry/agent.registry';
import {
  agentSettings,
  cacheAgentSettings,
} from '../agents/base/runtime-settings';
import { BOT_POLICY } from '../agents/policy/bot-policy';
import { PasswordService } from '../auth/password.service';
import { principalFromRequest, Principal } from '../auth/execution-context';

@Injectable()
export class AdminService implements OnModuleInit {
  static instance: AdminService | undefined;
  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    @InjectModel(ManagedAgent.name)
    private readonly agents: Model<ManagedAgent>,
    @InjectModel(AdminAudit.name) private readonly audits: Model<AdminAudit>,
  ) {
    AdminService.instance = this;
  }
  async onModuleInit() {
    await Promise.all([this.agents.init(), this.audits.init()]);
    for (const value of await this.agents.find().lean().exec()) {
      if (!agentRegistry.has(value.name)) continue;
      const parsed = managedAgentInput.safeParse({
        enabled: value.enabled,
        provider: value.provider,
        model: value.model,
        fallback: value.fallback,
        instructions: value.instructions || '',
      });
      if (parsed.success)
        cacheAgentSettings({ name: value.name, ...parsed.data });
    }
  }
  private authorize(actor: Principal) {
    const parsed = principalFromRequest(actor);
    if (parsed.permission_level !== 3)
      throw new BadRequestException('Chỉ quản trị viên cấp 3 được thực hiện.');
  }
  private async audit(actor: Principal, action: string, target: string) {
    await this.audits.create({ actor: actor.accountId, action, target });
  }
  listAgents() {
    return agentRegistry.getAll().map((agent) => ({
      ...agent.snapshot(),
      tools: [...agent.snapshot().tools, ...googleToolNames(agent.name)],
      settings: agentSettings(agent.name),
      google: (BOT_POLICY as any)[agent.name],
      effectiveProvider:
        agentSettings(agent.name).provider === 'openai' &&
        !process.env.OPENAI_API_KEY?.trim()
          ? 'gemini'
          : agentSettings(agent.name).provider,
      openaiReady: !!process.env.OPENAI_API_KEY?.trim(),
    }));
  }
  async updateAgent(actor: Principal, name: string, body: unknown) {
    this.authorize(actor);
    if (!agentRegistry.has(name))
      throw new BadRequestException('Không tìm thấy trợ lý.');
    const parsed = managedAgentInput.safeParse(body);
    if (
      !parsed.success ||
      (parsed.data.provider === 'gemini' &&
        !parsed.data.model.startsWith('gemini-')) ||
      (parsed.data.provider === 'openai' &&
        !parsed.data.model.startsWith('gpt-'))
    )
      throw new BadRequestException('Cấu hình model chưa hợp lệ.');
    const value = { name, ...parsed.data };
    await this.agents
      .findOneAndUpdate(
        { name },
        { $set: value },
        { upsert: true, returnDocument: 'after' },
      )
      .exec();
    cacheAgentSettings(value);
    await this.audit(actor, 'agent.update', name);
    return value;
  }
  async updateUser(actor: Principal, accountId: string, body: unknown) {
    this.authorize(actor);
    const parsed = managedUserInput.safeParse(body);
    if (!parsed.success || !Types.ObjectId.isValid(accountId))
      throw new BadRequestException('Thông tin người dùng chưa hợp lệ.');
    const data = parsed.data;
    if (
      accountId === actor.accountId &&
      (!data.is_active || data.permission_level !== 3)
    )
      throw new BadRequestException(
        'Bạn không thể tự khóa hoặc hạ quyền quản trị của mình.',
      );
    const account = await this.users.accountModel.findById(accountId).exec();
    const user = await this.users.userModel
      .findOne({ accountId: new Types.ObjectId(accountId) })
      .exec();
    if (!account || !user)
      throw new BadRequestException('Không tìm thấy tài khoản.');
    // No user-controlled Mongo operators; fields are explicitly selected.
    await this.users.userModel
      .updateOne(
        { _id: user._id },
        { $set: { name: data.name, permission_level: data.permission_level } },
      )
      .exec();
    await this.users.accountModel
      .updateOne({ _id: accountId }, { $set: { is_active: data.is_active } })
      .exec();
    await this.users.usageModel
      .updateOne(
        { userId: user._id },
        {
          $set: {
            tokens_per_day: data.tokens_per_day,
            request_per_day: data.request_per_day,
            current_tokens: data.current_tokens,
            current_request: data.current_request,
          },
        },
      )
      .exec();
    await this.audit(actor, 'user.update', accountId);
    return { ok: true };
  }
  async recovery(actor: Principal, accountId: string) {
    this.authorize(actor);
    const result = await this.passwords.issue(accountId);
    const origin =
      process.env.APP_PUBLIC_URL ||
      process.env.GOOGLE_REDIRECT_URI?.split('/integrations/')[0] ||
      'http://localhost:' + (process.env.PORT || '3000');
    const url = new URL('/reset-password', origin);
    url.hash = 'token=' + result.token;
    await this.audit(actor, 'password.recovery.issue', accountId);
    return { url: url.href, expiresAt: result.expiresAt };
  }
  async overview() {
    const users = await this.users.getAllUsers();
    return {
      users: users.length,
      active: users.filter((x) => x.account?.is_active).length,
      admins: users.filter(
        (x) => x.user.permission_level === 3 && x.account?.is_active,
      ).length,
      agents: this.listAgents(),
      audit: await this.audits
        .find()
        .sort({ createdAt: -1 })
        .limit(30)
        .select('actor action target createdAt -_id')
        .lean()
        .exec(),
    };
  }
}
