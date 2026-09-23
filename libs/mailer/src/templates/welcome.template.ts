import { escapeHtml } from './escape-html';
import { button, greeting, paragraph, renderLayout } from './layout';
import type {
  RenderedEmail,
  TemplateContext,
  WelcomeEmailData,
} from './template.types';

export function welcomeTemplate(
  context: TemplateContext,
  { name }: WelcomeEmailData,
): RenderedEmail {
  const appName = escapeHtml(context.appName);
  const subject = `Welcome to ${context.appName}!`;

  const html = renderLayout(context, {
    preheader: `Your ${context.appName} account is ready.`,
    body: [
      paragraph(greeting(name)),
      paragraph(
        `Welcome to <strong>${appName}</strong>! We're excited to have you on board.`,
      ),
      paragraph(
        'Complete your profile, connect with mentors, and start learning from developers who have been where you are.',
      ),
      context.appUrl ? button('Get started', context.appUrl) : '',
      paragraph(`Happy learning,<br />The ${appName} Team`),
    ].join('\n'),
  });

  const text = [
    `Hi ${name},`,
    '',
    `Welcome to ${context.appName}! We're excited to have you on board.`,
    'Complete your profile, connect with mentors, and start learning from developers who have been where you are.',
    ...(context.appUrl ? ['', `Get started: ${context.appUrl}`] : []),
    '',
    'Happy learning,',
    `The ${context.appName} Team`,
  ].join('\n');

  return { subject, html, text };
}
