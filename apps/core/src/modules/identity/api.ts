import type { FastifyInstance } from 'fastify';
import { makeId } from '../../shared/brand.js';
import type { Clock } from '../../shared/ports/clock.js';
import type { IdGenerator } from '../../shared/ports/id-generator.js';
import type { UnitOfWork } from '../../shared/ports/unit-of-work.js';
import type { OtpSender } from './application/ports/otp-sender.js';
import type { TokenSigner } from './application/ports/token-signer.js';
import type { DriverId } from './domain/driver.js';
import type { PlatformStaffDirectory } from './application/ports/platform-staff.js';
import { ChannelRoutingOtpSender } from './infrastructure/channel-routing-otp-sender.js';
import { InMemorySendThrottle } from './application/in-memory-send-throttle.js';
import { ClickSendOtpSender } from './infrastructure/clicksend-otp-sender.js';
import { ClickSendTextSender } from './infrastructure/clicksend-text-sender.js';
import { ConsoleOtpSender } from './infrastructure/console-otp-sender.js';
import { ResendMailer } from './infrastructure/resend-mailer.js';
import { ResendOtpSender } from './infrastructure/resend-otp-sender.js';
import { JoseIdTokenVerifier } from './infrastructure/jose-id-token-verifier.js';
import { PostgresFederatedIdentityRepository } from './infrastructure/postgres-federated-identity-repository.js';
import type { IdTokenVerifier } from './application/ports/id-token-verifier.js';
import type { SocialSignInDeps } from './application/social-sign-in.js';
import type { AccountLinkDeps } from './application/account-links.js';
import { PostgresCredentialRepository } from './infrastructure/postgres-credential-repository.js';
import { ScryptPasswordHasher } from './infrastructure/scrypt-password-hasher.js';
import type { PasswordAccountDeps, ReviewAccount } from './application/password-accounts.js';
import { CryptoInviteCodeGenerator } from './infrastructure/crypto-invite-code-generator.js';
import { CryptoOtpCodeGenerator } from './infrastructure/crypto-otp-code-generator.js';
import { CryptoRefreshTokenGenerator } from './infrastructure/crypto-refresh-token-generator.js';
import type { UntypedDb } from './infrastructure/db.js';
import { Ed25519TokenSigner } from './infrastructure/ed25519-token-signer.js';
import { PostgresDeviceRepository } from './infrastructure/postgres-device-repository.js';
import { PostgresDriverRepository } from './infrastructure/postgres-driver-repository.js';
import { PostgresInviteCodeRepository } from './infrastructure/postgres-invite-code-repository.js';
import { PostgresOtpRepository } from './infrastructure/postgres-otp-repository.js';
import { PostgresSessionRepository } from './infrastructure/postgres-session-repository.js';
import type { DriverDataEraser } from './application/ports/driver-data-eraser.js';
import { registerIdentityRoutes, type IdentityRouteDeps } from './interface/routes.js';

// Re-exported so composition/ can type its overrides without reaching past this facade into
// application/ or infrastructure/ directly (modules-reachable-only-through-api, decision 29).
export type { DriverDataEraser } from './application/ports/driver-data-eraser.js';
export type { OtpSender } from './application/ports/otp-sender.js';
export type { TokenSigner } from './application/ports/token-signer.js';
export type { PlatformStaffDirectory } from './application/ports/platform-staff.js';
export type { UntypedDb } from './infrastructure/db.js';

/**
 * `identity`'s only public surface (AGENTS.md rule 6). Everything under `domain/`, `application/`,
 * `infrastructure/` and `interface/` is reachable only through here — enforced by the
 * `modules-reachable-only-through-api` dependency-cruiser rule (decision 29).
 *
 * Split in two rather than one factory: building the `TokenSigner` is async (key generation/
 * import), but `composeCore` wires everything else synchronously, matching every other module's
 * expected shape. `main.ts` awaits `createTokenSigner` once at boot and passes the result in.
 */
export async function createTokenSigner(
  identityPrivateKeyPem: string | undefined,
): Promise<TokenSigner> {
  return identityPrivateKeyPem
    ? Ed25519TokenSigner.fromPkcs8Pem(identityPrivateKeyPem)
    : Ed25519TokenSigner.generateEphemeral();
}

export interface IdentityModuleDeps {
  readonly db: UntypedDb;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly unitOfWork: UnitOfWork;
  readonly tokenSigner: TokenSigner;
  /** Is a staff member a WagonWise admin? For the invite-code screen (P2-M1.12c). Supplied by
   *  composition over `companies`' `getStaffCaller`. */
  readonly platformStaff: PlatformStaffDirectory;
  /** Removes a driver's data held by the other modules when they delete their account. Supplied by
   *  composition over those modules (they are built after identity, so it is called late). */
  readonly driverDataEraser: DriverDataEraser;
  /** Both set wires `ClickSendOtpSender` for phone-identifier OTPs; either unset falls back to
   *  the local-dev `ConsoleOtpSender` for that channel — same "real adapter behind a config
   *  toggle" precedent as hazards' `anthropicApiKey` (hazards/api.ts). */
  readonly clickSendUsername?: string | undefined;
  readonly clickSendApiKey?: string | undefined;
  /** Set wires `ResendOtpSender` for email-identifier OTPs; unset falls back to
   *  `ConsoleOtpSender` for that channel. `resendFromEmail` defaults to Resend's own sandbox
   *  sender (resend-otp-sender.ts) if unset. The two channels are independent — SMS can be real
   *  while email still falls back to console, or vice versa. */
  readonly resendApiKey?: string | undefined;
  readonly resendFromEmail?: string | undefined;
  /** Where replies to any email we send go (Resend's `reply_to`), since `resendFromEmail` is usually a no-reply address. Unset means
   *  a reply goes to the sender address. */
  readonly resendReplyTo?: string | undefined;
  /** Defaults to a `ChannelRoutingOtpSender` built from the four fields above — override (e.g.
   *  with a fake) for tests or a local run that shouldn't reach ClickSend's/Resend's real
   *  endpoints. */
  readonly otpSender?: OtpSender | undefined;
  /** Does a first sign-in need an invite code? (`DRIVER_INVITE_REQUIRED`) */
  readonly inviteRequired: boolean;
  /** New driver accounts a UTC day, across everyone (`NEW_DRIVER_DAILY_LIMIT`); 0 means no limit. A guard against a bot filling the table. */
  readonly newDriversPerDay?: number | undefined;
  /** Text messages carrying a sign-in code a UTC day (`OTP_SMS_DAILY_LIMIT`); 0 means no limit. A guard on the text message bill. */
  readonly otpTextsPerDay?: number | undefined;
  /** Told when either limit is what turned someone away (at most once for the texts each day), so the owner hears of it. */
  readonly onLimitReached?: ((what: 'new_accounts' | 'texts') => void) | undefined;
  /** Registers the email-and-password sign-in routes (`DRIVER_PASSWORD_SIGN_IN`). */
  readonly passwordSignIn: boolean;
  /** One account whose password sign-in code is a known one, for an app store reviewer (`REVIEW_ACCOUNT_EMAIL` and `_CODE`). Normally unset. */
  readonly reviewAccount?: ReviewAccount | undefined;
  /** Our client ids at Google and at Apple (`GOOGLE_OAUTH_CLIENT_IDS`, `APPLE_CLIENT_IDS`). A provider with none answers `ProviderNotConfigured`. */
  readonly googleClientIds: readonly string[];
  readonly appleClientIds: readonly string[];
  /** Defaults to `JoseIdTokenVerifier` over the two lists above; override with a fake in tests. */
  readonly idTokenVerifier?: IdTokenVerifier | undefined;
}

export interface IdentityModule {
  registerRoutes(app: FastifyInstance): void;
  /** Every push token currently registered to a driver — the read-model routing's future
   *  reroute subscriber wraps (design doc §6: "device tokens come from a read-model port onto
   *  Identity"; that adapter, in routing's own `infrastructure/`, translates this into
   *  routing's own types, per rule 7 — identity never sees what routing does with it). Plain
   *  strings, not `Device`s: nothing outside identity needs a device's id or timestamps, only
   *  what a `PushNotifier` actually sends to. Unconsumed until M6.4 gives it a real caller. */
  getPushTokensForDriver(driverId: DriverId): Promise<string[]>;
  /** Every registered phone and the driver it belongs to, for a notification to all drivers (`announcements`' audience, supplied by composition). */
  listPushTargets(): Promise<{ driverId: string; pushToken: string }[]>;
  /** A driver's normalised sign-in identifier (phone or email), or null. For fleet, which uses it
   *  to match invitations to the driver (supplied by composition). */
  getDriverIdentifier(driverId: string): Promise<string | null>;
  /** The name a driver has given themselves, or null if they have not (or the account is deleted). For fleet and
   *  checks, so the portal can show a name rather than a phone number (supplied by composition). */
  getDriverName(driverId: string): Promise<string | null>;
  /** Delivers a one-time code by text (a phone number) or email, through the same senders drivers'
   *  sign-in codes use (ClickSend / Resend, or the console in local dev). Staff second factors
   *  (P2-M1.4) reach it through `companies`' own `CodeSender` port, so ClickSend/Resend accounts
   *  and credentials stay configured in one place. */
  sendOneTimeCode(destination: string, code: string): Promise<void>;
  /** Whether ordinary text messages really go out (ClickSend is set up). When false, `sendText` throws instead of pretending. */
  readonly canSendText: boolean;
  /** Sends one text message that is not a sign-in code, such as a maintenance reminder. Throws if texts are not set up or it fails. */
  sendText(to: string, message: string): Promise<void>;
  /** Sends a plain-text email through the same Resend account as sign-in codes (or logs it in local dev,
   *  where no key is set). Throws when the email cannot be sent, with the provider's reason. Used for
   *  staff invitations (`companies`' own `InviteMailer` port). */
  sendEmail(to: string, subject: string, text: string, html?: string): Promise<void>;
  /** Makes and stores a fresh, unused invite code and returns it. No caller check: the caller (`signups`' send-invites,
   *  supplied by composition) has already confirmed WagonWise staff. */
  newInviteCode(): Promise<string>;
  /** Signs a staff access token (`kind: 'staff'`) with core's one Ed25519 key, so the staff BFF
   *  verifies it from the same JWKS as drivers' tokens. `companies` owns staff sessions and wraps
   *  this in its own `StaffTokenIssuer` port (P2-M1.6). */
  signStaffAccessToken(staffId: string, sessionId: string): Promise<string>;
}

/**
 * The module's own composition root (M1.3 deviations decision, `docs/progress.md`): identity
 * wires its own adapters to its own ports here; `composition/` only calls this and registers the
 * result, never reaching into `infrastructure/` itself.
 */
export function createIdentityModule(deps: IdentityModuleDeps): IdentityModule {
  const driverRepo = new PostgresDriverRepository(deps.db);
  const inviteCodeRepo = new PostgresInviteCodeRepository(deps.db);
  const sessionRepo = new PostgresSessionRepository(deps.db);
  const otpRepo = new PostgresOtpRepository(deps.db);
  const deviceRepo = new PostgresDeviceRepository(deps.db);
  const credentialRepo = new PostgresCredentialRepository(deps.db);
  const federatedRepo = new PostgresFederatedIdentityRepository(deps.db);
  const smsSender =
    deps.clickSendUsername !== undefined && deps.clickSendApiKey !== undefined
      ? new ClickSendOtpSender(deps.clickSendUsername, deps.clickSendApiKey)
      : new ConsoleOtpSender();
  const textSender =
    deps.clickSendUsername !== undefined && deps.clickSendApiKey !== undefined
      ? new ClickSendTextSender(deps.clickSendUsername, deps.clickSendApiKey)
      : undefined;
  const emailSender =
    deps.resendApiKey !== undefined
      ? new ResendOtpSender(deps.resendApiKey, deps.resendFromEmail)
      : new ConsoleOtpSender();
  const mailer =
    deps.resendApiKey !== undefined
      ? new ResendMailer(deps.resendApiKey, deps.resendFromEmail, undefined, deps.resendReplyTo)
      : undefined;
  const otpSender = deps.otpSender ?? new ChannelRoutingOtpSender(smsSender, emailSender);
  const otpCodeGenerator = new CryptoOtpCodeGenerator();
  // How often a code may go to one address or number, and how many texts a day: asked before any code is made.
  const sendThrottle = new InMemorySendThrottle(deps.clock, deps.otpTextsPerDay ?? 0, () =>
    deps.onLimitReached?.('texts'),
  );
  const newAccountLimits = {
    newDriversPerDay: deps.newDriversPerDay,
    onSignUpsPaused: () => deps.onLimitReached?.('new_accounts'),
  };
  const refreshTokenGenerator = new CryptoRefreshTokenGenerator();
  const inviteCodeGenerator = new CryptoInviteCodeGenerator();

  const passwordAccounts: PasswordAccountDeps = {
    driverRepo,
    inviteCodeRepo,
    credentialRepo,
    otpRepo,
    otpSender,
    otpCodeGenerator,
    passwordHasher: new ScryptPasswordHasher(),
    sessionRepo,
    tokenSigner: deps.tokenSigner,
    refreshTokenGenerator,
    unitOfWork: deps.unitOfWork,
    inviteRequired: deps.inviteRequired,
    clock: deps.clock,
    ids: deps.ids,
    sendThrottle,
    reviewAccount: deps.reviewAccount,
    ...newAccountLimits,
  };

  const socialSignIn: SocialSignInDeps = {
    driverRepo,
    inviteCodeRepo,
    credentialRepo,
    federatedRepo,
    idTokenVerifier:
      deps.idTokenVerifier ??
      new JoseIdTokenVerifier({
        googleClientIds: deps.googleClientIds,
        appleClientIds: deps.appleClientIds,
      }),
    sessionRepo,
    tokenSigner: deps.tokenSigner,
    refreshTokenGenerator,
    unitOfWork: deps.unitOfWork,
    inviteRequired: deps.inviteRequired,
    clock: deps.clock,
    ids: deps.ids,
    ...newAccountLimits,
  };

  const accountLinks: AccountLinkDeps = {
    driverRepo,
    federatedRepo,
    idTokenVerifier: socialSignIn.idTokenVerifier,
    otpRepo,
    otpSender,
    otpCodeGenerator,
    clock: deps.clock,
    ids: deps.ids,
    sendThrottle,
  };

  const routeDeps: IdentityRouteDeps = {
    signInOptions: {
      passwordSignIn: deps.passwordSignIn,
      inviteRequired: deps.inviteRequired,
      google: deps.passwordSignIn && deps.googleClientIds.length > 0,
      apple: deps.passwordSignIn && deps.appleClientIds.length > 0,
    },
    passwordAccounts: deps.passwordSignIn ? passwordAccounts : undefined,
    socialSignIn: deps.passwordSignIn ? socialSignIn : undefined,
    accountLinks: deps.passwordSignIn ? accountLinks : undefined,
    requestOtp: {
      driverRepo,
      inviteCodeRepo,
      credentialRepo,
      otpRepo,
      otpSender,
      otpCodeGenerator,
      inviteRequired: deps.inviteRequired,
      clock: deps.clock,
      ids: deps.ids,
      sendThrottle,
      ...newAccountLimits,
    },
    verifyOtp: {
      driverRepo,
      inviteCodeRepo,
      credentialRepo,
      otpRepo,
      sessionRepo,
      tokenSigner: deps.tokenSigner,
      refreshTokenGenerator,
      unitOfWork: deps.unitOfWork,
      inviteRequired: deps.inviteRequired,
      clock: deps.clock,
      ids: deps.ids,
      ...newAccountLimits,
    },
    refreshToken: {
      sessionRepo,
      tokenSigner: deps.tokenSigner,
      refreshTokenGenerator,
      clock: deps.clock,
    },
    revokeSession: { sessionRepo, clock: deps.clock },
    registerDevice: { repo: deviceRepo, clock: deps.clock, ids: deps.ids },
    giveConsent: { driverRepo, clock: deps.clock },
    setDriverName: { driverRepo },
    deleteAccount: {
      driverRepo,
      sessionRepo,
      deviceRepo,
      credentialRepo,
      federatedRepo,
      dataEraser: deps.driverDataEraser,
      clock: deps.clock,
    },
    createInviteCode: {
      repo: inviteCodeRepo,
      generator: inviteCodeGenerator,
      clock: deps.clock,
      staff: deps.platformStaff,
    },
    listInviteCodes: { repo: inviteCodeRepo, staff: deps.platformStaff },
    tokenSigner: deps.tokenSigner,
  };

  return {
    registerRoutes(app: FastifyInstance): void {
      registerIdentityRoutes(app, routeDeps);
    },
    async getDriverIdentifier(driverId: string): Promise<string | null> {
      const driver = await driverRepo.findById(makeId<'DriverId'>(driverId));
      return driver?.identifier ?? null;
    },
    async getDriverName(driverId: string): Promise<string | null> {
      const driver = await driverRepo.findById(makeId<'DriverId'>(driverId));
      return driver?.name ?? null;
    },
    async listPushTargets(): Promise<{ driverId: string; pushToken: string }[]> {
      const devices = await deviceRepo.listAll();
      return devices.map((device) => ({ driverId: device.driverId, pushToken: device.pushToken }));
    },
    async getPushTokensForDriver(driverId: DriverId): Promise<string[]> {
      const devices = await deviceRepo.findByDriverId(driverId);
      return devices.map((device) => device.pushToken);
    },
    sendOneTimeCode(destination: string, code: string): Promise<void> {
      return otpSender.send(destination, code);
    },
    canSendText: textSender !== undefined,
    sendText(to: string, message: string): Promise<void> {
      if (textSender === undefined)
        return Promise.reject(new Error('text messages are not set up'));
      return textSender.send(to, message);
    },
    sendEmail(to: string, subject: string, text: string, html?: string): Promise<void> {
      if (mailer === undefined) {
        console.log(`[dev] email to ${to}: ${subject}\n${text}`);
        return Promise.resolve();
      }
      return mailer.send({ to, subject, text, html });
    },
    async newInviteCode(): Promise<string> {
      const code = inviteCodeGenerator.next();
      await inviteCodeRepo.save({
        code,
        redeemedBy: null,
        redeemedAt: null,
        createdAt: deps.clock.now(),
      });
      return code;
    },
    signStaffAccessToken(staffId: string, sessionId: string): Promise<string> {
      return deps.tokenSigner.signStaffAccessToken({ staffId, sessionId });
    },
  };
}
