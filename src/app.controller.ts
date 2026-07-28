import { Controller, Post, Body } from '@nestjs/common';
import { AppService } from './app.service';
import { ChatMessage } from './types';

type ChatRequest = {
  model: string;
  prompt: string;
  history?: ChatMessage[];
};

@Controller("/agent")
export class AppController {
  constructor(private readonly appService: AppService) { }

  @Post("/ask")
  chatAgent(@Body() body: ChatRequest) {
    return this.appService.runAgent(body.model, body.prompt, body.history ?? []);
  }
}
