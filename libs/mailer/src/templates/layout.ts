import { escapeHtml } from './escape-html';
import type { TemplateContext } from './template.types';

const BRAND_COLOR = '#4f46e5';
const TEXT_COLOR = '#1f2937';
const MUTED_COLOR = '#6b7280';

interface LayoutOptions {
  preheader: string;
  body: string;
}

export function greeting(name?: string): string {
  return name ? `Hi ${escapeHtml(name)},` : 'Hi there,';
}

export function paragraph(html: string): string {
  return `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:${TEXT_COLOR};">${html}</p>`;
}

export function mutedParagraph(html: string): string {
  return `<p style="margin:0 0 12px;font-size:13px;line-height:20px;color:${MUTED_COLOR};">${html}</p>`;
}

export function link(url: string): string {
  const href = escapeHtml(url);
  return `<a href="${href}" target="_blank" style="color:${BRAND_COLOR};word-break:break-all;">${href}</a>`;
}

export function button(label: string, url: string): string {
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:8px 0 24px;">
  <tr>
    <td style="border-radius:8px;background:${BRAND_COLOR};">
      <a href="${escapeHtml(url)}" target="_blank" style="display:inline-block;padding:12px 28px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">${escapeHtml(label)}</a>
    </td>
  </tr>
</table>`;
}

export function codeBlock(code: string): string {
  return `<div style="margin:8px 0 24px;padding:16px 0;background:#f3f4f6;border-radius:8px;text-align:center;font-family:'Courier New',Courier,monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:${TEXT_COLOR};">${escapeHtml(code)}</div>`;
}

export function renderLayout(
  context: TemplateContext,
  { preheader, body }: LayoutOptions,
): string {
  const appName = escapeHtml(context.appName);
  const year = new Date().getFullYear();
  const brand = context.appUrl
    ? `<a href="${escapeHtml(context.appUrl)}" target="_blank" style="color:#ffffff;text-decoration:none;">${appName}</a>`
    : appName;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light only" />
  <title>${appName}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f4f5f7;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;">
          <tr>
            <td style="padding:20px 32px;background:${BRAND_COLOR};border-radius:12px 12px 0 0;font-size:20px;font-weight:700;color:#ffffff;">${brand}</td>
          </tr>
          <tr>
            <td style="padding:32px;background:#ffffff;border-radius:0 0 12px 12px;">
              ${body}
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:24px 16px;font-size:12px;line-height:18px;color:${MUTED_COLOR};">
              &copy; ${year} ${appName}. All rights reserved.<br />
              This is an automated message, please do not reply.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
