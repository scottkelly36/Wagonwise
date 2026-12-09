import { createPrivateKey } from 'node:crypto';
import { z } from 'zod';

/** The working name is not final — this is the one place it lives (AGENTS.md). */
export const PRODUCT_NAME = 'WagonWise';

// Matches infra/docker/compose.yml's postgres service (user/password/db all "wagonwise"), so
// `pnpm db:up && pnpm db:migrate` works with zero configuration — the README's cold-start
// promise. Override in `.env` for anything else (a remote database, different local creds).
const DEFAULT_DATABASE_URL = 'postgres://wagonwise:wagonwise@127.0.0.1:5432/wagonwise';

// A well-known, obviously-not-secret default so `pnpm dev` plus a plain curl still works with
// zero configuration (the cold-start promise) — override for anything that isn't this machine.
const DEFAULT_INTERNAL_KEYS = 'local-dev-internal-key';

// Matches infra/docker/compose.yml's valhalla service's published port (8002) — zero
// configuration needed once `docker compose --profile valhalla up` is running (M2.1).
const DEFAULT_VALHALLA_URL = 'http://127.0.0.1:8002';

/** A comma separated list tidied into its items; unset gives none. */
function commaList(value: string | undefined): readonly string[] {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

function isEd25519Pkcs8Pem(pem: string): boolean {
  try {
    return createPrivateKey(pem).asymmetricKeyType === 'ed25519';
  } catch {
    return false;
  }
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }).default(DEFAULT_DATABASE_URL),
  // P2-M1.7: the connection core serves requests on, as the `wagonwise_app` role (migration 0021),
  // which owns nothing and so is subject to Row-Level Security. DATABASE_URL stays the owner and
  // is what migrations use. Optional for now: unset means core serves on DATABASE_URL as before,
  // where the table owner skips RLS. Becomes required at P2-M1.12.
  APP_DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }).optional(),
  // Optional: unset means identity signs with a fresh key generated at boot, which is fine for
  // local dev (every restart just invalidates existing sessions) but never for anything meant to
  // stay up — set this to a PEM-encoded Ed25519 private key (PKCS8) before a real deployment.
  // A real PEM spans multiple lines; env files and most secret stores don't, so a literal `\n`
  // (backslash-n, not a real newline — Node's --env-file leaves it exactly as written) is the
  // usual way to carry one in a single value. Normalised back to real newlines before validating,
  // so both forms work: paste it with actual line breaks, or escape them, either is fine.
  IDENTITY_PRIVATE_KEY: z
    .string()
    .min(1)
    .optional()
    .transform((pem) => pem?.replaceAll('\\n', '\n'))
    .refine((pem) => pem === undefined || isEd25519Pkcs8Pem(pem), {
      message: 'must be a PEM-encoded Ed25519 private key (PKCS8)',
    }),
  // Every request except /health must present one of these in X-Internal-Key (decision 11) —
  // core is not publicly exposed, so this is the second line of defence, not the only one.
  // Comma-separated so two keys can be valid at once, for rotation without downtime: deploy the
  // new key here first, update the BFF to send it, then remove the old one from this list.
  INTERNAL_KEYS: z
    .string()
    .min(1)
    .default(DEFAULT_INTERNAL_KEYS)
    .transform((raw) =>
      raw
        .split(',')
        .map((key) => key.trim())
        .filter((key) => key.length > 0),
    )
    .refine((keys) => keys.length > 0, {
      message: 'must contain at least one non-empty, comma-separated key',
    }),
  VALHALLA_URL: z.url().default(DEFAULT_VALHALLA_URL),
  // Optional: Expo's push API works without one (M6.5) — only needed if a project ever turns on
  // Expo's "enhanced push security" setting, which then requires every request to carry it.
  EXPO_ACCESS_TOKEN: z.string().min(1).optional(),
  // Optional: unlike EXPO_ACCESS_TOKEN, Anthropic's API genuinely requires a key — unset means
  // voice reports fall back to NullHazardParser (M7.1: every transcript lands as `type: 'other'`
  // with itself as the note) rather than the process failing to boot, keeping the cold-start
  // promise for a dev machine with no key yet.
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  // Optional: the Met Office Weather DataHub key (NSWWS warnings). Unset means no weather warnings are
  // fetched or shown. Server-side only; never sent to an app.
  METOFFICE_API_KEY: z.string().min(1).optional(),
  // Optional: the TomTom key (Traffic Flow and Traffic Incidents). Unset means no live traffic. Server-side
  // only; never sent to an app. The free tier allows about 2,500 non-tile calls a day, so the default cap
  // leaves headroom; raise it with the plan.
  TOMTOM_API_KEY: z.string().min(1).optional(),
  // Optional: the what3words key (three words to a spot, and a spot to three words). Unset means no lookup. Server-side only; never
  // sent to an app. The Basic plan allows 1,000 lookups a month, so the app asks only when the driver asks.
  W3W_API_KEY: z.string().min(1).optional(),
  // Whether a driver's first sign-in needs an invite code. Default true; 'false' opens sign-up (the released app already sends no
  // code when its box is empty, so this works with no app update). A valid code typed anyway is still redeemed.
  DRIVER_INVITE_REQUIRED: z.enum(['true', 'false']).default('true'),
  // Guards for sign-up that needs no invite code. New driver accounts a UTC day, across everyone (the first day had 293, so 1000 is a bot, not a
  // launch), and sign-in codes sent by text message a UTC day (each costs money; emails cost almost nothing and are not counted). 0 means no limit.
  NEW_DRIVER_DAILY_LIMIT: z.coerce.number().int().min(0).default(1000),
  OTP_SMS_DAILY_LIMIT: z.coerce.number().int().min(0).default(500),
  // Our client ids at Google and at Apple, comma separated, for checking their sign-in tokens. Unset: that provider's sign-in is off.
  GOOGLE_OAUTH_CLIENT_IDS: z.string().optional(),
  APPLE_CLIENT_IDS: z.string().optional(),
  // Registers the password and emailed-code sign-in routes (docs/driver-sign-in-plan.md). Off until the app can use them.
  DRIVER_PASSWORD_SIGN_IN: z.enum(['true', 'false']).default('false'),
  // Optional pair, for an app store review only: one account (already made, with a password) whose emailed sign-in code is this known one,
  // so a reviewer who cannot read an inbox can sign in. Both set turns it on, neither leaves it off (the normal state), one is a mistake and
  // stops the boot. It still needs the account's password. Remove both once the review is over. Server-side only; never put them in the repo.
  REVIEW_ACCOUNT_EMAIL: z.string().trim().toLowerCase().email().optional(),
  REVIEW_ACCOUNT_CODE: z
    .string()
    .regex(/^\d{6}$/, { message: 'must be exactly six digits' })
    .optional(),
  // Market research contact: the switch in the portal that lets WagonWise ask a person for feedback. Off until the solicitor has seen the wording.
  RESEARCH_CONTACT_ENABLED: z.enum(['true', 'false']).default('false'),
  // Where to email the owner when Resend reports a sign-in email that did not get through. Unset: the problem is only logged.
  ALERT_EMAIL: z.string().trim().email().optional(),
  // Optional: the DVLA Vehicle Enquiry Service key (MOT and road tax dates by registration). Unset means the portal does not
  // offer the lookup. Server-side only; never sent to an app or the portal.
  DVLA_VES_API_KEY: z.string().min(1).optional(),
  // Optional group: DVSA's MOT history API (the MOT or HGV annual test dates by registration). It signs in with a client id and
  // secret (a Microsoft token) and sends the API key too, so the first four go together: all set turns it on, none leaves it off,
  // some is a mistake and stops the boot. The scope is the same for everyone. Server-side only, never sent to an app or the portal.
  DVSA_MOT_CLIENT_ID: z.string().min(1).optional(),
  DVSA_MOT_CLIENT_SECRET: z.string().min(1).optional(),
  DVSA_MOT_API_KEY: z.string().min(1).optional(),
  DVSA_MOT_TOKEN_URL: z.url().optional(),
  DVSA_MOT_SCOPE: z.string().min(1).default('https://tapi.dvsa.gov.uk/.default'),
  // Optional pair: the GOV.UK Fuel Finder credentials (pump prices by station). Both set turns it on, neither leaves it off, one is a
  // mistake and stops the boot. Server-side only, never sent to an app or the portal. The address is the live service; the test
  // service is https://test.fuel-finder.service.gov.uk/api/v1 with its own credentials (live ones do not work there).
  FUEL_FINDER_ID: z.string().min(1).optional(),
  FUEL_FINDER_SECRET: z.string().min(1).optional(),
  FUEL_FINDER_URL: z.url().default('https://www.fuel-finder.service.gov.uk/api/v1'),
  // How often our copy of Fuel Finder is replaced. A refresh is about 34 requests against a limit of 100 a minute, and retailers
  // report within 30 minutes, so hourly is plenty; the floor stops a typo from hammering the service.
  FUEL_REFRESH_INTERVAL_MS: z.coerce.number().int().min(600_000).default(3_600_000),
  // Optional: National Highways' Road and Lane Closures feed (planned and unplanned closures on motorways and major A roads), from
  // their developer portal. The primary key turns it on; the secondary is optional and is tried if the primary is refused (they are
  // issued as a pair so one can be replaced without a gap). Server-side only, never sent to an app or the portal.
  NATIONAL_HIGHWAYS_PRIMARY_KEY: z.string().min(1).optional(),
  NATIONAL_HIGHWAYS_SECONDARY_KEY: z.string().min(1).optional(),
  NATIONAL_HIGHWAYS_CLOSURES_URL: z
    .url()
    .default('https://api.data.nationalhighways.co.uk/roads/v2.0/closures'),
  // How often our copy of the closures is replaced. The feed is one ~10 MB file rebuilt on every request, so ten minutes is
  // plenty; the floor stops a typo from hammering the service (its limit is 10 requests a minute per key).
  CLOSURES_REFRESH_INTERVAL_MS: z.coerce.number().int().min(300_000).default(600_000),
  TRAFFIC_DAILY_REQUEST_LIMIT: z.coerce.number().int().min(0).default(2000),
  // Traffic moves in tens of minutes; a reading is reused for this long, and shared by every driver on that road (and by the same driver on
  // the next ask: readings are kept per grid cell). Incidents change more slowly, so a box of them is kept longer.
  TRAFFIC_CACHE_TTL_MS: z.coerce.number().int().min(10_000).default(600_000),
  TRAFFIC_INCIDENT_CACHE_TTL_MS: z.coerce.number().int().min(10_000).default(900_000),
  // Optional: where the dashboard is served (e.g. https://dashboard.wagon-wise.co.uk), so a staff invitation
  // can be emailed as a link. Unset means invitations are not emailed and the inviter shares the link.
  DASHBOARD_URL: z.url().optional(),
  // Optional pair: unset means OTP codes fall back to ConsoleOtpSender (logs the code, never
  // sends it) — fine for local dev, useless for a driver who isn't watching this process's
  // stdout. Both set wires ClickSendOtpSender instead. ClickSend's own auth uses the account
  // email as the "username" half of HTTP Basic auth, not a separate username field.
  CLICKSEND_USERNAME: z.string().min(1).optional(),
  CLICKSEND_API_KEY: z.string().min(1).optional(),
  // Optional: unset means the email half of OTP delivery also falls back to ConsoleOtpSender.
  // Set means ResendOtpSender handles email identifiers (ClickSend still handles phone ones —
  // ChannelRoutingOtpSender in identity/api.ts picks between them per identifier).
  RESEND_API_KEY: z.string().min(1).optional(),
  // Optional pair: Stripe, the payment provider (docs/modules.md, "Payments"). Both unset means no provider: the portal offers no
  // payment setup and every payment message is refused. Use the test-mode pair (sk_test_, and the whsec_ of a test-mode webhook
  // endpoint) until the owner decides to take real money.
  STRIPE_SECRET_KEY: z
    .string()
    .regex(/^(sk|rk)_(test|live)_\S+$/, {
      message: 'must be a Stripe secret key (sk_test_… or sk_live_…)',
    })
    .optional(),
  STRIPE_WEBHOOK_SECRET: z
    .string()
    .regex(/^whsec_\S+$/, { message: 'must be a Stripe webhook signing secret (whsec_…)' })
    .optional(),
  // Optional: Resend's own sandbox sender (works with zero setup, but only delivers to the
  // account owner's own address) is the default in resend-otp-sender.ts — only needed here to
  // override once a real sending domain is verified with Resend.
  RESEND_FROM_EMAIL: z.string().min(1).optional(),
  // Optional: where a reply to any email we send goes (the `Reply-To` header). The sender is a no-reply address, so set this to the
  // support inbox (support@wagon-wise.co.uk): otherwise a reply to the tester emails ("just reply to this email") is read by nobody.
  RESEND_REPLY_TO: z.string().min(1).optional(),
  // Optional pair: the mailbox WagonWise's own sales emails are sent from (the sales notebook's Send button), over Zoho Mail's SMTP.
  // Both unset means the Send button is off and drafts are copied or opened by hand. ZOHO_PASSWORD is an application-specific
  // password from the Zoho account's Security page, never the account password. Nothing else in WagonWise sends through this.
  ZOHO_USER: z.string().min(3).optional(),
  ZOHO_PASSWORD: z.string().min(1).optional(),
  // Zoho's SMTP server for the account's data centre. A paid, custom-domain mailbox uses the "smtppro" name (smtppro.zoho.uk for the
  // UK data centre, where the owner's mailbox is, smtppro.zoho.eu, smtppro.zoho.com); a free or personal one uses smtp.zoho.*. A login
  // refused with "535 Authentication Failed" on the right password usually means the wrong server.
  ZOHO_SMTP_HOST: z.string().min(1).default('smtp.zoho.eu'),
  // The name shown beside the address on a sales email.
  ZOHO_FROM_NAME: z.string().min(1).default('WagonWise'),
  // At most this many sales emails in any 24 hours, however many are asked for: Zoho slows or locks a mailbox that sends too much,
  // and a cold email that is flagged as spam harms every later one.
  SALES_EMAIL_DAILY_CAP: z.coerce.number().int().min(1).max(200).default(20),
  // How often the in-process outbox poller checks for pending events (decision 5, M1). 2s is
  // fast enough that a Phase 1 tester never notices the delay, without hammering the database
  // between polls.
  OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().min(100).default(2000),
  // Housekeeping timers inside core (platform/periodic-task.ts). Expiring a hazard only changes how
  // it is listed (routing already ignores an expired one), so every 5 minutes is plenty. Driver
  // positions are personal data: kept 30 days, swept hourly.
  // Weather warnings change a few times a day; the Met Office suggests polling about once a minute at most.
  WEATHER_POLL_INTERVAL_MS: z.coerce.number().int().min(30_000).default(300_000),
  HAZARD_EXPIRY_INTERVAL_MS: z.coerce.number().int().min(1000).default(300_000),
  POSITION_SWEEP_INTERVAL_MS: z.coerce.number().int().min(1000).default(3_600_000),
  JOB_POSITION_RETENTION_DAYS: z.coerce.number().int().min(1).default(30),
  // A planned route holds where the driver set off from, so route plans (with their ended trips) are
  // kept no longer than this. Swept on the same interval as the positions.
  ROUTE_RETENTION_DAYS: z.coerce.number().int().min(1).default(30),
  // M9's rough fuel-cost estimate (docs/progress.md) — one app-wide constant, not a live price
  // feed. Default is a rough UK average diesel price; update it here as prices actually move,
  // rather than wiring up a live feed for a number that's explicitly a rough estimate anyway.
  FUEL_PRICE_PER_LITRE_GBP: z.coerce.number().positive().default(1.6),
  // P2-M1.6: encrypts staff members' authenticator-app secrets at rest (AES-256-GCM). 32 random
  // bytes, base64 (`openssl rand -base64 32`). Optional: unset means a fresh key every boot,
  // fine for local dev, but every authenticator enrolment then becomes unreadable on restart.
  // Set it before any real staff account exists, and never lose it: the deployment guide keeps
  // it with the other secrets.
  STAFF_SECRET_KEY: z
    .string()
    .min(1)
    .optional()
    .refine((key) => key === undefined || Buffer.from(key, 'base64').length === 32, {
      message: 'must be 32 random bytes, base64-encoded (openssl rand -base64 32)',
    }),
});

export interface Config {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly host: string;
  readonly port: number;
  readonly logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  readonly databaseUrl: string;
  /** Where requests are served from; `databaseUrl` (the owner) when unset. */
  readonly appDatabaseUrl: string | undefined;
  readonly identityPrivateKeyPem: string | undefined;
  readonly internalKeys: readonly string[];
  readonly valhallaUrl: string;
  readonly expoAccessToken: string | undefined;
  readonly anthropicApiKey: string | undefined;
  readonly metOfficeApiKey: string | undefined;
  readonly tomtomApiKey: string | undefined;
  /** Where email-delivery alerts go; undefined means they are only logged. */
  readonly alertEmail: string | undefined;
  /** False opens sign-up with no invite code. */
  readonly driverInviteRequired: boolean;
  readonly newDriverDailyLimit: number;
  readonly otpSmsDailyLimit: number;
  /** True registers the password sign-in routes. */
  readonly driverPasswordSignIn: boolean;
  /** An app store review account whose sign-in code is a known one: undefined unless both settings are set (normal use). */
  readonly reviewAccount: { readonly email: string; readonly code: string } | undefined;
  /** True shows the market research contact switch in the portal and takes answers. */
  readonly researchContactEnabled: boolean;
  readonly googleOauthClientIds: readonly string[];
  readonly appleClientIds: readonly string[];
  readonly dvlaVesApiKey: string | undefined;
  /** DVSA's MOT history API: undefined unless all four of its settings are set. */
  readonly dvsaMot:
    | {
        readonly clientId: string;
        readonly clientSecret: string;
        readonly apiKey: string;
        readonly tokenUrl: string;
        readonly scope: string;
      }
    | undefined;
  readonly what3wordsApiKey: string | undefined;
  /** GOV.UK Fuel Finder (pump prices): undefined unless both its credentials are set. */
  readonly fuelFinder:
    | { readonly clientId: string; readonly clientSecret: string; readonly baseUrl: string }
    | undefined;
  readonly fuelRefreshIntervalMs: number;
  /** National Highways' closures feed: undefined unless the primary key is set. */
  readonly nationalHighways: { readonly keys: readonly string[]; readonly url: string } | undefined;
  readonly closuresRefreshIntervalMs: number;
  readonly trafficDailyRequestLimit: number;
  readonly trafficCacheTtlMs: number;
  readonly trafficIncidentCacheTtlMs: number;
  readonly dashboardUrl: string | undefined;
  readonly clickSendUsername: string | undefined;
  readonly clickSendApiKey: string | undefined;
  readonly resendApiKey: string | undefined;
  /** Set only when both Stripe values are. */
  readonly stripe: { readonly secretKey: string; readonly webhookSecret: string } | undefined;
  readonly resendFromEmail: string | undefined;
  readonly resendReplyTo: string | undefined;
  /** The Zoho mailbox sales emails go out from: undefined unless both its user and password are set (the Send button is then off). */
  readonly salesMail:
    | {
        readonly user: string;
        readonly password: string;
        readonly host: string;
        readonly fromName: string;
      }
    | undefined;
  readonly salesEmailDailyCap: number;
  readonly outboxPollIntervalMs: number;
  readonly weatherPollIntervalMs: number;
  readonly hazardExpiryIntervalMs: number;
  readonly positionSweepIntervalMs: number;
  readonly jobPositionRetentionDays: number;
  readonly routeRetentionDays: number;
  readonly fuelPricePerLitreGBP: number;
  /** Base64, 32 bytes, or undefined for a per-boot key (local dev only). */
  readonly staffSecretKey: string | undefined;
}

/** Thrown at boot when the environment is invalid; the process should exit, not limp on. */
export class ConfigError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`Invalid configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ConfigError';
  }
}

/**
 * The only place in the codebase that reads the process environment (AGENTS.md rule 4).
 * Everything else receives a `Config` as an argument. Takes `env` as a parameter so tests
 * never have to mutate global state.
 */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`),
    );
  }
  const values = parsed.data;
  const dvsaParts = {
    DVSA_MOT_CLIENT_ID: values.DVSA_MOT_CLIENT_ID,
    DVSA_MOT_CLIENT_SECRET: values.DVSA_MOT_CLIENT_SECRET,
    DVSA_MOT_API_KEY: values.DVSA_MOT_API_KEY,
    DVSA_MOT_TOKEN_URL: values.DVSA_MOT_TOKEN_URL,
  };
  const dvsaMissing = Object.entries(dvsaParts)
    .filter(([, v]) => v === undefined)
    .map(([k]) => k);
  if (dvsaMissing.length > 0 && dvsaMissing.length < 4) {
    throw new ConfigError([
      `DVSA MOT history needs all four of its settings together; missing: ${dvsaMissing.join(', ')}`,
    ]);
  }
  if ((values.FUEL_FINDER_ID === undefined) !== (values.FUEL_FINDER_SECRET === undefined)) {
    throw new ConfigError([
      `Fuel Finder needs FUEL_FINDER_ID and FUEL_FINDER_SECRET together; missing: ${
        values.FUEL_FINDER_ID === undefined ? 'FUEL_FINDER_ID' : 'FUEL_FINDER_SECRET'
      }`,
    ]);
  }
  if ((values.REVIEW_ACCOUNT_EMAIL === undefined) !== (values.REVIEW_ACCOUNT_CODE === undefined)) {
    throw new ConfigError([
      `The review account needs REVIEW_ACCOUNT_EMAIL and REVIEW_ACCOUNT_CODE together; missing: ${
        values.REVIEW_ACCOUNT_EMAIL === undefined ? 'REVIEW_ACCOUNT_EMAIL' : 'REVIEW_ACCOUNT_CODE'
      }`,
    ]);
  }
  if ((values.STRIPE_SECRET_KEY === undefined) !== (values.STRIPE_WEBHOOK_SECRET === undefined)) {
    throw new ConfigError([
      `Stripe needs STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET together; missing: ${
        values.STRIPE_SECRET_KEY === undefined ? 'STRIPE_SECRET_KEY' : 'STRIPE_WEBHOOK_SECRET'
      }`,
    ]);
  }
  return {
    nodeEnv: values.NODE_ENV,
    host: values.HOST,
    port: values.PORT,
    logLevel: values.LOG_LEVEL,
    databaseUrl: values.DATABASE_URL,
    appDatabaseUrl: values.APP_DATABASE_URL,
    identityPrivateKeyPem: values.IDENTITY_PRIVATE_KEY,
    internalKeys: values.INTERNAL_KEYS,
    valhallaUrl: values.VALHALLA_URL,
    expoAccessToken: values.EXPO_ACCESS_TOKEN,
    anthropicApiKey: values.ANTHROPIC_API_KEY,
    metOfficeApiKey: values.METOFFICE_API_KEY,
    tomtomApiKey: values.TOMTOM_API_KEY,
    what3wordsApiKey: values.W3W_API_KEY,
    alertEmail: values.ALERT_EMAIL,
    driverInviteRequired: values.DRIVER_INVITE_REQUIRED === 'true',
    newDriverDailyLimit: values.NEW_DRIVER_DAILY_LIMIT,
    otpSmsDailyLimit: values.OTP_SMS_DAILY_LIMIT,
    driverPasswordSignIn: values.DRIVER_PASSWORD_SIGN_IN === 'true',
    reviewAccount:
      values.REVIEW_ACCOUNT_EMAIL === undefined || values.REVIEW_ACCOUNT_CODE === undefined
        ? undefined
        : { email: values.REVIEW_ACCOUNT_EMAIL, code: values.REVIEW_ACCOUNT_CODE },
    researchContactEnabled: values.RESEARCH_CONTACT_ENABLED === 'true',
    googleOauthClientIds: commaList(values.GOOGLE_OAUTH_CLIENT_IDS),
    appleClientIds: commaList(values.APPLE_CLIENT_IDS),
    dvlaVesApiKey: values.DVLA_VES_API_KEY,
    dvsaMot:
      values.DVSA_MOT_CLIENT_ID === undefined ||
      values.DVSA_MOT_CLIENT_SECRET === undefined ||
      values.DVSA_MOT_API_KEY === undefined ||
      values.DVSA_MOT_TOKEN_URL === undefined
        ? undefined
        : {
            clientId: values.DVSA_MOT_CLIENT_ID,
            clientSecret: values.DVSA_MOT_CLIENT_SECRET,
            apiKey: values.DVSA_MOT_API_KEY,
            tokenUrl: values.DVSA_MOT_TOKEN_URL,
            scope: values.DVSA_MOT_SCOPE,
          },
    fuelFinder:
      values.FUEL_FINDER_ID === undefined || values.FUEL_FINDER_SECRET === undefined
        ? undefined
        : {
            clientId: values.FUEL_FINDER_ID,
            clientSecret: values.FUEL_FINDER_SECRET,
            baseUrl: values.FUEL_FINDER_URL,
          },
    fuelRefreshIntervalMs: values.FUEL_REFRESH_INTERVAL_MS,
    nationalHighways:
      values.NATIONAL_HIGHWAYS_PRIMARY_KEY === undefined
        ? undefined
        : {
            keys: [
              values.NATIONAL_HIGHWAYS_PRIMARY_KEY,
              ...(values.NATIONAL_HIGHWAYS_SECONDARY_KEY === undefined
                ? []
                : [values.NATIONAL_HIGHWAYS_SECONDARY_KEY]),
            ],
            url: values.NATIONAL_HIGHWAYS_CLOSURES_URL,
          },
    closuresRefreshIntervalMs: values.CLOSURES_REFRESH_INTERVAL_MS,
    trafficDailyRequestLimit: values.TRAFFIC_DAILY_REQUEST_LIMIT,
    trafficCacheTtlMs: values.TRAFFIC_CACHE_TTL_MS,
    trafficIncidentCacheTtlMs: values.TRAFFIC_INCIDENT_CACHE_TTL_MS,
    dashboardUrl: values.DASHBOARD_URL,
    clickSendUsername: values.CLICKSEND_USERNAME,
    clickSendApiKey: values.CLICKSEND_API_KEY,
    resendApiKey: values.RESEND_API_KEY,
    stripe:
      values.STRIPE_SECRET_KEY === undefined || values.STRIPE_WEBHOOK_SECRET === undefined
        ? undefined
        : { secretKey: values.STRIPE_SECRET_KEY, webhookSecret: values.STRIPE_WEBHOOK_SECRET },
    resendFromEmail: values.RESEND_FROM_EMAIL,
    resendReplyTo: values.RESEND_REPLY_TO,
    salesMail:
      values.ZOHO_USER === undefined || values.ZOHO_PASSWORD === undefined
        ? undefined
        : {
            user: values.ZOHO_USER,
            password: values.ZOHO_PASSWORD,
            host: values.ZOHO_SMTP_HOST,
            fromName: values.ZOHO_FROM_NAME,
          },
    salesEmailDailyCap: values.SALES_EMAIL_DAILY_CAP,
    outboxPollIntervalMs: values.OUTBOX_POLL_INTERVAL_MS,
    weatherPollIntervalMs: values.WEATHER_POLL_INTERVAL_MS,
    hazardExpiryIntervalMs: values.HAZARD_EXPIRY_INTERVAL_MS,
    positionSweepIntervalMs: values.POSITION_SWEEP_INTERVAL_MS,
    jobPositionRetentionDays: values.JOB_POSITION_RETENTION_DAYS,
    routeRetentionDays: values.ROUTE_RETENTION_DAYS,
    fuelPricePerLitreGBP: values.FUEL_PRICE_PER_LITRE_GBP,
    staffSecretKey: values.STAFF_SECRET_KEY,
  };
}
