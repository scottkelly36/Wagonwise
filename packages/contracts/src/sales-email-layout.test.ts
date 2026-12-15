import { describe, expect, it } from 'vitest';
import { escapeHtml, renderSalesEmail, SALES_EMAIL_PROBLEMS } from './sales-email-layout.js';

const OPT_OUT =
  'I found your details on your website. If you would rather I did not get in touch again, just reply “no thanks” and I will not.';
const BODY = [
  'Hi Dave,',
  'I’m Scott, CEO of WagonWise.',
  '**What Tyne Valley gets:**',
  '- **Walk-round checks on the phone**, with defects sent to the office\n- **Routes planned for the lorry**',
  'https://wagon-wise.co.uk/for-hauliers/',
  OPT_OUT,
].join('\n\n');
const look = { problem: 'checks', storesLive: true, phone: '07700 900123' } as const;

describe('renderSalesEmail', () => {
  it('turns the words into paragraphs, a ticked list, bold and a button', () => {
    const { html } = renderSalesEmail({ kind: 'cold', body: BODY, look });
    expect(html).toContain('<p style="margin:0 0 16px 0;">Hi Dave,</p>');
    expect(html).toContain('<strong>Walk-round checks on the phone</strong>');
    expect(html).toContain('&#10003;');
    expect(html).toContain('href="https://wagon-wise.co.uk/for-hauliers/"');
    expect(html).toContain('See what it does');
  });

  it('gives a first email a headline for the problem and a strip that follows the stores', () => {
    for (const problem of SALES_EMAIL_PROBLEMS) {
      const live = renderSalesEmail({ kind: 'cold', body: BODY, look: { ...look, problem } });
      expect(live.html).toContain('font-size:28px');
      expect(live.html).toContain('live on both stores');
    }
    const early = renderSalesEmail({
      kind: 'cold',
      body: BODY,
      look: { ...look, storesLive: false },
    });
    expect(early.html).toContain('in testing now, iPhone coming');
    expect(early.html).not.toContain('live on both stores');
  });

  it('keeps the listening invitation free of any pitch: no strip, no price, no button', () => {
    const { html, text } = renderSalesEmail({
      kind: 'listening',
      body: 'Hi Dave,\n\nI am not selling anything.\n\n' + OPT_OUT,
      look,
    });
    expect(html).toContain('No pitch.');
    expect(html).not.toContain('£10');
    expect(html).not.toContain('live on both stores');
    expect(text).not.toContain('£10');
  });

  it('gives follow-ups no headline or strip', () => {
    for (const kind of ['week', 'month', 'demo'] as const) {
      const { html } = renderSalesEmail({ kind, body: 'Hi Dave, a nudge.', look });
      expect(html).not.toContain('font-size:28px');
      expect(html).not.toContain('£10');
    }
  });

  it('always adds the signature and the company footer, to both versions', () => {
    for (const kind of ['cold', 'listening', 'week', 'month', 'demo'] as const) {
      const { html, text } = renderSalesEmail({ kind, body: 'Hi Dave,\n\nHello.', look });
      for (const out of [html, text]) {
        expect(out).toContain('Scott Kelly');
        expect(out).toContain('CEO, WagonWise');
        expect(out).toContain('07700 900123');
        expect(out).toContain('company number 17530209');
        expect(out).toContain('5 Portland Terrace, Hexham NE46 3DT');
      }
    }
    // Even with no look at all: the footer is not optional.
    expect(renderSalesEmail({ kind: 'week', body: 'Hi.' }).text).toContain('17530209');
  });

  it('leaves the phone out when there is none', () => {
    const { html, text } = renderSalesEmail({
      kind: 'week',
      body: 'Hi.',
      look: { ...look, phone: '  ' },
    });
    expect(text).toContain('support@wagon-wise.co.uk | wagon-wise.co.uk');
    expect(html).not.toContain('07700');
    expect(text).not.toMatch(/^ ?\|/m);
  });

  it('keeps the way to say no, as small print below the signature in both versions', () => {
    const { html, text } = renderSalesEmail({ kind: 'cold', body: BODY, look });
    expect(html).toContain('get in touch again');
    expect(html.indexOf('get in touch again')).toBeGreaterThan(html.indexOf('Scott Kelly'));
    expect(text).toContain(OPT_OUT);
    expect(text.indexOf(OPT_OUT)).toBeGreaterThan(text.indexOf('Scott Kelly'));
  });

  it('escapes whatever was typed, so a firm or name cannot add markup', () => {
    const { html } = renderSalesEmail({
      kind: 'cold',
      body: 'Hi <script>alert(1)</script> & "Co" Ltd,\n\n- <b>x</b>\n\nhttps://example.com/"onmouseover="x',
      look: { ...look, phone: '<i>07</i>' },
    });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>x</b>');
    expect(html).not.toContain('<i>07</i>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&amp; &quot;Co&quot; Ltd');
    // A line that is not a clean address is words, not a link.
    expect(html).not.toContain('href="https://example.com/"onmouseover');
  });

  it('puts nothing in a bracket into the parts it adds, because core only checks the words', () => {
    for (const kind of ['cold', 'listening', 'week', 'month', 'demo'] as const) {
      for (const problem of SALES_EMAIL_PROBLEMS) {
        const { html, text } = renderSalesEmail({
          kind,
          body: 'Hi Dave,\n\nHello.',
          look: { problem, storesLive: false },
        });
        expect(html).not.toMatch(/\[[^\]\n]+\]/);
        expect(text).not.toMatch(/\[[^\]\n]+\]/);
      }
    }
  });

  it('shows plain text without the marks', () => {
    const { text } = renderSalesEmail({ kind: 'cold', body: BODY, look });
    expect(text).not.toContain('**');
    expect(text).toContain('- Walk-round checks on the phone, with defects sent to the office');
    expect(text).toContain('See what it does: https://wagon-wise.co.uk/for-hauliers/');
  });

  it('gives the same email for the same words', () => {
    expect(renderSalesEmail({ kind: 'cold', body: BODY, look })).toEqual(
      renderSalesEmail({ kind: 'cold', body: BODY, look }),
    );
  });
});

describe('escapeHtml', () => {
  it('escapes the five characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });
});
