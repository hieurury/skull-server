import { Controller, Get, Post, Body } from '@nestjs/common';
import { AppService } from './app.service';

type chatQuest = {
  model: string,
  prompt: string,
}

@Controller("/agent")
export class AppController {
  constructor(private readonly appService: AppService) { }

  @Post("/ask")
  chatAgent(@Body() body: chatQuest) {
    console.log(body);
    return this.appService.runAgent(body.model, body.prompt);
  }
}
