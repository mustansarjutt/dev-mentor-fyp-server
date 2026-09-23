import { escapeHtml } from './escape-html';
import {
  codeBlock,
  greeting,
  mutedParagraph,
  paragraph,
  renderLayout,
} from './layout';
import type {
  OtpEmailData,
  RenderedEmail,
  TemplateContext,
} from './template.types';

export function passwordResetOtpTemplate(
  context: TemplateContext,
  { otp, expiresInMinutes, name }: OtpEmailData,
): RenderedEmail {
  const subject = `Your ${context.appName} password reset code`;

  const html = renderLayout(context, {
    preheader: `Your password reset code expires in ${expiresInMinutes} minutes.`,
    body: [
      paragraph(greeting(name)),
      paragraph(
        `We received a request to reset the password for your ${escapeHtml(context.appName)} account. Use the following code to choose a new one:`,
      ),
      codeBlock(otp),
      paragraph(
        `This code expires in <strong>${expiresInMinutes} minutes</strong> and can only be used once.`,
      ),
      mutedParagraph(
        "Never share this code with anyone. If you didn't request a password reset, you can safely ignore this email. Your password won't change.",
      ),
    ].join('\n'),
  });

  const text = [
    name ? `Hi ${name},` : 'Hi there,',
    '',
    `We received a request to reset the password for your ${context.appName} account.`,
    `Your password reset code is: ${otp}`,
    `It expires in ${expiresInMinutes} minutes and can only be used once.`,
    '',
    "If you didn't request a password reset, you can safely ignore this email.",
  ].join('\n');

  return { subject, html, text };
}
