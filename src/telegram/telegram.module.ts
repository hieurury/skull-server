import { HandyMindService } from './handy-mind.service';
import { HandyMemory, HandyMemorySchema } from './handy-mind.schema';
import { GoogleModule } from '../integrations/google/google.module';
import { TelegramFleet } from './telegram-fleet';
import { TelegramGroupService } from './telegram-group.service';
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
  TelegramInbox,
  TelegramInboxSchema,
  TelegramConversation,
  TelegramConversationSchema,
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
    GoogleModule,
    AuthModule,
    UsersModule,
    MongooseModule.forFeature([
      { name: HandyMemory.name, schema: HandyMemorySchema },
      { name: TelegramInbox.name, schema: TelegramInboxSchema },
      { name: TelegramConversation.name, schema: TelegramConversationSchema },
      { name: TelegramLink.name, schema: TelegramLinkSchema },
      { name: TelegramLinkCode.name, schema: TelegramLinkCodeSchema },
      { name: TelegramReceipt.name, schema: TelegramReceiptSchema },
      { name: TelegramCursor.name, schema: TelegramCursorSchema },
    ]),
  ],
  providers: [
    HandyMindService,
    TelegramGroupService,
    TelegramFleet,
    AppService,
    TelegramApi,
    TelegramLinksService,
    TelegramChatService,
    TelegramPoller,
  ],
  controllers: [TelegramController],
})
export class TelegramModule {}
