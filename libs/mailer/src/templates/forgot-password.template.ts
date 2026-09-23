import { escapeHtml } from './escape-html';
import {
  button,
  greeting,
  link,
  mutedParagraph,
  paragraph,
  renderLayout,
} from './layout';
import type {
  ForgotPasswordEmailData,
  RenderedEmail,
  TemplateContext,
} from './template.types';

export function forgotPasswordTemplate(
  context: TemplateContext,
  { resetUrl, expiresInMinutes, name }: ForgotPasswordEmailData,
): RenderedEmail {
  const subject = `Reset your ${context.appName} password`;

  const html = renderLayout(context, {
    preheader: `Reset your password. The link expires in ${expiresInMinutes} minutes.`,
    body: [
      paragraph(greeting(name)),
      paragraph(
        `We received a request to reset the password for your ${escapeHtml(context.appName)} account. Click the button below to choose a new one:`,
      ),
      button('Reset password', resetUrl),
      paragraph(
        `This link expires in <strong>${expiresInMinutes} minutes</strong> and can only be used once.`,
      ),
      mutedParagraph(
        `If the button doesn't work, copy and paste this link into your browser:<br />${link(resetUrl)}`,
      ),
      mutedParagraph(
        "If you didn't request a password reset, you can safely ignore this email. Your password won't change.",
      ),
    ].join('\n'),
  });

  const text = [
    name ? `Hi ${name},` : 'Hi there,',
    '',
    `We received a request to reset the password for your ${context.appName} account.`,
    `Open this link to choose a new one (expires in ${expiresInMinutes} minutes):`,
    resetUrl,
    '',
    "If you didn't request a password reset, you can safely ignore this email.",
  ].join('\n');

  return { subject, html, text };
}
