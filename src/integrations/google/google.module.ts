import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../../auth/auth.module';
import { UsersModule } from '../../users/users.module';
import {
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
      { name: GoogleConnection.name, schema: GoogleConnectionSchema },
      { name: GoogleOAuthState.name, schema: GoogleOAuthStateSchema },
    ]),
  ],
  providers: [GoogleClientFactory, TokenVault, GoogleService],
  controllers: [GoogleController],
  exports: [GoogleService],
})
export class GoogleModule {}
