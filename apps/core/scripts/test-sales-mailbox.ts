/**
 * Checks the Zoho sales mailbox settings by sending ONE email to an address you give, from the mailbox in `.env`
 * (ZOHO_USER, ZOHO_PASSWORD, and ZOHO_SMTP_HOST if the account is not on the EU data centre). Prints what Zoho said.
 *
 *   pnpm --filter @wagonwise/core sales:mailbox-test you@example.com
 *
 * It touches no database and logs nothing in the sales notebook. Run it only for an address you own.
 */
import { loadConfig } from '../src/config.js';
import { ZohoSalesMailer } from '../src/modules/sales/api.js';

const to = process.argv[2];
if (to === undefined || !to.includes('@')) {
  console.error('Usage: pnpm --filter @wagonwise/core sales:mailbox-test <your own email address>');
  process.exit(1);
}
const mail = loadConfig(process.env).salesMail;
if (mail === undefined) {
  console.error('ZOHO_USER and ZOHO_PASSWORD are not both set in apps/core/.env.');
  process.exit(1);
}
console.log(`Sending one test email from ${mail.user} through ${mail.host} to ${to} …`);
try {
  await new ZohoSalesMailer(mail).send({
    to,
    subject: 'WagonWise sales mailbox test',
    text: 'If you can read this, the portal can send sales emails from this mailbox.',
  });
  console.log('Zoho accepted the message. Check the inbox (and spam) of the address above.');
} catch (error) {
  console.error('Zoho refused it:', error instanceof Error ? error.message : error);
  process.exit(1);
}
