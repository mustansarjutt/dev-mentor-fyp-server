import { Test } from '@nestjs/testing';
import type { SendMailOptions } from 'nodemailer';
import { mailerConfig } from './mailer.config';
import { MAILER_TRANSPORT } from './mailer.constants';
import { MailerService } from './mailer.service';

describe('MailerService', () => {
  let service: MailerService;
  const transport = {
    sendMail: jest.fn<Promise<unknown>, [SendMailOptions]>(),
    verify: jest.fn(),
    close: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        MailerService,
        { provide: MAILER_TRANSPORT, useValue: transport },
        {
          provide: mailerConfig.KEY,
          useValue: {
            host: 'smtp.test',
            port: 587,
            secure: false,
            auth: undefined,
            from: 'Dev Mentor <no-reply@devmentor.test>',
            appName: 'Dev Mentor',
            appUrl: 'https://devmentor.test',
          },
        },
      ],
    }).compile();

    service = moduleRef.get(MailerService);
  });

  const lastMail = () => transport.sendMail.mock.calls[0][0];

  it('sends the OTP email with the code in html and text', async () => {
    await service.sendOtpEmail('user@test.com', {
      otp: '482913',
      expiresInMinutes: 10,
      name: 'Ali',
    });

    expect(transport.sendMail).toHaveBeenCalledTimes(1);
    expect(lastMail()).toMatchObject({
      from: 'Dev Mentor <no-reply@devmentor.test>',
      to: 'user@test.com',
      subject: 'Your Dev Mentor verification code',
    });
    expect(lastMail().html).toContain('482913');
    expect(lastMail().html).toContain('10 minutes');
    expect(lastMail().text).toContain('482913');
  });

  it('sends the password reset OTP email', async () => {
    await service.sendPasswordResetOtpEmail('user@test.com', {
      otp: '051234',
      expiresInMinutes: 10,
    });

    expect(lastMail().subject).toBe('Your Dev Mentor password reset code');
    expect(lastMail().html).toContain('051234');
    expect(lastMail().html).toContain('Hi there,');
    expect(lastMail().text).toContain('051234');
  });

  it('sends the forgot password email with the reset link', async () => {
    const resetUrl = 'https://devmentor.test/reset?token=abc&id=1';

    await service.sendForgotPasswordEmail('user@test.com', {
      resetUrl,
      expiresInMinutes: 15,
    });

    expect(lastMail().subject).toBe('Reset your Dev Mentor password');
    expect(lastMail().html).toContain(
      'href="https://devmentor.test/reset?token=abc&amp;id=1"',
    );
    expect(lastMail().html).toContain('Hi there,');
    expect(lastMail().text).toContain(resetUrl);
  });

  it('sends the welcome email and escapes user input', async () => {
    await service.sendWelcomeEmail('user@test.com', {
      name: '<script>alert(1)</script>',
    });

    expect(lastMail().subject).toBe('Welcome to Dev Mentor!');
    expect(lastMail().html).not.toContain('<script>');
    expect(lastMail().html).toContain('&lt;script&gt;');
    expect(lastMail().html).toContain('href="https://devmentor.test"');
  });

  it('rejects with an Error when delivery fails', async () => {
    transport.sendMail.mockRejectedValueOnce(new Error('Connection refused'));

    await expect(
      service.sendWelcomeEmail('user@test.com', { name: 'Ali' }),
    ).rejects.toThrow('Email delivery failed: Connection refused');
  });

  it('does not throw on startup when SMTP verification fails', async () => {
    transport.verify.mockRejectedValueOnce(new Error('ECONNREFUSED'));

    await expect(service.onModuleInit()).resolves.toBeUndefined();
  });
});
