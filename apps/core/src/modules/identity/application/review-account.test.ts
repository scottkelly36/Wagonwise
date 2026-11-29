import { beforeEach, describe, expect, it } from 'vitest';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { InMemoryUnitOfWork } from '../../../shared/testing/in-memory-unit-of-work.js';
import { SequentialIdGenerator } from '../../../shared/testing/sequential-id-generator.js';
import { MAX_OTP_ATTEMPTS } from '../domain/otp.js';
import { OTP_TTL_MS } from './issue-otp.js';
import {
  confirmPasswordReset,
  confirmSignup,
  passwordSignIn,
  requestPasswordReset,
  requestSignupCode,
  verifyPasswordSignIn,
  type PasswordAccountDeps,
} from './password-accounts.js';
import { FakeOtpSender } from './testing/fake-otp-sender.js';
import { FakePasswordHasher } from './testing/fake-password-hasher.js';
import { FakeTokenSigner } from './testing/fake-token-signer.js';
import { InMemoryCredentialRepository } from './testing/in-memory-credential-repository.js';
import { InMemoryDriverRepository } from './testing/in-memory-driver-repository.js';
import { InMemoryInviteCodeRepository } from './testing/in-memory-invite-code-repository.js';
import { InMemoryOtpRepository } from './testing/in-memory-otp-repository.js';
import { InMemorySessionRepository } from './testing/in-memory-session-repository.js';
import { SequentialOtpCodeGenerator } from './testing/sequential-otp-code-generator.js';
import { SequentialRefreshTokenGenerator } from './testing/sequential-refresh-token-generator.js';

const REVIEWER = 'reviewer@example.com';
const OTHER = 'sam@example.com';
const PASSWORD = 'a long enough password';
const KNOWN = '424242';

describe('the app store review account', () => {
  let deps: PasswordAccountDeps;
  let sender: FakeOtpSender;
  let clock: FakeClock;

  beforeEach(async () => {
    sender = new FakeOtpSender();
    clock = new FakeClock('2026-11-29T09:00:00.000Z');
    deps = {
      driverRepo: new InMemoryDriverRepository(),
      inviteCodeRepo: new InMemoryInviteCodeRepository(),
      credentialRepo: new InMemoryCredentialRepository(),
      otpRepo: new InMemoryOtpRepository(),
      otpSender: sender,
      otpCodeGenerator: new SequentialOtpCodeGenerator(),
      passwordHasher: new FakePasswordHasher(),
      sessionRepo: new InMemorySessionRepository(),
      tokenSigner: new FakeTokenSigner(),
      refreshTokenGenerator: new SequentialRefreshTokenGenerator(),
      unitOfWork: new InMemoryUnitOfWork(),
      inviteRequired: false,
      clock,
      ids: new SequentialIdGenerator(),
      reviewAccount: { email: REVIEWER, code: KNOWN },
    };
    // Both accounts are made the ordinary way, with a real code sent to the address.
    for (const email of [REVIEWER, OTHER]) {
      expect((await requestSignupCode(deps, { email })).ok).toBe(true);
      const code = sender.sent.at(-1)?.code ?? '';
      expect(code).not.toBe(KNOWN);
      expect((await confirmSignup(deps, { email, password: PASSWORD, code })).ok).toBe(true);
    }
    sender.sent.length = 0;
  });

  it('signs the review account in with its password and the known code, with nothing sent', async () => {
    expect((await passwordSignIn(deps, { identifier: REVIEWER, password: PASSWORD })).ok).toBe(
      true,
    );
    expect(sender.sent).toEqual([]);
    const signedIn = await verifyPasswordSignIn(deps, { identifier: REVIEWER, code: KNOWN });
    expect(signedIn.ok).toBe(true);
    if (signedIn.ok) expect(signedIn.value.driver.identifier).toBe(REVIEWER);
  });

  it('takes the address as typed, in any case', async () => {
    expect(
      (await passwordSignIn(deps, { identifier: ' Reviewer@Example.COM ', password: PASSWORD })).ok,
    ).toBe(true);
    expect(sender.sent).toEqual([]);
  });

  it('still needs the password: a wrong one sends nothing and gives no code to use', async () => {
    const wrong = await passwordSignIn(deps, {
      identifier: REVIEWER,
      password: 'not the password',
    });
    expect(wrong).toMatchObject({ ok: false, error: { tag: 'InvalidCredentials' } });
    const tried = await verifyPasswordSignIn(deps, { identifier: REVIEWER, code: KNOWN });
    expect(tried).toMatchObject({ ok: false, error: { tag: 'OtpAlreadyConsumed' } });
  });

  it('still locks the account after five wrong passwords, even for the right one after', async () => {
    for (let i = 0; i < 5; i++) {
      await passwordSignIn(deps, { identifier: REVIEWER, password: 'not the password' });
    }
    const locked = await passwordSignIn(deps, { identifier: REVIEWER, password: PASSWORD });
    expect(locked).toMatchObject({ ok: false, error: { tag: 'TooManyAttempts' } });
  });

  it('uses the code up with one sign-in, and expires it after ten minutes', async () => {
    await passwordSignIn(deps, { identifier: REVIEWER, password: PASSWORD });
    expect((await verifyPasswordSignIn(deps, { identifier: REVIEWER, code: KNOWN })).ok).toBe(true);
    expect(await verifyPasswordSignIn(deps, { identifier: REVIEWER, code: KNOWN })).toMatchObject({
      ok: false,
      error: { tag: 'OtpAlreadyConsumed' },
    });

    await passwordSignIn(deps, { identifier: REVIEWER, password: PASSWORD });
    clock.advance(OTP_TTL_MS + 1000);
    expect(await verifyPasswordSignIn(deps, { identifier: REVIEWER, code: KNOWN })).toMatchObject({
      ok: false,
      error: { tag: 'OtpExpired' },
    });
  });

  it('still counts wrong guesses, and refuses after five', async () => {
    await passwordSignIn(deps, { identifier: REVIEWER, password: PASSWORD });
    for (let i = 0; i < MAX_OTP_ATTEMPTS; i++) {
      expect(
        await verifyPasswordSignIn(deps, { identifier: REVIEWER, code: '000000' }),
      ).toMatchObject({ ok: false, error: { tag: 'OtpIncorrect' } });
    }
    expect(await verifyPasswordSignIn(deps, { identifier: REVIEWER, code: KNOWN })).toMatchObject({
      ok: false,
      error: { tag: 'TooManyAttempts' },
    });
  });

  it('changes nothing for any other account: it gets a real code, and the known one does not work for it', async () => {
    await passwordSignIn(deps, { identifier: OTHER, password: PASSWORD });
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]?.identifier).toBe(OTHER);
    expect(sender.sent[0]?.code).not.toBe(KNOWN);
    expect(await verifyPasswordSignIn(deps, { identifier: OTHER, code: KNOWN })).toMatchObject({
      ok: false,
      error: { tag: 'OtpIncorrect' },
    });
    expect(
      (await verifyPasswordSignIn(deps, { identifier: OTHER, code: sender.sent[0]?.code ?? '' }))
        .ok,
    ).toBe(true);
  });

  it('does not touch sign-up or password reset: both still send a real code to the address', async () => {
    // Reset on the review account: a real code goes to the inbox, and the known code does not reset the password.
    await requestPasswordReset(deps, { email: REVIEWER });
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]?.identifier).toBe(REVIEWER);
    expect(sender.sent[0]?.code).not.toBe(KNOWN);
    const reset = await confirmPasswordReset(deps, {
      email: REVIEWER,
      code: KNOWN,
      newPassword: 'another long password',
    });
    expect(reset).toMatchObject({ ok: false, error: { tag: 'OtpIncorrect' } });

    // The address of an account that does not exist yet: sign-up sends a real code (the account is not made by the known one).
    const unused = { ...deps, reviewAccount: { email: 'new-reviewer@example.com', code: KNOWN } };
    sender.sent.length = 0;
    expect((await requestSignupCode(unused, { email: 'new-reviewer@example.com' })).ok).toBe(true);
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]?.code).not.toBe(KNOWN);
    expect(
      await confirmSignup(unused, {
        email: 'new-reviewer@example.com',
        password: PASSWORD,
        code: KNOWN,
      }),
    ).toMatchObject({ ok: false, error: { tag: 'OtpIncorrect' } });
  });

  it('does nothing at all when the setting is off: the review address gets a real code like anyone', async () => {
    const off = { ...deps, reviewAccount: undefined };
    await passwordSignIn(off, { identifier: REVIEWER, password: PASSWORD });
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]?.code).not.toBe(KNOWN);
    expect(await verifyPasswordSignIn(off, { identifier: REVIEWER, code: KNOWN })).toMatchObject({
      ok: false,
      error: { tag: 'OtpIncorrect' },
    });
  });
});
