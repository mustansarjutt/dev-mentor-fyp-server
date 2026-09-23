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

export function otpTemplate(
  context: TemplateContext,
  { otp, expiresInMinutes, name }: OtpEmailData,
): RenderedEmail {
  const subject = `Your ${context.appName} verification code`;

  const html = renderLayout(context, {
    preheader: `Your verification code expires in ${expiresInMinutes} minutes.`,
    body: [
      paragraph(greeting(name)),
      paragraph('Use the following code to verify your email address:'),
      codeBlock(otp),
      paragraph(
        `This code expires in <strong>${expiresInMinutes} minutes</strong>.`,
      ),
      mutedParagraph(
        "Never share this code with anyone. If you didn't request it, you can safely ignore this email.",
      ),
    ].join('\n'),
  });

  const text = [
    name ? `Hi ${name},` : 'Hi there,',
    '',
    `Your ${context.appName} verification code is: ${otp}`,
    `It expires in ${expiresInMinutes} minutes.`,
    '',
    "Never share this code with anyone. If you didn't request it, you can safely ignore this email.",
  ].join('\n');

  return { subject, html, text };
}
