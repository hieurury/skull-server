import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import { TokenVault } from './token-vault';
import { GoogleService } from './google.service';
import {
  GoogleClientFactory,
  GOOGLE_CAPABILITIES,
} from './google-client.factory';
import { GoogleController } from './google.controller';

const owner = '000000000000000000000001';
const account = '000000000000000000000002';
const id = '000000000000000000000003';
const actor = { userId: owner, accountId: account, permission_level: 1 };
const stateText = 's'.repeat(43);
const exec = (value: any) => ({
  exec: jest.fn().mockResolvedValue(value),
  select() {
    return this;
  },
  lean() {
    return this;
  },
});
const vault = () =>
  new TokenVault(
    new ConfigService({
      GOOGLE_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    }),
  );
function setup() {
  const v = vault();
  const state: any = {
    ownerUserId: new Types.ObjectId(owner),
    ownerAccountId: new Types.ObjectId(account),
    connectionId: id,
    stateHash: 'hash',
    nonce: 'nonce',
    requestedScopes: ['openid', 'email', GOOGLE_CAPABILITIES.drive],
    encryptedVerifier: v.encrypt('verifier', 'oauth:hash'),
  };
  const connection: any = {
    _id: id,
    ownerUserId: state.ownerUserId,
    googleSubject: 'subject',
    status: 'connected',
    scopes: [GOOGLE_CAPABILITIES.drive],
    encryptedRefreshToken: v.encrypt(
      'refresh-secret',
      `google:${owner}:subject`,
    ),
  };
  const client = {
    generateCodeVerifierAsync: jest.fn().mockResolvedValue({
      codeVerifier: 'verifier',
      codeChallenge: 'challenge',
    }),
    generateAuthUrl: jest
      .fn()
      .mockReturnValue('https://accounts.google.com/authorize'),
    getToken: jest.fn().mockResolvedValue({
      tokens: {
        access_token: 'access',
        id_token: 'signed-identity',
        refresh_token: 'new-refresh',
      },
    }),
    verifyIdToken: jest.fn().mockResolvedValue({
      getPayload: () => ({
        sub: 'subject',
        nonce: 'nonce',
        email: 'owner@example.test',
        email_verified: true,
      }),
    }),
    getTokenInfo: jest.fn().mockResolvedValue({
      aud: 'client-id',
      scopes: [GOOGLE_CAPABILITIES.drive],
    }),
    setCredentials: jest.fn(),
    revokeToken: jest.fn().mockResolvedValue({}),
  };
  const factory = {
    create: jest.fn(() => client),
    enabled: () => true,
    settings: () => ({ clientId: 'client-id', secureCookie: true }),
  };
  const connections = {
    findOne: jest.fn(() => exec(connection)),
    findOneAndUpdate: jest.fn(() => exec(connection)),
    findOneAndDelete: jest.fn(() => exec(connection)),
    find: jest.fn(() => exec([])),
  };
  const states = {
    create: jest.fn(),
    findOneAndDelete: jest.fn(() => exec(state)),
    deleteMany: jest.fn(() => exec({})),
  };
  const users = {
    accountModel: { exists: jest.fn(() => exec(true)) },
    userModel: { findOne: jest.fn(() => exec({ permission_level: 1 })) },
  };
  const service = new GoogleService(
    connections as any,
    states as any,
    factory as any,
    v,
    users as any,
  );
  return {
    v,
    state,
    connection,
    client,
    factory,
    connections,
    states,
    users,
    service,
  };
}
it('encrypts credentials with random IVs and rejects tampering or a different owner', () => {
  const v = vault();
  const encrypted = v.encrypt('secret', 'owner-a');
  expect(encrypted).not.toContain('secret');
  expect(v.encrypt('secret', 'owner-a')).not.toBe(encrypted);
  expect(v.decrypt(encrypted, 'owner-a')).toBe('secret');
  expect(() => v.decrypt(encrypted, 'owner-b')).toThrow();
  const parts = encrypted.split('.');
  parts[3] = Buffer.from('tampered').toString('base64url');
  expect(() => v.decrypt(parts.join('.'), 'owner-a')).toThrow();
});
it('fails closed if encryption or redirect configuration is missing or invalid', () => {
  expect(() => new TokenVault(new ConfigService()).checkConfigured()).toThrow();
  expect(() => new GoogleClientFactory(new ConfigService()).create()).toThrow();
  const base = {
    GOOGLE_OAUTH_ENABLED: 'true',
    GOOGLE_CLIENT_ID: 'id',
    GOOGLE_CLIENT_SECRET: 'secret',
  };
  for (const uri of [
    'http://example.test/integrations/google/callback',
    'https://example.test/other',
    'https://example.test/integrations/google/callback?next=evil',
  ]) {
    expect(() =>
      new GoogleClientFactory(
        new ConfigService({ ...base, GOOGLE_REDIRECT_URI: uri }),
      ).create(),
    ).toThrow();
  }
});
it('creates hashed, expiring OAuth state, PKCE and only requested scopes', async () => {
  const t = setup();
  const result = await t.service.start(actor, { capabilities: ['drive'] });
  const saved = t.states.create.mock.calls[0][0] as any;
  expect(saved.stateHash).not.toBe(result.state);
  expect(saved.encryptedVerifier).not.toContain('verifier');
  expect(saved.expiresAt.getTime()).toBeGreaterThan(Date.now());
  const args = t.client.generateAuthUrl.mock.calls[0][0] as any;
  expect(args.scope).toContain(GOOGLE_CAPABILITIES.drive);
  expect(args.scope).not.toContain(GOOGLE_CAPABILITIES.calendar);
  expect(args.code_challenge_method).toBe('S256');
});
it('requires explicit valid capabilities and write access to initiate consent', async () => {
  const t = setup();
  await expect(
    t.service.start(actor, { capabilities: ['all-drive'] }),
  ).rejects.toThrow();
  await expect(
    t.service.start(
      { ...actor, permission_level: 0 },
      { capabilities: ['drive'] },
    ),
  ).rejects.toThrow();
  expect(t.states.create).not.toHaveBeenCalled();
});
it('rejects callbacks from another browser, including malformed cookie values', async () => {
  const t = setup();
  for (const cookie of [undefined, 'x'.repeat(43), 'é'.repeat(43)]) {
    await expect(
      t.service.callback({ state: stateText, code: 'code' }, cookie),
    ).rejects.toThrow('state mismatch');
  }
  expect(t.states.findOneAndDelete).not.toHaveBeenCalled();
  expect(t.client.getToken).not.toHaveBeenCalled();
});
it('rejects expired or replayed state before exchanging tokens', async () => {
  const t = setup();
  t.states.findOneAndDelete.mockReturnValue(exec(null));
  await expect(
    t.service.callback({ state: stateText, code: 'code' }, stateText),
  ).rejects.toThrow('expired');
  const filter = (t.states.findOneAndDelete.mock.calls[0] as any)[0];
  expect(filter.expiresAt.$gt).toBeInstanceOf(Date);
  expect(t.client.getToken).not.toHaveBeenCalled();
});
it('consumes declined authorization without storing credentials', async () => {
  const t = setup();
  await expect(
    t.service.callback({ state: stateText, error: 'access_denied' }, stateText),
  ).rejects.toThrow('not granted');
  expect(t.client.getToken).not.toHaveBeenCalled();
  expect(t.connections.findOneAndUpdate).not.toHaveBeenCalled();
});
it('rechecks that the linked local account is still active', async () => {
  const t = setup();
  t.users.accountModel.exists.mockReturnValue(exec(false));
  await expect(
    t.service.callback({ state: stateText, code: 'code' }, stateText),
  ).rejects.toThrow('no longer');
  expect(t.client.getToken).not.toHaveBeenCalled();
});
it('verifies identity and nonce, encrypts refresh token and returns no credentials', async () => {
  const t = setup();
  const result = await t.service.callback(
    { state: stateText, code: 'code' },
    stateText,
  );
  const [filter, update, options] = t.connections.findOneAndUpdate.mock
    .calls[0] as any;
  expect(filter.oauthGeneration).toBe('hash');
  expect(options.upsert).toBeUndefined();
  expect(update.$set.encryptedRefreshToken).not.toContain('new-refresh');
  expect(
    t.v.decrypt(update.$set.encryptedRefreshToken, `google:${owner}:subject`),
  ).toBe('new-refresh');
  expect(JSON.stringify(result)).not.toMatch(/refresh|access|signed-identity/);
  expect(result.connected).toBe(true);
});
it('retains the existing encrypted refresh token when Google omits a replacement', async () => {
  const t = setup();
  t.client.getToken.mockResolvedValue({
    tokens: { access_token: 'access', id_token: 'identity' },
  } as any);
  await t.service.callback({ state: stateText, code: 'code' }, stateText);
  expect(
    (t.connections.findOneAndUpdate.mock.calls[0] as any)[1].$set
      .encryptedRefreshToken,
  ).toBe(t.connection.encryptedRefreshToken);
});
it('rejects identity nonce mismatch and partially granted scopes', async () => {
  const t = setup();
  t.state.nonce = 'wrong';
  await expect(
    t.service.callback({ state: stateText, code: 'code' }, stateText),
  ).rejects.toThrow('nonce');
  t.state.nonce = 'nonce';
  t.client.getTokenInfo.mockResolvedValue({ aud: 'client-id', scopes: [] });
  await expect(
    t.service.callback({ state: stateText, code: 'code' }, stateText),
  ).rejects.toThrow('permissions');
  expect(t.connections.findOneAndUpdate).not.toHaveBeenCalled();
});
it('does not resurrect a connection deleted or superseded during OAuth', async () => {
  const t = setup();
  t.connections.findOne.mockReturnValue(exec(null));
  await expect(
    t.service.callback({ state: stateText, code: 'code' }, stateText),
  ).rejects.toThrow('disconnected');
  expect(t.connections.findOneAndUpdate).not.toHaveBeenCalled();
});
it('does not silently replace the linked Google identity', async () => {
  const t = setup();
  t.connection.googleSubject = 'other-google-user';
  await expect(
    t.service.callback({ state: stateText, code: 'code' }, stateText),
  ).rejects.toThrow('Disconnect');
});
it('restricts internal adapter clients to the owner and granted capability', async () => {
  const t = setup();
  await expect(t.service.clientForOwner(actor, id, 'calendar')).rejects.toThrow(
    'capability',
  );
  t.connections.findOne.mockReturnValue(exec(null));
  await expect(t.service.clientForOwner(actor, id, 'drive')).rejects.toThrow(
    'not found',
  );
  expect((t.connections.findOne.mock.calls.at(-1) as any)[0].ownerUserId).toBe(
    owner,
  );
});
it('supplies a refresh-capable client internally without persisting access tokens', async () => {
  const t = setup();
  await t.service.clientForOwner(actor, id, 'drive');
  expect(t.client.setCredentials).toHaveBeenCalledWith({
    refresh_token: 'refresh-secret',
  });
});
it('deletes local access even when provider revocation fails', async () => {
  const t = setup();
  t.client.revokeToken.mockRejectedValue(
    new Error('provider error containing secret'),
  );
  const result = await t.service.disconnect(actor, id);
  expect(result).toEqual({ disconnected: true, revokedAtGoogle: false });
  expect(t.states.deleteMany).toHaveBeenCalled();
  expect(
    (t.connections.findOneAndDelete.mock.calls[0] as any)[0].ownerUserId,
  ).toBe(owner);
});
it('sets a browser binding cookie and returns only the authorization URL and expiry', async () => {
  const t = setup();
  const res = { cookie: jest.fn() };
  const result = await new GoogleController(t.service).authorize(
    { user: actor },
    { capabilities: ['drive'] },
    res,
  );
  expect(Object.keys(result)).toEqual(['authorizationUrl', 'expiresInSeconds']);
  expect(res.cookie.mock.calls[0][2]).toMatchObject({
    httpOnly: true,
    sameSite: 'lax',
    secure: true,
  });
});

it('refuses to store a callback result if disconnect wins the final write race', async () => {
  const t = setup();
  t.connections.findOneAndUpdate.mockReturnValue(exec(null));
  await expect(
    t.service.callback({ state: stateText, code: 'code' }, stateText),
  ).rejects.toThrow('Connection changed');
});
it('rejects access tokens issued for a different OAuth client', async () => {
  const t = setup();
  t.client.getTokenInfo.mockResolvedValue({
    aud: 'other-client',
    scopes: [GOOGLE_CAPABILITIES.drive],
  });
  await expect(
    t.service.callback({ state: stateText, code: 'code' }, stateText),
  ).rejects.toThrow('identity mismatch');
  expect(t.connections.findOneAndUpdate).not.toHaveBeenCalled();
});
it('requires a refresh token on first connection', async () => {
  const t = setup();
  t.connection.encryptedRefreshToken = undefined;
  t.client.getToken.mockResolvedValue({
    tokens: { access_token: 'access', id_token: 'identity' },
  } as any);
  await expect(
    t.service.callback({ state: stateText, code: 'code' }, stateText),
  ).rejects.toThrow('Offline access');
});
it('does not return Google transport errors containing credentials', async () => {
  const t = setup();
  t.client.getToken.mockRejectedValue(new Error('access_token=private-secret'));
  await expect(
    t.service.callback({ state: stateText, code: 'code' }, stateText),
  ).rejects.toThrow('exchange failed');
});
it('requests only read-only event access for the Calendar connection page', async () => {
  const t = setup();
  await t.service.start(actor, { capabilities: ['calendar_readonly'] });
  const args = t.client.generateAuthUrl.mock.calls[0][0] as any;
  expect(args.scope).toEqual([
    'openid',
    'email',
    GOOGLE_CAPABILITIES.calendar_readonly,
  ]);
  expect(args.scope).not.toContain(GOOGLE_CAPABILITIES.calendar);
  expect(args.scope).not.toContain(GOOGLE_CAPABILITIES.drive);
});
it('does not treat read-only Calendar consent as permission to edit events', async () => {
  const t = setup();
  t.connection.scopes = [GOOGLE_CAPABILITIES.calendar_readonly];
  await expect(
    t.service.clientForOwner(actor, id, 'calendar'),
  ).rejects.toThrow();
  await expect(
    t.service.clientForOwner(actor, id, 'calendar_readonly'),
  ).resolves.toBe(t.client);
});
it('stores OAuth identity references as ObjectIds instead of Mixed strings', () => {
  const {
    GoogleOAuthStateSchema,
    GoogleConnectionSchema,
  } = require('./google.schema');
  const mongoose = require('mongoose');
  for (const field of ['ownerUserId', 'ownerAccountId', 'connectionId']) {
    expect(GoogleOAuthStateSchema.path(field).instance).toBe('ObjectId');
    expect(GoogleOAuthStateSchema.path(field).cast(owner)).toBeInstanceOf(
      Types.ObjectId,
    );
  }
  expect(GoogleConnectionSchema.path('ownerUserId').instance).toBe('ObjectId');
  const StateModel =
    mongoose.models.OAuthReferenceRegression ||
    mongoose.model('OAuthReferenceRegression', GoogleOAuthStateSchema);
  const state = new StateModel({
    ownerUserId: owner,
    ownerAccountId: account,
    connectionId: id,
  });
  expect(state.ownerUserId.toHexString()).toBe(owner);
  expect(state.ownerAccountId.toHexString()).toBe(account);
});

it('redirects browser callbacks to a safe result page without leaking OAuth values', async () => {
  const callback = jest.fn().mockResolvedValue({ connected: true });
  const controller = new GoogleController({ callback } as any);
  const res = { clearCookie: jest.fn(), redirect: jest.fn() };
  const req = {
    headers: {
      accept: 'text/html',
      cookie: `skull_google_oauth_state=${stateText}`,
    },
  };
  await controller.callback(
    { state: stateText, code: 'private-code' },
    req,
    res,
  );
  expect(callback).toHaveBeenCalledWith(
    { state: stateText, code: 'private-code' },
    stateText,
  );
  expect(res.redirect).toHaveBeenLastCalledWith(
    303,
    '/integrations/google/connect?result=connected',
  );
  callback.mockRejectedValue({
    getStatus: () => 409,
    message: 'sensitive provider details',
  });
  await controller.callback({}, req, res);
  expect(res.redirect).toHaveBeenLastCalledWith(
    303,
    '/integrations/google/connect?result=account_changed',
  );
  callback.mockRejectedValue({ getStatus: () => 403 });
  await controller.callback({}, req, res);
  expect(res.redirect).toHaveBeenLastCalledWith(
    303,
    '/integrations/google/connect?result=denied',
  );
});

it('preserves JSON callback behavior for API clients', async () => {
  const callback = jest.fn().mockResolvedValue({ connected: true });
  const controller = new GoogleController({ callback } as any);
  const res = { clearCookie: jest.fn(), redirect: jest.fn() };
  const req = { headers: { accept: 'application/json' } };
  expect(await controller.callback({}, req, res)).toEqual({ connected: true });
  const failure = new Error('state invalid');
  callback.mockRejectedValue(failure);
  await expect(controller.callback({}, req, res)).rejects.toBe(failure);
  expect(res.redirect).not.toHaveBeenCalled();
});
