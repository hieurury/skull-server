import { GoogleBotTools } from './google-bot-tools';
import { GoogleWorkspaceController } from './google-workspace.controller';
import { GoogleWorkspaceService } from './google-workspace.service';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../../auth/auth.module';
import { UsersModule } from '../../users/users.module';
import {
  GoogleAction,
  GoogleActionSchema,
  GoogleConnection,
  GoogleConnectionSchema,
  GoogleOAuthState,
  GoogleOAuthStateSchema,
} from './google.schema';
import { GoogleClientFactory } from './google-client.factory';
import { TokenVault } from './token-vault';
import { GoogleService } from './google.service';
import { GoogleController } from './google.controller';
@Module({
  imports: [
    AuthModule,
    UsersModule,
    MongooseModule.forFeature([
      { name: GoogleAction.name, schema: GoogleActionSchema },
      { name: GoogleConnection.name, schema: GoogleConnectionSchema },
      { name: GoogleOAuthState.name, schema: GoogleOAuthStateSchema },
    ]),
  ],
  providers: [
    GoogleBotTools,
    GoogleClientFactory,
    TokenVault,
    GoogleService,
    GoogleWorkspaceService,
  ],
  controllers: [GoogleController, GoogleWorkspaceController],
  exports: [GoogleService, GoogleBotTools],
})
export class GoogleModule {}
