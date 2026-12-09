import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig, PRODUCT_NAME } from './config.js';

const ED25519_PEM = generateKeyPairSync('ed25519')
  .privateKey.export({ type: 'pkcs8', format: 'pem' })
  .toString();
// A validly-formed PEM, but the wrong key type — must be rejected specifically for that, not
// merely for being unparseable.
const RSA_PEM = generateKeyPairSync('rsa', { modulusLength: 2048 })
  .privateKey.export({ type: 'pkcs8', format: 'pem' })
  .toString();

describe('loadConfig', () => {
  it('needs nothing set: every variable has a safe local default', () => {
    expect(loadConfig({})).toEqual({
      nodeEnv: 'development',
      host: '127.0.0.1',
      port: 3001,
      logLevel: 'info',
      databaseUrl: 'postgres://wagonwise:wagonwise@127.0.0.1:5432/wagonwise',
      appDatabaseUrl: undefined,
      identityPrivateKeyPem: undefined,
      internalKeys: ['local-dev-internal-key'],
      valhallaUrl: 'http://127.0.0.1:8002',
      expoAccessToken: undefined,
      anthropicApiKey: undefined,
      metOfficeApiKey: undefined,
      tomtomApiKey: undefined,
      what3wordsApiKey: undefined,
      alertEmail: undefined,
      driverInviteRequired: true,
      newDriverDailyLimit: 1000,
      otpSmsDailyLimit: 500,
      driverPasswordSignIn: false,
      researchContactEnabled: false,
      googleOauthClientIds: [],
      appleClientIds: [],
      dvlaVesApiKey: undefined,
      dvsaMot: undefined,
      fuelFinder: undefined,
      nationalHighways: undefined,
      closuresRefreshIntervalMs: 600_000,
      fuelRefreshIntervalMs: 3_600_000,
      trafficDailyRequestLimit: 2000,
      trafficCacheTtlMs: 600_000,
      trafficIncidentCacheTtlMs: 900_000,
      dashboardUrl: undefined,
      clickSendUsername: undefined,
      clickSendApiKey: undefined,
      resendApiKey: undefined,
      salesMail: undefined,
      salesEmailDailyCap: 20,
      resendFromEmail: undefined,
      outboxPollIntervalMs: 2000,
      weatherPollIntervalMs: 300_000,
      hazardExpiryIntervalMs: 300_000,
      positionSweepIntervalMs: 3_600_000,
      jobPositionRetentionDays: 30,
      routeRetentionDays: 30,
      fuelPricePerLitreGBP: 1.6,
      staffSecretKey: undefined,
    });
  });

  describe('DVSA MOT history settings', () => {
    const all = {
      DVSA_MOT_CLIENT_ID: 'client-id',
      DVSA_MOT_CLIENT_SECRET: 'client-secret',
      DVSA_MOT_API_KEY: 'api-key',
      DVSA_MOT_TOKEN_URL: 'https://login.microsoftonline.com/tenant/oauth2/v2.0/token',
    };

    it('is off when none is set', () => {
      expect(loadConfig({}).dvsaMot).toBeUndefined();
    });

    it('is on when all four are set, with the usual scope unless one is given', () => {
      expect(loadConfig(all).dvsaMot).toEqual({
        clientId: 'client-id',
        clientSecret: 'client-secret',
        apiKey: 'api-key',
        tokenUrl: 'https://login.microsoftonline.com/tenant/oauth2/v2.0/token',
        scope: 'https://tapi.dvsa.gov.uk/.default',
      });
      expect(
        loadConfig({ ...all, DVSA_MOT_SCOPE: 'https://example/.default' }).dvsaMot?.scope,
      ).toBe('https://example/.default');
    });

    it('stops the boot when only some are set, naming the ones missing', () => {
      const partial = { DVSA_MOT_CLIENT_ID: 'client-id', DVSA_MOT_API_KEY: 'api-key' };
      expect(() => loadConfig(partial)).toThrow(ConfigError);
      expect(() => loadConfig(partial)).toThrow(/DVSA_MOT_CLIENT_SECRET, DVSA_MOT_TOKEN_URL/);
    });

    it('rejects a token address that is not a web address', () => {
      expect(() => loadConfig({ ...all, DVSA_MOT_TOKEN_URL: 'not a url' })).toThrow(ConfigError);
    });
  });

  describe('National Highways closures settings', () => {
    const URL = 'https://api.data.nationalhighways.co.uk/roads/v2.0/closures';

    it('is off without the primary key', () => {
      expect(loadConfig({}).nationalHighways).toBeUndefined();
      // A secondary alone is not enough: it is only the spare.
      expect(
        loadConfig({ NATIONAL_HIGHWAYS_SECONDARY_KEY: 'spare' }).nationalHighways,
      ).toBeUndefined();
    });

    it('is on with the primary key, which is tried first, then the secondary if there is one', () => {
      expect(loadConfig({ NATIONAL_HIGHWAYS_PRIMARY_KEY: 'one' }).nationalHighways).toEqual({
        keys: ['one'],
        url: URL,
      });
      expect(
        loadConfig({
          NATIONAL_HIGHWAYS_PRIMARY_KEY: 'one',
          NATIONAL_HIGHWAYS_SECONDARY_KEY: 'two',
          NATIONAL_HIGHWAYS_CLOSURES_URL: 'https://example.test/closures',
        }).nationalHighways,
      ).toEqual({ keys: ['one', 'two'], url: 'https://example.test/closures' });
    });

    it('refreshes every ten minutes by default and never more often than every five', () => {
      expect(loadConfig({}).closuresRefreshIntervalMs).toBe(600_000);
      expect(loadConfig({ CLOSURES_REFRESH_INTERVAL_MS: '900000' }).closuresRefreshIntervalMs).toBe(
        900_000,
      );
      expect(() => loadConfig({ CLOSURES_REFRESH_INTERVAL_MS: '60000' })).toThrow(ConfigError);
    });
  });

  describe('Stripe settings', () => {
    const both = { STRIPE_SECRET_KEY: 'sk_test_abc123', STRIPE_WEBHOOK_SECRET: 'whsec_abc123' };

    it('is off when neither is set, on when both are', () => {
      expect(loadConfig({}).stripe).toBeUndefined();
      expect(loadConfig(both).stripe).toEqual({
        secretKey: 'sk_test_abc123',
        webhookSecret: 'whsec_abc123',
      });
    });

    it('stops the boot when only one is set, naming the one missing and never printing a value', () => {
      expect(() => loadConfig({ STRIPE_SECRET_KEY: 'sk_test_abc123' })).toThrow(
        /missing: STRIPE_WEBHOOK_SECRET/,
      );
      expect(() => loadConfig({ STRIPE_WEBHOOK_SECRET: 'whsec_abc123' })).toThrow(
        /missing: STRIPE_SECRET_KEY/,
      );
      expect(() => loadConfig({ STRIPE_SECRET_KEY: 'sk_test_abc123' })).not.toThrow(/abc123/);
    });

    it('refuses a value that is not the right kind of key, such as the publishable key', () => {
      expect(() => loadConfig({ ...both, STRIPE_SECRET_KEY: 'pk_test_abc123' })).toThrow(
        ConfigError,
      );
      expect(() => loadConfig({ ...both, STRIPE_WEBHOOK_SECRET: 'abc123' })).toThrow(ConfigError);
    });
  });

  describe('Review account settings', () => {
    const both = { REVIEW_ACCOUNT_EMAIL: ' Reviewer@Example.com ', REVIEW_ACCOUNT_CODE: '123456' };

    it('is off when neither is set, on when both are, with the address tidied', () => {
      expect(loadConfig({}).reviewAccount).toBeUndefined();
      expect(loadConfig(both).reviewAccount).toEqual({
        email: 'reviewer@example.com',
        code: '123456',
      });
    });

    it('stops the boot when only one is set, and never prints the code', () => {
      expect(() => loadConfig({ REVIEW_ACCOUNT_EMAIL: 'reviewer@example.com' })).toThrow(
        /missing: REVIEW_ACCOUNT_CODE/,
      );
      expect(() => loadConfig({ REVIEW_ACCOUNT_CODE: '123456' })).toThrow(
        /missing: REVIEW_ACCOUNT_EMAIL/,
      );
      expect(() => loadConfig({ REVIEW_ACCOUNT_CODE: '123456' })).not.toThrow(/123456/);
    });

    it('refuses a code that is not six digits, and an address that is not an email', () => {
      for (const code of ['12345', '1234567', 'abcdef', '12 456']) {
        expect(() => loadConfig({ ...both, REVIEW_ACCOUNT_CODE: code })).toThrow(ConfigError);
      }
      expect(() => loadConfig({ ...both, REVIEW_ACCOUNT_EMAIL: '+447700900123' })).toThrow(
        ConfigError,
      );
    });
  });

  describe('Fuel Finder settings', () => {
    const both = { FUEL_FINDER_ID: 'the-id', FUEL_FINDER_SECRET: 'the-secret' };

    it('is off when neither is set', () => {
      expect(loadConfig({}).fuelFinder).toBeUndefined();
    });

    it('is on when both are set, at the live service unless an address is given', () => {
      expect(loadConfig(both).fuelFinder).toEqual({
        clientId: 'the-id',
        clientSecret: 'the-secret',
        baseUrl: 'https://www.fuel-finder.service.gov.uk/api/v1',
      });
      expect(
        loadConfig({ ...both, FUEL_FINDER_URL: 'https://test.fuel-finder.service.gov.uk/api/v1' })
          .fuelFinder?.baseUrl,
      ).toBe('https://test.fuel-finder.service.gov.uk/api/v1');
    });

    it('stops the boot when only one is set, naming the one missing and never printing a value', () => {
      expect(() => loadConfig({ FUEL_FINDER_ID: 'the-id' })).toThrow(/missing: FUEL_FINDER_SECRET/);
      expect(() => loadConfig({ FUEL_FINDER_SECRET: 'the-secret' })).toThrow(
        /missing: FUEL_FINDER_ID/,
      );
      expect(() => loadConfig({ FUEL_FINDER_ID: 'the-id' })).not.toThrow(/the-id/);
    });

    it('rejects an address that is not a web address', () => {
      expect(() => loadConfig({ ...both, FUEL_FINDER_URL: 'not a url' })).toThrow(ConfigError);
    });

    it('refreshes hourly unless told otherwise, and never more often than every ten minutes', () => {
      expect(loadConfig({}).fuelRefreshIntervalMs).toBe(3_600_000);
      expect(loadConfig({ FUEL_REFRESH_INTERVAL_MS: '1800000' }).fuelRefreshIntervalMs).toBe(
        1_800_000,
      );
      expect(() => loadConfig({ FUEL_REFRESH_INTERVAL_MS: '60000' })).toThrow(ConfigError);
    });
  });

  it('accepts a 32-byte base64 STAFF_SECRET_KEY and rejects any other length', () => {
    const key = Buffer.alloc(32, 7).toString('base64');
    expect(loadConfig({ STAFF_SECRET_KEY: key }).staffSecretKey).toBe(key);
    expect(() => loadConfig({ STAFF_SECRET_KEY: Buffer.alloc(16).toString('base64') })).toThrow(
      ConfigError,
    );
  });

  it('reads overrides, coercing PORT from its string form', () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      HOST: '0.0.0.0',
      PORT: '8080',
      LOG_LEVEL: 'warn',
      DATABASE_URL: 'postgresql://user:pw@db.internal:5432/wagonwise',
      APP_DATABASE_URL: 'postgresql://wagonwise_app:pw@db.internal:5432/wagonwise',
      IDENTITY_PRIVATE_KEY: ED25519_PEM,
      INTERNAL_KEYS: 'key-one, key-two',
      VALHALLA_URL: 'http://valhalla.internal:8002',
      EXPO_ACCESS_TOKEN: 'expo-secret-token',
      ANTHROPIC_API_KEY: 'anthropic-secret-key',
      METOFFICE_API_KEY: 'met-secret-key',
      TOMTOM_API_KEY: 'tomtom-secret-key',
      W3W_API_KEY: 'w3w-key',
      ALERT_EMAIL: 'owner@example.com',
      DRIVER_INVITE_REQUIRED: 'false',
      DRIVER_PASSWORD_SIGN_IN: 'true',
      GOOGLE_OAUTH_CLIENT_IDS: ' web.apps.googleusercontent.com, ios.apps.googleusercontent.com ,',
      APPLE_CLIENT_IDS: 'uk.co.wagonwise.driver',
      DVLA_VES_API_KEY: 'dvla-secret-key',
      TRAFFIC_DAILY_REQUEST_LIMIT: '1500',
      TRAFFIC_CACHE_TTL_MS: '120000',
      DASHBOARD_URL: 'https://dashboard.example.com',
      CLICKSEND_USERNAME: 'driver@example.com',
      CLICKSEND_API_KEY: 'clicksend-secret-key',
      RESEND_API_KEY: 'resend-secret-key',
      RESEND_FROM_EMAIL: 'WagonWise <noreply@wagon-wise.co.uk>',
      OUTBOX_POLL_INTERVAL_MS: '500',
      FUEL_PRICE_PER_LITRE_GBP: '1.75',
    });
    expect(config).toEqual({
      nodeEnv: 'production',
      host: '0.0.0.0',
      port: 8080,
      logLevel: 'warn',
      databaseUrl: 'postgresql://user:pw@db.internal:5432/wagonwise',
      appDatabaseUrl: 'postgresql://wagonwise_app:pw@db.internal:5432/wagonwise',
      identityPrivateKeyPem: ED25519_PEM,
      internalKeys: ['key-one', 'key-two'],
      valhallaUrl: 'http://valhalla.internal:8002',
      expoAccessToken: 'expo-secret-token',
      anthropicApiKey: 'anthropic-secret-key',
      metOfficeApiKey: 'met-secret-key',
      tomtomApiKey: 'tomtom-secret-key',
      what3wordsApiKey: 'w3w-key',
      dvlaVesApiKey: 'dvla-secret-key',
      alertEmail: 'owner@example.com',
      driverInviteRequired: false,
      newDriverDailyLimit: 1000,
      otpSmsDailyLimit: 500,
      driverPasswordSignIn: true,
      researchContactEnabled: false,
      googleOauthClientIds: ['web.apps.googleusercontent.com', 'ios.apps.googleusercontent.com'],
      appleClientIds: ['uk.co.wagonwise.driver'],
      trafficDailyRequestLimit: 1500,
      trafficCacheTtlMs: 120_000,
      trafficIncidentCacheTtlMs: 900_000,
      dashboardUrl: 'https://dashboard.example.com',
      clickSendUsername: 'driver@example.com',
      clickSendApiKey: 'clicksend-secret-key',
      resendApiKey: 'resend-secret-key',
      salesMail: undefined,
      salesEmailDailyCap: 20,
      resendFromEmail: 'WagonWise <noreply@wagon-wise.co.uk>',
      outboxPollIntervalMs: 500,
      weatherPollIntervalMs: 300_000,
      hazardExpiryIntervalMs: 300_000,
      positionSweepIntervalMs: 3_600_000,
      jobPositionRetentionDays: 30,
      routeRetentionDays: 30,
      fuelPricePerLitreGBP: 1.75,
      nationalHighways: undefined,
      closuresRefreshIntervalMs: 600_000,
      fuelRefreshIntervalMs: 3_600_000,
      staffSecretKey: undefined,
    });
  });

  it('defaults INTERNAL_KEYS to a single well-known local-dev value', () => {
    expect(loadConfig({}).internalKeys).toEqual(['local-dev-internal-key']);
  });

  it('splits INTERNAL_KEYS on commas and trims whitespace, dropping empty entries', () => {
    expect(loadConfig({ INTERNAL_KEYS: ' a , b ,, c ' }).internalKeys).toEqual(['a', 'b', 'c']);
  });

  it('rejects an INTERNAL_KEYS that is only commas/whitespace (no real key survives)', () => {
    expect(() => loadConfig({ INTERNAL_KEYS: ' , , ' })).toThrow(ConfigError);
  });

  it('rejects an empty INTERNAL_KEYS', () => {
    expect(() => loadConfig({ INTERNAL_KEYS: '' })).toThrow(ConfigError);
  });

  it('leaves IDENTITY_PRIVATE_KEY undefined when unset', () => {
    expect(loadConfig({}).identityPrivateKeyPem).toBeUndefined();
  });

  it('accepts a real Ed25519 PKCS8 PEM', () => {
    expect(() => loadConfig({ IDENTITY_PRIVATE_KEY: ED25519_PEM })).not.toThrow();
  });

  it('accepts the same PEM with real newlines replaced by literal \\n (the env-var form)', () => {
    const escaped = ED25519_PEM.replaceAll('\n', '\\n');
    const config = loadConfig({ IDENTITY_PRIVATE_KEY: escaped });
    expect(config.identityPrivateKeyPem).toBe(ED25519_PEM); // normalised back to real newlines
  });

  it.each([
    ['garbage', 'not-a-pem-at-all'],
    ['an RSA key, the wrong algorithm', RSA_PEM],
    ['empty', ''],
  ])('rejects an IDENTITY_PRIVATE_KEY that is %s', (_label, value) => {
    expect(() => loadConfig({ IDENTITY_PRIVATE_KEY: value })).toThrow(ConfigError);
  });

  it('defaults DATABASE_URL to match infra/docker/compose.yml, so a fresh clone just works', () => {
    expect(loadConfig({}).databaseUrl).toBe(
      'postgres://wagonwise:wagonwise@127.0.0.1:5432/wagonwise',
    );
  });

  it.each([
    ['not a URL at all', 'not-a-url'],
    ['the wrong protocol', 'mysql://user:pw@127.0.0.1:3306/wagonwise'],
    ['http, which is not a database', 'http://127.0.0.1:5432/wagonwise'],
    ['empty', ''],
  ])('rejects a DATABASE_URL that is %s', (_label, databaseUrl) => {
    expect(() => loadConfig({ DATABASE_URL: databaseUrl })).toThrow(ConfigError);
  });

  it('accepts both the postgres:// and postgresql:// schemes', () => {
    expect(() =>
      loadConfig({ DATABASE_URL: 'postgres://u:p@127.0.0.1:5432/wagonwise' }),
    ).not.toThrow();
    expect(() =>
      loadConfig({ DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/wagonwise' }),
    ).not.toThrow();
  });

  it('defaults VALHALLA_URL to match infra/docker/compose.yml’s published port, so a fresh clone just works', () => {
    expect(loadConfig({}).valhallaUrl).toBe('http://127.0.0.1:8002');
  });

  it('rejects a VALHALLA_URL that is not a URL at all', () => {
    expect(() => loadConfig({ VALHALLA_URL: 'not-a-url' })).toThrow(ConfigError);
  });

  it('accepts a VALHALLA_URL override', () => {
    expect(loadConfig({ VALHALLA_URL: 'http://valhalla.internal:8002' }).valhallaUrl).toBe(
      'http://valhalla.internal:8002',
    );
  });

  it('defaults EXPO_ACCESS_TOKEN to undefined — Expo’s push API works without one', () => {
    expect(loadConfig({}).expoAccessToken).toBeUndefined();
  });

  it('accepts an EXPO_ACCESS_TOKEN override', () => {
    expect(loadConfig({ EXPO_ACCESS_TOKEN: 'expo-secret-token' }).expoAccessToken).toBe(
      'expo-secret-token',
    );
  });

  it('rejects an empty-string EXPO_ACCESS_TOKEN', () => {
    expect(() => loadConfig({ EXPO_ACCESS_TOKEN: '' })).toThrow(ConfigError);
  });

  it('defaults ANTHROPIC_API_KEY to undefined — voice reports fall back to NullHazardParser', () => {
    expect(loadConfig({}).anthropicApiKey).toBeUndefined();
  });

  it('accepts an ANTHROPIC_API_KEY override', () => {
    expect(loadConfig({ ANTHROPIC_API_KEY: 'anthropic-secret-key' }).anthropicApiKey).toBe(
      'anthropic-secret-key',
    );
  });

  it('rejects an empty-string ANTHROPIC_API_KEY', () => {
    expect(() => loadConfig({ ANTHROPIC_API_KEY: '' })).toThrow(ConfigError);
  });

  it('defaults CLICKSEND_USERNAME and CLICKSEND_API_KEY to undefined — OTPs fall back to ConsoleOtpSender', () => {
    const config = loadConfig({});
    expect(config.clickSendUsername).toBeUndefined();
    expect(config.clickSendApiKey).toBeUndefined();
  });

  it('accepts CLICKSEND_USERNAME and CLICKSEND_API_KEY overrides', () => {
    const config = loadConfig({
      CLICKSEND_USERNAME: 'driver@example.com',
      CLICKSEND_API_KEY: 'clicksend-secret-key',
    });
    expect(config.clickSendUsername).toBe('driver@example.com');
    expect(config.clickSendApiKey).toBe('clicksend-secret-key');
  });

  it('rejects an empty-string CLICKSEND_USERNAME or CLICKSEND_API_KEY', () => {
    expect(() => loadConfig({ CLICKSEND_USERNAME: '' })).toThrow(ConfigError);
    expect(() => loadConfig({ CLICKSEND_API_KEY: '' })).toThrow(ConfigError);
  });

  it('defaults RESEND_API_KEY and RESEND_FROM_EMAIL to undefined — email OTPs fall back to ConsoleOtpSender', () => {
    const config = loadConfig({});
    expect(config.resendApiKey).toBeUndefined();
    expect(config.resendFromEmail).toBeUndefined();
  });

  it('accepts RESEND_API_KEY and RESEND_FROM_EMAIL overrides', () => {
    const config = loadConfig({
      RESEND_API_KEY: 'resend-secret-key',
      RESEND_FROM_EMAIL: 'WagonWise <noreply@wagon-wise.co.uk>',
    });
    expect(config.resendApiKey).toBe('resend-secret-key');
    expect(config.resendFromEmail).toBe('WagonWise <noreply@wagon-wise.co.uk>');
  });

  it('rejects an empty-string RESEND_API_KEY or RESEND_FROM_EMAIL', () => {
    expect(() => loadConfig({ RESEND_API_KEY: '' })).toThrow(ConfigError);
    expect(() => loadConfig({ RESEND_FROM_EMAIL: '' })).toThrow(ConfigError);
  });

  it('defaults RESEND_REPLY_TO to undefined, accepts one, and rejects an empty one', () => {
    expect(loadConfig({}).resendReplyTo).toBeUndefined();
    expect(loadConfig({ RESEND_REPLY_TO: 'support@wagon-wise.co.uk' }).resendReplyTo).toBe(
      'support@wagon-wise.co.uk',
    );
    expect(() => loadConfig({ RESEND_REPLY_TO: '' })).toThrow(ConfigError);
  });

  it('defaults the housekeeping settings and rejects a retention under one day', () => {
    const config = loadConfig({});
    expect(config.hazardExpiryIntervalMs).toBe(300_000);
    expect(config.positionSweepIntervalMs).toBe(3_600_000);
    expect(config.jobPositionRetentionDays).toBe(30);
    expect(config.routeRetentionDays).toBe(30);
    expect(() => loadConfig({ ROUTE_RETENTION_DAYS: '0' })).toThrow(ConfigError);
    expect(loadConfig({ JOB_POSITION_RETENTION_DAYS: '7' }).jobPositionRetentionDays).toBe(7);
    expect(() => loadConfig({ JOB_POSITION_RETENTION_DAYS: '0' })).toThrow(ConfigError);
  });

  it('defaults OUTBOX_POLL_INTERVAL_MS to 2000', () => {
    expect(loadConfig({}).outboxPollIntervalMs).toBe(2000);
  });

  it('coerces and accepts an OUTBOX_POLL_INTERVAL_MS override', () => {
    expect(loadConfig({ OUTBOX_POLL_INTERVAL_MS: '5000' }).outboxPollIntervalMs).toBe(5000);
  });

  it('rejects an OUTBOX_POLL_INTERVAL_MS below the 100ms floor', () => {
    expect(() => loadConfig({ OUTBOX_POLL_INTERVAL_MS: '10' })).toThrow(ConfigError);
  });

  it('ignores unrelated environment variables', () => {
    expect(() => loadConfig({ PATH: '/usr/bin', HOME: '/home/x' })).not.toThrow();
  });

  it.each([
    ['not a number', 'abc'],
    ['zero', '0'],
    ['out of range', '70000'],
    ['fractional', '80.5'],
    ['empty', ''],
  ])('rejects a PORT that is %s', (_label, port) => {
    expect(() => loadConfig({ PORT: port })).toThrow(ConfigError);
  });

  it('rejects an unknown LOG_LEVEL and an unknown NODE_ENV', () => {
    expect(() => loadConfig({ LOG_LEVEL: 'loud' })).toThrow(ConfigError);
    expect(() => loadConfig({ NODE_ENV: 'staging' })).toThrow(ConfigError);
  });

  it('reports every problem at once, naming each variable', () => {
    try {
      loadConfig({ PORT: 'abc', LOG_LEVEL: 'loud' });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      const problems = (error as ConfigError).problems.join('\n');
      expect(problems).toContain('PORT');
      expect(problems).toContain('LOG_LEVEL');
    }
  });
});

describe('PRODUCT_NAME', () => {
  it('is the single home of the working name', () => {
    expect(PRODUCT_NAME).toBe('WagonWise');
  });
});
