/**
 * The look of WagonWise's sales emails. One pure function turns the plain words of a draft into the branded email, so the portal's
 * preview and core's send use the very same code: what the owner sees is what goes out. Nothing here touches the network.
 *
 * The words stay plain text, so the owner can edit them and core can check them (no `[bracket]` left, the way to say no). A few
 * marks give them shape:
 * - a blank line starts a new paragraph;
 * - lines that all start with `- ` become a ticked list;
 * - `**like this**` is bold;
 * - a line that is only an `https://` address becomes the button;
 * - the paragraph that says how to say no ("get in touch again") is set as small print under the signature.
 *
 * The headline and the proof strip come from the kind of email and the problem led with, never from the words, and the signature
 * and company footer are always added here (the footer is required on a limited company's business emails, so it cannot be edited
 * out). Every piece of text is escaped before it goes into the HTML.
 */

export const SALES_EMAIL_PROBLEMS = ['checks', 'dates', 'chasing', 'profit'] as const;
export type SalesEmailProblem = (typeof SALES_EMAIL_PROBLEMS)[number];

type Kind = 'cold' | 'listening' | 'week' | 'month' | 'demo';

/** Who the emails are from. */
export const SENDER_NAME = 'Scott Kelly';
export const SENDER_ROLE = 'CEO';

export interface SalesEmailLook {
  /** The problem the email leads with: chooses the headline of a first email. */
  readonly problem: SalesEmailProblem;
  /** Both app stores are live, which changes what the proof strip says. */
  readonly storesLive: boolean;
  /** The sender's own number for the signature; left out when empty. */
  readonly phone?: string | undefined;
}

export interface RenderSalesEmailInput {
  readonly kind: Kind;
  readonly body: string;
  /** Without it the email has no headline or strip: the words, the signature and the footer only. */
  readonly look?: SalesEmailLook | undefined;
}

export interface RenderedSalesEmail {
  readonly text: string;
  readonly html: string;
}

const NAVY = '#0b1220';
const BLUE = '#1a73e8';
const SKY = '#7fb2ff';
const BG = '#f3f6fb';
const TEXT = '#0f1a2e';
const MUTED = '#55617a';
const LINE = '#d9e1ee';
const PALE = '#a9b8d3';
const FONT = 'Arial, Helvetica, sans-serif';

const LOGO_URL = 'https://wagon-wise.co.uk/img/icon-192.png';
const SITE = 'wagon-wise.co.uk';
const SUPPORT = 'support@wagon-wise.co.uk';
const COMPANY_LINE =
  'WagonWise Ltd. Registered in England and Wales, company number 17530209. Registered office: 5 Portland Terrace, Hexham NE46 3DT.';
const OPT_OUT = /get in touch again/i;
const BUTTON_LABEL = 'See what it does';

interface Hero {
  readonly headline: string;
  readonly accent: string;
  readonly sub: string;
}

const HEROES: Record<SalesEmailProblem, Hero> = {
  checks: {
    headline: 'Walk-round checks on paper?',
    accent: 'Your drivers can do them on their phone.',
    sub: 'Any defect lands on your screen the moment it is found. No chasing, no lost sheets.',
  },
  dates: {
    headline: 'MOT and inspection dates in a diary?',
    accent: 'Every vehicle’s dates in one place.',
    sub: 'An email reminds you before one is due, so nothing slips.',
  },
  chasing: {
    headline: 'Ringing drivers to ask where the job is?',
    accent: 'See every job live.',
    sub: 'The proof-of-delivery photo arrives on the same screen as the job.',
  },
  profit: {
    headline: 'Do you know what each job makes?',
    accent: 'Price, wages and fuel on every job.',
    sub: 'See which work is worth having, and which is not.',
  },
};

const LISTENING_HERO: Hero = {
  headline: '15 minutes of your time?',
  accent: 'I would like to learn how you run things.',
  sub: 'A phone call, whenever suits you. No pitch.',
};

/** Text put inside HTML: the characters that can break out of it. Names and the words are typed by a person, so never trusted. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

type Block =
  | { readonly type: 'paragraph'; readonly lines: readonly string[] }
  | { readonly type: 'list'; readonly items: readonly string[] }
  | { readonly type: 'button'; readonly url: string }
  | { readonly type: 'smallprint'; readonly lines: readonly string[] };

const isBullet = (line: string): boolean => /^\s*-\s+\S/.test(line);
const bulletText = (line: string): string => line.replace(/^\s*-\s+/, '');
const isUrlLine = (line: string): boolean => /^https:\/\/[^\s<>"']+$/.test(line.trim());

function parse(body: string): readonly Block[] {
  const blocks: Block[] = [];
  for (const chunk of body
    .replaceAll('\r\n', '\n')
    .trim()
    .split(/\n{2,}/)) {
    const lines = chunk
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.trim() !== '');
    if (lines.length === 0) continue;
    if (OPT_OUT.test(chunk)) blocks.push({ type: 'smallprint', lines });
    else if (lines.every(isBullet)) blocks.push({ type: 'list', items: lines.map(bulletText) });
    else if (lines.length === 1 && isUrlLine(lines[0] ?? '')) {
      blocks.push({ type: 'button', url: (lines[0] ?? '').trim() });
    } else blocks.push({ type: 'paragraph', lines });
  }
  return blocks;
}

const plain = (value: string): string => value.replaceAll('**', '');
const inline = (value: string): string =>
  escapeHtml(value).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

const contactLine = (phone: string): string =>
  [phone, SUPPORT, SITE].filter((part) => part !== '').join(' | ');

function renderText(blocks: readonly Block[], phone: string): string {
  const smallPrint = blocks.filter((b) => b.type === 'smallprint');
  const parts = blocks
    .filter((b) => b.type !== 'smallprint')
    .map((b) => {
      switch (b.type) {
        case 'paragraph':
          return b.lines.map(plain).join('\n');
        case 'list':
          return b.items.map((i) => `- ${plain(i)}`).join('\n');
        case 'button':
          return `${BUTTON_LABEL}: ${b.url}`;
      }
    });
  parts.push(`Kind regards,\n\n${SENDER_NAME}\n${SENDER_ROLE}, WagonWise\n${contactLine(phone)}`);
  for (const s of smallPrint) parts.push(s.lines.map(plain).join('\n'));
  parts.push(COMPANY_LINE);
  return parts.join('\n\n');
}

const P = `margin:0 0 16px 0;`;

function listHtml(items: readonly string[]): string {
  const rows = items
    .map(
      (item) =>
        `<tr><td valign="top" style="padding:3px 10px 3px 0;font-family:${FONT};font-size:16px;line-height:24px;font-weight:700;color:${BLUE};">&#10003;</td><td style="padding:3px 0;font-family:${FONT};font-size:16px;line-height:24px;color:${TEXT};">${inline(item)}</td></tr>`,
    )
    .join('');
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px 0;">${rows}</table>`;
}

function buttonHtml(url: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px 0;"><tr><td align="center" bgcolor="${BLUE}" style="background:${BLUE};border-radius:10px;"><a href="${escapeHtml(url)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;line-height:22px;font-weight:700;text-decoration:none;color:#ffffff;">${BUTTON_LABEL}</a></td></tr></table>`;
}

function heroHtml(hero: Hero): string {
  return `<tr><td bgcolor="${NAVY}" style="background:${NAVY};padding:4px 28px 30px 28px;font-family:${FONT};"><div style="font-size:28px;line-height:34px;font-weight:800;color:#ffffff;">${escapeHtml(hero.headline)}<br /><span style="color:${SKY};">${escapeHtml(hero.accent)}</span></div><div style="padding-top:10px;font-size:16px;line-height:24px;color:${PALE};">${escapeHtml(hero.sub)}</div></td></tr>`;
}

/** Three plain facts, each true today and each on the haulier page. The second follows whether the stores are live. */
function stripHtml(storesLive: boolean): string {
  const cells: readonly (readonly [string, string])[] = [
    ['Free', 'driver app, no ads'],
    storesLive
      ? ['iPhone + Android', 'live on both stores']
      : ['Android', 'in testing now, iPhone coming'],
    ['£10', 'a vehicle a month, vehicles used only'],
  ];
  const tds = cells
    .map(([big, small], i) => {
      const side = i === 1 ? `border-left:1px solid ${LINE};border-right:1px solid ${LINE};` : '';
      return `<td width="33%" align="center" style="padding:22px 6px 18px 6px;border-bottom:1px solid ${LINE};${side}font-family:${FONT};"><div style="font-size:20px;line-height:28px;font-weight:800;color:${BLUE};">${escapeHtml(big)}</div><div style="font-size:12px;line-height:17px;color:${MUTED};">${escapeHtml(small)}</div></td>`;
    })
    .join('');
  return `<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:0;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>${tds}</tr></table></td></tr>`;
}

function renderHtml(
  kind: Kind,
  blocks: readonly Block[],
  look: SalesEmailLook | undefined,
  phone: string,
): string {
  const hero =
    look === undefined
      ? undefined
      : kind === 'cold'
        ? HEROES[look.problem]
        : kind === 'listening'
          ? LISTENING_HERO
          : undefined;
  const strip = look !== undefined && kind === 'cold' ? stripHtml(look.storesLive) : '';

  const message = blocks
    .filter((b) => b.type !== 'smallprint')
    .map((b) => {
      switch (b.type) {
        case 'paragraph':
          return `<p style="${P}">${b.lines.map(inline).join('<br />')}</p>`;
        case 'list':
          return listHtml(b.items);
        case 'button':
          return buttonHtml(b.url);
      }
    })
    .join('');
  const smallPrint = blocks
    .filter((b) => b.type === 'smallprint')
    .map(
      (b) =>
        `<tr><td bgcolor="#f7f9fd" style="background:#f7f9fd;padding:14px 28px;font-family:${FONT};font-size:12px;line-height:18px;color:${MUTED};">${b.lines.map(inline).join('<br />')}</td></tr>`,
    )
    .join('');

  const preheader = hero === undefined ? '' : `${hero.headline} ${hero.accent}`;
  return `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="color-scheme" content="light" /><meta name="supported-color-schemes" content="light" /><title>WagonWise</title></head>
<body style="margin:0;padding:0;background:${BG};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${BG};">${escapeHtml(preheader)}</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="${BG}" style="background:${BG};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="width:100%;max-width:600px;">
<tr><td bgcolor="${NAVY}" style="background:${NAVY};border-radius:16px 16px 0 0;padding:20px 28px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td width="52" valign="middle"><img src="${LOGO_URL}" width="40" height="40" alt="" style="display:block;border:0;border-radius:10px;" /></td><td valign="middle" style="font-family:${FONT};font-size:20px;line-height:26px;font-weight:700;color:#ffffff;">WagonWise</td><td valign="middle" align="right" style="font-family:${FONT};font-size:12px;line-height:18px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${SKY};">Built for UK hauliers</td></tr></table></td></tr>
${hero === undefined ? '' : heroHtml(hero)}
${strip}
<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:28px 28px 8px 28px;font-family:${FONT};font-size:16px;line-height:25px;color:${TEXT};">${message}<p style="margin:0 0 20px 0;">Kind regards,</p></td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:0 28px 24px 28px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-top:1px solid ${LINE};"><tr><td style="padding-top:20px;font-family:${FONT};font-size:14px;line-height:21px;color:${MUTED};"><span style="font-size:16px;line-height:23px;font-weight:700;color:${TEXT};">${escapeHtml(SENDER_NAME)}</span><br />${escapeHtml(SENDER_ROLE)}, WagonWise<br />${phone === '' ? '' : `${escapeHtml(phone)} &nbsp;|&nbsp; `}<a href="mailto:${SUPPORT}" style="color:${BLUE};text-decoration:none;">${SUPPORT}</a> &nbsp;|&nbsp; <a href="https://${SITE}" style="color:${BLUE};text-decoration:none;">${SITE}</a></td></tr></table></td></tr>
${smallPrint}
<tr><td bgcolor="${NAVY}" style="background:${NAVY};border-radius:0 0 16px 16px;padding:18px 28px;font-family:${FONT};font-size:12px;line-height:18px;color:${PALE};">${escapeHtml(COMPANY_LINE)}</td></tr>
</table></td></tr></table>
</body></html>`;
}

/** The email for these words: a plain-text version and the branded HTML. The same words always give the same email. */
export function renderSalesEmail(input: RenderSalesEmailInput): RenderedSalesEmail {
  const blocks = parse(input.body);
  const phone = (input.look?.phone ?? '').trim();
  return {
    text: renderText(blocks, phone),
    html: renderHtml(input.kind, blocks, input.look, phone),
  };
}
