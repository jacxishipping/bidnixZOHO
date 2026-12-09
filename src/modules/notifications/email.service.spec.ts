import { Logger } from '@nestjs/common';

import type { AppConfigService } from '../../config/app-config.service';

import { EmailService } from './email.service';

const mockSendMail = jest.fn();
const mockCreateTransport = jest.fn((options: unknown) => ({
  options,
  sendMail: mockSendMail,
}));

jest.mock('nodemailer', () => ({
  createTransport: (options: unknown) => mockCreateTransport(options),
}));

const createConfig = (overrides: Record<string, unknown> = {}) =>
  ({
    smtpHost: 'smtp.example.com',
    smtpPort: 587,
    smtpSecure: false,
    smtpUser: 'user',
    smtpPass: 'pass',
    smtpFrom: 'no-reply@example.com',
    ...overrides,
  }) as unknown as AppConfigService;

describe('EmailService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    mockSendMail.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates an SMTP transport when a host is configured', () => {
    new EmailService(createConfig());

    expect(mockCreateTransport).toHaveBeenCalledWith({
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      auth: { user: 'user', pass: 'pass' },
    });
  });

  it('disables delivery when SMTP is not configured', async () => {
    const service = new EmailService(createConfig({ smtpHost: undefined }));

    await expect(service.send('to@example.com', 'Subject', '<p>Hi</p>')).resolves.toBe(false);
    expect(mockCreateTransport).not.toHaveBeenCalled();
    expect(mockSendMail).not.toHaveBeenCalled();
  });

  it('sends an email through the transport', async () => {
    const service = new EmailService(createConfig());

    await expect(service.send('to@example.com', 'Subject', '<p>Hi</p>')).resolves.toBe(true);
    expect(mockSendMail).toHaveBeenCalledWith({
      from: 'no-reply@example.com',
      to: 'to@example.com',
      subject: 'Subject',
      html: '<p>Hi</p>',
    });
  });

  it('reports a failed delivery instead of throwing', async () => {
    mockSendMail.mockRejectedValue(new Error('connection refused'));
    const service = new EmailService(createConfig());

    await expect(service.send('to@example.com', 'Subject', 'body')).resolves.toBe(false);
  });

  it('handles non-Error rejections', async () => {
    mockSendMail.mockRejectedValue('nope');
    const service = new EmailService(createConfig());

    await expect(service.send('to@example.com', 'Subject', 'body')).resolves.toBe(false);
  });
});
