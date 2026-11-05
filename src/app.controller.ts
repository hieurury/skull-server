import {
  Controller,
  Post,
  Body,
  Res,
  Get,
  HttpCode,
  UseGuards,
  Request,
} from '@nestjs/common';
import { AppService } from './app.service';
import { UsersService } from './users/users.service';
import { AuthGuard } from './auth/auth.guard';
import { ChatMessage } from './types/types';

/** Thời gian chờ phản hồi đầu tiên tối đa (ms). Server Render free tier có thể chậm. */
const FIRST_CHUNK_TIMEOUT_MS = 45_000; // 45 giây

const RUN_TIMEOUT_MS = 180_000;

type ChatRequest = {
  prompt: string;
  history?: ChatMessage[];
};

@Controller('/agent')
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly usersService: UsersService,
  ) {}

  /**
   * GET /agent/agents
   * Trả về danh sách agents với snapshot (name, description, personality, tools, relationships).
   * Yêu cầu xác thực Bearer token.
   */
  @UseGuards(AuthGuard)
  @Get('/agents')
  listAgents() {
    return this.appService.getAgents();
  }

  /**
   * GET /agent/ping
   * Dùng để đánh thức server khi nó đang ngủ đông (Render free tier).
   * Client gọi khi khởi động app, chờ response để biết server đã sẵn sàng.
   * Public (không cần token).
   */
  @Get('/ping')
  @HttpCode(200)
  ping() {
    return { status: 'ok', timestamp: Date.now() };
  }

  /**
   * POST /agent/stream
   *
   * Trả về SSE stream với toàn bộ ADMINISTRATOR → Agent chain.
   * ADMINISTRATOR tự quyết định agent nào phù hợp — không cần truyền agentName.
   * Yêu cầu xác thực Bearer token và kiểm tra hạn ngạch tài khoản.
   *
   * Response format: text/event-stream
   * Mỗi event: data: <JSON StreamChunk>\n\n
   *
   * Body:
   *   prompt: string          — câu hỏi của user
   *   history?: ChatMessage[] — lịch sử hội thoại
   */
  @UseGuards(AuthGuard)
  @Post('/stream')
  async streamAgent(
    @Request() req: any,
    @Body() body: ChatRequest,
    @Res() res: any,
  ) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.flushHeaders();

    // Track xem đã nhận được chunk nào chưa
    let firstChunkReceived = false;

    // Emit helper
    const emit = (chunk: object) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }
    };

    // Kiểm tra thông tin người dùng từ AuthGuard
    const user = req.user;
    if (!user) {
      emit({
        agentName: 'administrator',
        type: 'error',
        content: 'Yêu cầu không hợp lệ. Vui lòng đăng nhập lại.',
      });
      emit({ agentName: 'administrator', type: 'end', content: '' });
      res.end();
      return;
    }

    if (
      !body?.prompt ||
      typeof body.prompt !== 'string' ||
      !body.prompt.trim()
    ) {
      emit({
        agentName: 'administrator',
        type: 'info',
        content: 'Vui lòng nhập nội dung tin nhắn để bắt đầu cuộc trò chuyện.',
      });
      emit({ agentName: 'administrator', type: 'end', content: '' });
      res.end();
      return;
    }

    const permissionLevel = user.permission_level ?? 0;
    const userId = user.userId;

    // Kiểm tra hạn ngạch nếu không phải cấp 3 (cấp 3 không giới hạn)
    if (permissionLevel < 3) {
      const userDetail = await this.usersService.getUserAndCheckReset(user.sub);
      const usage = userDetail?.usage;

      if (!usage || usage.current_request <= 0) {
        emit({
          agentName: 'administrator',
          type: 'warning',
          content:
            'Bạn đã sử dụng hết số lượt yêu cầu (requests) cho phép. Vui lòng quay lại sau hoặc liên hệ quản trị viên.',
        });
        emit({ agentName: 'administrator', type: 'end', content: '' });
        res.end();
        return;
      }

      if (usage.current_tokens <= 0) {
        emit({
          agentName: 'administrator',
          type: 'warning',
          content:
            'Bạn đã sử dụng hết số lượng tokens khả dụng. Vui lòng nạp thêm hoặc liên hệ quản trị viên.',
        });
        emit({ agentName: 'administrator', type: 'end', content: '' });
        res.end();
        return;
      }

      // Khấu trừ 1 request cho lượt chat này
      await this.usersService.addUsage(userId, 0, -1);
    }

    const abortController = new AbortController();
    const onClose = () =>
      abortController.abort(new Error('Client disconnected'));
    res.once('close', onClose);
    const deadlineId = setTimeout(() => {
      emit({
        agentName: 'administrator',
        type: 'error',
        content: 'Tác vụ vượt quá thời gian xử lý cho phép.',
      });
      emit({ agentName: 'administrator', type: 'end', content: '' });
      abortController.abort(new Error('Run deadline exceeded'));
      if (!res.writableEnded) res.end();
    }, RUN_TIMEOUT_MS);

    // Timeout: nếu sau 45s không có chunk nào đến → emit admin message
    const timeoutId = setTimeout(() => {
      if (!firstChunkReceived && !res.writableEnded) {
        emit({
          agentName: 'administrator',
          type: 'chunk',
          content:
            'Chưa nhận được phản hồi trong thời gian cho phép. Vui lòng thử lại.',
        });
        emit({ agentName: 'administrator', type: 'end', content: '' });
        abortController.abort(new Error('First response timeout'));
        res.end();
      }
    }, FIRST_CHUNK_TIMEOUT_MS);

    try {
      const stream = this.appService.streamAgent(
        body.prompt,
        body.history ?? [],
        {
          accountId: user.sub,
          userId: user.userId,
          username: user.username,
          permission_level: permissionLevel,
          name: user.name,
        },
        abortController.signal,
      );

      for await (const chunk of stream) {
        if (!firstChunkReceived && chunk.type === 'chunk') {
          firstChunkReceived = true;
          clearTimeout(timeoutId);
        }

        // Khấu trừ tokens thực tế tiêu thụ từ LLM vào DB
        if (
          chunk.type === 'tokens' &&
          chunk.tokens &&
          permissionLevel < 3 &&
          userId
        ) {
          await this.usersService.addUsage(userId, -chunk.tokens, 0);
        }

        emit(chunk);
      }
    } catch (err: any) {
      clearTimeout(timeoutId);
      emit({
        agentName: 'administrator',
        type: 'error',
        content: `❌ Lỗi hệ thống: ${err?.message ?? 'Unknown error'}`,
      });
      emit({ agentName: 'administrator', type: 'end', content: '' });
    } finally {
      abortController.abort();
      res.off('close', onClose);
      clearTimeout(deadlineId);
      clearTimeout(timeoutId);
      if (!res.writableEnded) res.end();
    }
  }
}
