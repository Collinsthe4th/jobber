// Minimal types for the parts of nodemailer Jobber uses, so @types/nodemailer is not needed.
declare module "nodemailer" {
  interface Attachment {
    filename: string;
    content: Buffer | string;
    contentType?: string;
  }
  interface MailOptions {
    from: string;
    to: string;
    replyTo?: string;
    subject: string;
    text?: string;
    html?: string;
    attachments?: Attachment[];
  }
  interface Transporter {
    verify(): Promise<true>;
    sendMail(options: MailOptions): Promise<{ messageId: string; accepted: string[]; rejected: string[] }>;
  }
  interface TransportOptions {
    host: string;
    port: number;
    secure: boolean;
    auth: { user: string; pass: string };
    connectionTimeout?: number;
    greetingTimeout?: number;
    socketTimeout?: number;
  }
  function createTransport(options: TransportOptions): Transporter;
  const nodemailer: { createTransport: typeof createTransport };
  export default nodemailer;
  export { createTransport };
}
