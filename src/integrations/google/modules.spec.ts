import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { WorkspacesModule } from '../../workspaces/workspaces.module';
import { WorkspacesService } from '../../workspaces/workspaces.service';
import { GoogleModule } from './google.module';
import { GoogleClientFactory } from './google-client.factory';
it('wires both modules without a live database or Google configuration', async () => {
  const builder = Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: [
          () => ({ GOOGLE_OAUTH_ENABLED: 'false', JWT_SECRET: 'test-only' }),
        ],
      }),
      WorkspacesModule,
      GoogleModule,
    ],
  });
  for (const name of [
    'MailJob',
    'RecoveryLimit',
    'PasswordRecovery',
    'Account',
    'User',
    'Usage',
    'Permission',
    'Workspace',
    'GoogleConnection',
    'GoogleOAuthState',
    'GoogleAction',
  ]) {
    builder.overrideProvider(getModelToken(name)).useValue({});
  }
  builder.overrideProvider(require('../../mail/mail.service').MailService).useValue({ configured: () => false });
  const module = await builder.compile();
  expect(module.get(WorkspacesService)).toBeDefined();
  expect(module.get(GoogleClientFactory).enabled()).toBe(false);
  await module.close();
});
