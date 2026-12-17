import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { CodeChallengeMethod } from 'google-auth-library';
import { Principal, requireAccess } from '../../auth/execution-context';
import { UsersService } from '../../users/users.service';
import { objectId, validate } from '../../tasks/input-validation';
import { GoogleConnection, GoogleOAuthState } from './google.schema';
import {
  GOOGLE_CAPABILITIES,
  GoogleCapability,
  GoogleClientFactory,
} from './google-client.factory';
import { TokenVault } from './token-vault';

const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const credentialBinding = (owner: string, subject: string) =>
  `google:${owner}:${subject}`;
@Injectable()
export class GoogleService {
  private readonly logger = new Logger(GoogleService.name);
  constructor(
    @InjectModel(GoogleConnection.name)
    private readonly connections: Model<GoogleConnection>,
    @InjectModel(GoogleOAuthState.name)
    private readonly states: Model<GoogleOAuthState>,
    private readonly factory: GoogleClientFactory,
    private readonly vault: TokenVault,
    private readonly users: UsersService,
  ) {}
  async list(actor: Principal) {
    requireAccess(actor);
    return {
      enabled: this.factory.enabled(),
      connections: await this.connections
        .find({ ownerUserId: actor.userId })
        .select('_id email scopes status createdAt updatedAt')
        .lean()
        .exec(),
    };
  }
  async start(actor: Principal, input: unknown) {
    requireAccess(actor, 1);
    const { capabilities } = validate(
      z.object({
        capabilities: z
          .array(
            z.enum([
              'drive',
              'calendar',
              'calendar_readonly',
              'gmail_read',
              'gmail_send',
            ]),
          )
          .min(1)
          .max(5),
      }),
      input,
    );
    this.vault.checkConfigured();
    const client = this.factory.create();
    const { codeVerifier, codeChallenge } =
      await client.generateCodeVerifierAsync();
    if (!codeVerifier || !codeChallenge)
      throw new Error('Could not create OAuth verifier');
    const state = randomBytes(32).toString('base64url');
    const nonce = randomBytes(32).toString('base64url');
    const scopes = [
      'openid',
      'email',
      ...new Set(capabilities.map((c) => GOOGLE_CAPABILITIES[c])),
    ];
    const stateHash = hash(state);
    const pending = await this.connections
      .findOneAndUpdate(
        { ownerUserId: actor.userId },
        {
          $set: { oauthGeneration: stateHash },
          $setOnInsert: {
            ownerUserId: actor.userId,
            status: 'pending',
            scopes: [],
          },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .exec();
    await this.states.create({
      connectionId: pending!._id,
      stateHash,
      nonce,
      ownerUserId: actor.userId,
      ownerAccountId: actor.accountId,
      requestedScopes: scopes,
      expiresAt: new Date(Date.now() + 600000),
      encryptedVerifier: this.vault.encrypt(codeVerifier, `oauth:${stateHash}`),
    });
    const url = client.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: true,
      scope: scopes,
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: CodeChallengeMethod.S256,
    });
    return { url, state, secureCookie: this.factory.settings().secureCookie };
  }
  /** Public callback is bound to both a one-use server record and browser cookie. */
  async callback(input: unknown, cookieState?: string) {
    const data = validate(
      z.object({
        state: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
        code: z.string().min(1).max(8192).optional(),
        error: z.string().max(200).optional(),
      }),
      input,
    );
    if (
      !cookieState ||
      !/^[A-Za-z0-9_-]{43}$/.test(cookieState) ||
      cookieState.length !== data.state.length ||
      !timingSafeEqual(Buffer.from(cookieState), Buffer.from(data.state))
    )
      throw new UnauthorizedException('OAuth browser state mismatch');
    const state = await this.states
      .findOneAndDelete({
        stateHash: hash(data.state),
        expiresAt: { $gt: new Date() },
      })
      .select('+encryptedVerifier')
      .exec();
    if (!state)
      throw new UnauthorizedException('OAuth state expired or already used');
    if (data.error || !data.code)
      throw new BadRequestException('Google authorization was not granted');
    const active = await this.users.accountModel
      .exists({ _id: state.ownerAccountId, is_active: true })
      .exec();
    const owner = await this.users.userModel
      .findOne({ _id: state.ownerUserId, accountId: state.ownerAccountId })
      .exec();
    if (!active || !owner || owner.permission_level < 1) {
      const reason = !active
        ? 'account_inactive_or_missing'
        : !owner
          ? 'profile_owner_mismatch'
          : 'insufficient_permission';
      this.logger.warn(
        `OAuth callback rejected: ${reason}; stateAccountPresent=${!!state.ownerAccountId}; stateUserPresent=${!!state.ownerUserId}`,
      );
      throw new ForbiddenException(
        `Account no longer has access (${reason}); start the connection again`,
      );
    }
    const client = this.factory.create();
    let tokens;
    try {
      ({ tokens } = await client.getToken({
        code: data.code,
        codeVerifier: this.vault.decrypt(
          state.encryptedVerifier,
          `oauth:${state.stateHash}`,
        ),
      }));
    } catch {
      throw new BadRequestException(
        'Google authorization exchange failed; start again',
      );
    }
    if (!tokens.id_token || !tokens.access_token)
      throw new BadRequestException(
        'Google did not return identity credentials',
      );
    let identity;
    try {
      identity = (
        await client.verifyIdToken({
          idToken: tokens.id_token,
          audience: this.factory.settings().clientId,
        })
      ).getPayload();
    } catch {
      throw new UnauthorizedException('Invalid Google identity');
    }
    if (!identity?.sub || (identity as any).nonce !== state.nonce)
      throw new UnauthorizedException('Google identity nonce mismatch');
    let tokenInfo;
    try {
      tokenInfo = await client.getTokenInfo(tokens.access_token);
    } catch {
      throw new BadRequestException(
        'Could not verify Google permissions; reconnect',
      );
    }
    if (
      tokenInfo.aud !== this.factory.settings().clientId ||
      (tokenInfo.user_id && tokenInfo.user_id !== identity.sub)
    )
      throw new UnauthorizedException('Google credential identity mismatch');
    const scopes = tokenInfo.scopes;
    const requested = state.requestedScopes.filter(
      (s) => s !== 'email' && s !== 'openid',
    );
    if (requested.some((s) => !scopes.includes(s)))
      throw new ForbiddenException(
        'Required Google permissions were not granted',
      );
    const existing = await this.connections
      .findOne({
        _id: state.connectionId,
        ownerUserId: state.ownerUserId,
        oauthGeneration: state.stateHash,
      })
      .select('+encryptedRefreshToken')
      .exec();
    if (!existing)
      throw new UnauthorizedException(
        'Connection was disconnected or authorization superseded',
      );
    if (existing.googleSubject && existing.googleSubject !== identity.sub)
      throw new ConflictException(
        'Disconnect the existing Google account before changing accounts',
      );
    const binding = credentialBinding(
      state.ownerUserId.toString(),
      identity.sub,
    );
    const encryptedRefreshToken = tokens.refresh_token
      ? this.vault.encrypt(tokens.refresh_token, binding)
      : existing?.encryptedRefreshToken;
    if (!encryptedRefreshToken)
      throw new BadRequestException(
        'Offline access was not granted; reconnect with consent',
      );
    try {
      const connection = await this.connections
        .findOneAndUpdate(
          {
            _id: state.connectionId,
            ownerUserId: state.ownerUserId,
            oauthGeneration: state.stateHash,
          },
          {
            $set: {
              status: 'connected',
              googleSubject: identity.sub,
              email: identity.email_verified ? identity.email : undefined,
              scopes,
              encryptedRefreshToken,
            },
          },
          { returnDocument: 'after', runValidators: true },
        )
        .exec();
      if (!connection)
        throw new UnauthorizedException('Connection changed; reconnect');
      return {
        connected: true,
        connectionId: connection!._id,
        capabilities: Object.keys(GOOGLE_CAPABILITIES).filter((c) =>
          scopes.includes(GOOGLE_CAPABILITIES[c as GoogleCapability]),
        ),
      };
    } catch (error: any) {
      if (error.code === 11000)
        throw new ConflictException(
          'Google account already linked; retry or disconnect its existing connection',
        );
      throw error;
    }
  }
  /** Internal adapter boundary; there is no endpoint returning OAuth credentials. */
  async clientForOwner(
    actor: Principal,
    connectionId: string,
    capability: GoogleCapability,
  ) {
    requireAccess(actor, 1);
    validate(objectId, connectionId);
    const connection = await this.connections
      .findOne({ _id: connectionId, ownerUserId: actor.userId })
      .select('+encryptedRefreshToken')
      .exec();
    if (
      !connection ||
      connection.status !== 'connected' ||
      !connection.googleSubject ||
      !connection.encryptedRefreshToken
    )
      throw new NotFoundException('Google connection not found');
    if (!connection.scopes.includes(GOOGLE_CAPABILITIES[capability]))
      throw new ForbiddenException('Google capability not connected');
    const client = this.factory.create();
    client.setCredentials({
      refresh_token: this.vault.decrypt(
        connection.encryptedRefreshToken,
        credentialBinding(actor.userId, connection.googleSubject),
      ),
    });
    return client;
  }
  async disconnect(actor: Principal, connectionId: string) {
    requireAccess(actor, 1);
    validate(objectId, connectionId);
    // Remove local access first, even if Google's revocation endpoint is unavailable.
    const connection = await this.connections
      .findOneAndDelete({ _id: connectionId, ownerUserId: actor.userId })
      .select('+encryptedRefreshToken')
      .exec();
    if (!connection) throw new NotFoundException('Google connection not found');
    await this.states
      .deleteMany({ ownerUserId: new Types.ObjectId(actor.userId) })
      .exec();
    let revokedAtGoogle = false;
    try {
      if (!connection.googleSubject || !connection.encryptedRefreshToken)
        return { disconnected: true, revokedAtGoogle: false };
      const token = this.vault.decrypt(
        connection.encryptedRefreshToken,
        credentialBinding(actor.userId, connection.googleSubject),
      );
      await this.factory.create().revokeToken(token);
      revokedAtGoogle = true;
    } catch {
      /* Local credentials are already deleted; expose no provider error or token. */
    }
    return { disconnected: true, revokedAtGoogle };
  }
}
