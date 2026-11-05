import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { AppService } from '../app.service';
import { TelegramApi } from './telegram-api';
import { TelegramLinksService } from './telegram-links.service';
import { TelegramChatService } from './telegram-chat.service';
import { TelegramPoller } from './telegram-poller';
import { TelegramController } from './telegram.controller';
import {
  TelegramLink,
  TelegramLinkSchema,
  TelegramLinkCode,
  TelegramLinkCodeSchema,
  TelegramReceipt,
  TelegramReceiptSchema,
  TelegramCursor,
  TelegramCursorSchema,
} from './telegram.schema';
@Module({
  imports: [
    AuthModule,
    UsersModule,
    MongooseModule.forFeature([
      { name: TelegramLink.name, schema: TelegramLinkSchema },
      { name: TelegramLinkCode.name, schema: TelegramLinkCodeSchema },
      { name: TelegramReceipt.name, schema: TelegramReceiptSchema },
      { name: TelegramCursor.name, schema: TelegramCursorSchema },
    ]),
  ],
  providers: [
    AppService,
    TelegramApi,
    TelegramLinksService,
    TelegramChatService,
    TelegramPoller,
  ],
  controllers: [TelegramController],
})
export class TelegramModule {}
