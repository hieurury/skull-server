import { Controller, Post, Body, Res, Get, HttpCode } from '@nestjs/common';
import { AppService } from './app.service';
import { ChatMessage } from './types/types';

type ChatRequest = {
  /** Tên agent cần gọi. Default: "skull" */
  agentName?: string;
  prompt: string;
  history?: ChatMessage[];
};

@Controller("/agent")
export class AppController {
  constructor(private readonly appService: AppService) { }

  @Get('/agents')
  listAgents() {
    return this.appService.getAgents();
  }

  /**
   * GET /agent/ping
   *
   * Dùng để đánh thức server khi nó đang ngủ đông (Render free tier).
   * Client gọi khi khởi động app, chờ response để biết server đã sẵn sàng.
   */
  @Get('/ping')
  @HttpCode(200)
  ping() {
    return { status: 'ok', timestamp: Date.now() };
  }

  @Post("/ask")
  chatAgent(@Body() body: ChatRequest) {
    return this.appService.runAgent(
      body.agentName ?? 'skull',
      body.prompt,
      body.history ?? [],
    );
  }

  /**
   * POST /agent/stream
   *
   * Trả về SSE stream với toàn bộ multi-agent chain.
   * Dùng POST để hỗ trợ gửi history (array) trong request body,
   * thay vì GET + query params (giới hạn URL length với history dài).
   *
   * Response format: text/event-stream
   * Mỗi event: data: <JSON StreamChunk>\n\n
   *
   * Body:
   *   agentName?: string   — tên agent gốc (default: "skull")
   *   prompt: string       — câu hỏi của user
   *   history?: ChatMessage[] — lịch sử hội thoại
   */
  @Post("/stream")
  async streamAgent(@Body() body: ChatRequest, @Res() res: any) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.flushHeaders();

    try {
      const stream = this.appService.streamAgent(
        body.agentName ?? 'skull',
        body.prompt,
        body.history ?? [],
      );

      for await (const chunk of stream) {
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }
    } catch (err: any) {
      const errorChunk = {
        agentName: '',
        type: 'error',
        content: err?.message ?? 'Internal server error',
      };
      res.write(`data: ${JSON.stringify(errorChunk)}\n\n`);
    } finally {
      res.end();
    }
  }
}
