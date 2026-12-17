import { MailModule } from '../mail/mail.module';
import { RecoveryService } from './recovery.service';
import { RecoveryLimit, RecoveryLimitSchema } from '../mail/mail.schema';
import { MongooseModule } from '@nestjs/mongoose';
import { PasswordService } from './password.service';
import {
  PasswordRecovery,
  PasswordRecoverySchema,
} from './password-recovery.schema';
import { jwtTtlSeconds } from './jwt-policy';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { UsersModule } from '../users/users.module';
import { AuthGuard } from './auth.guard';
import { forwardRef } from '@nestjs/common';

@Module({
  imports: [
    forwardRef(() => UsersModule),
    MailModule,
    MongooseModule.forFeature([
      { name: PasswordRecovery.name, schema: PasswordRecoverySchema },
      { name: RecoveryLimit.name, schema: RecoveryLimitSchema },
    ]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: { expiresIn: jwtTtlSeconds(configService) },
      }),
      inject: [ConfigService],
    }),
  ],
  providers: [AuthService, AuthGuard, PasswordService, RecoveryService],
  controllers: [AuthController],
  exports: [
    AuthService,
    JwtModule,
    AuthGuard,
    PasswordService,
    RecoveryService,
  ],
})
export class AuthModule {}
