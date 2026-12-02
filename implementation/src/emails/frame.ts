// The frame every email shares: the shop's name, the theme's colours, a heading, the body and the shop's contact lines,
// each left out when the shop does not have it.
// Emails are HTML built from escaped text; callers pass text through `escapeHtml` before putting it in `body`.
import { colours } from '../features/theme.ts';
import { escapeHtml } from '../features/mail.ts';
import { postalAddress, shop } from '../content/index.ts';

export function frame(input: { heading: string; body: string; footer?: string }): string {
  return `<!doctype html><html><body style="margin:0;padding:0;background:${colours.surfaceBase};">
<div style="max-width:600px;margin:0 auto;font-family:Helvetica,Arial,sans-serif;background:${colours.surfaceBase};color:${colours.textSecondary};padding:32px 20px;">
  <div style="text-align:center;padding-bottom:20px;border-bottom:1px solid ${colours.borderDefault};">
    <div style="font-family:Georgia,serif;font-size:26px;color:${colours.actionPrimary};">${escapeHtml(shop.name)}</div>
  </div>
  <div style="padding:28px 0;">
    <h1 style="font-family:Georgia,serif;font-size:22px;color:${colours.textSecondary};margin:0 0 16px;">${escapeHtml(input.heading)}</h1>
    ${input.body}
  </div>
  <div style="text-align:center;padding-top:20px;border-top:1px solid ${colours.borderDefault};color:${colours.textMuted};font-size:12px;line-height:1.6;">
    ${input.footer ?? ''}${[shop.legalName || shop.name, postalAddress(), [shop.email, shop.phone].filter(Boolean).join(' · ')].filter(Boolean).map(escapeHtml).join('<br>')}
  </div>
</div></body></html>`;
}

export function paragraph(text: string): string {
  return `<p style="font-size:15px;line-height:1.6;color:${colours.textMuted};margin:0 0 12px;">${text}</p>`;
}

export function button(label: string, href: string): string {
  return `<p style="text-align:center;margin:24px 0;"><a href="${escapeHtml(href)}" style="display:inline-block;padding:14px 32px;background:${colours.actionPrimary};color:${colours.actionOnPrimary};text-decoration:none;border-radius:6px;font-weight:bold;">${escapeHtml(label)}</a></p>`;
}

export function table(rows: Array<[string, string]>): string {
  return `<table style="width:100%;border-collapse:collapse;margin:12px 0;">${rows
    .map(([label, value]) => `<tr><td style="padding:8px;border-bottom:1px solid ${colours.borderDefault};color:${colours.textMuted};font-size:14px;">${label}</td><td style="padding:8px;border-bottom:1px solid ${colours.borderDefault};font-size:14px;text-align:right;">${value}</td></tr>`)
    .join('')}</table>`;
}

// For the business's own copy: plain, readable in any mail client.
export function plainTable(rows: Array<[string, string]>): string {
  return `<table style="width:100%;border-collapse:collapse;font-family:Arial,sans-serif;">${rows
    .map(([label, value]) => `<tr><td style="padding:8px;border-bottom:1px solid #eee;font-weight:bold;">${label}</td><td style="padding:8px;border-bottom:1px solid #eee;">${value}</td></tr>`)
    .join('')}</table>`;
}
