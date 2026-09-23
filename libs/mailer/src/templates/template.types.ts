export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface TemplateContext {
  appName: string;
  appUrl?: string;
}

export interface OtpEmailData {
  otp: string;
  expiresInMinutes: number;
  name?: string;
}

export interface ForgotPasswordEmailData {
  resetUrl: string;
  expiresInMinutes: number;
  name?: string;
}

export interface WelcomeEmailData {
  name: string;
}
