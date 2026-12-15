import nodemailer from 'nodemailer';

export type EmpresaValida = 'Servired' | 'Multired';

export function normalizeEmpresa(empresa?: string | null): EmpresaValida | undefined {
  const value = empresa?.trim().toLowerCase();
  if (value === 'servired') return 'Servired';
  if (value === 'multired') return 'Multired';
  return undefined;
}

function getSmtpCredentials(empresa: EmpresaValida) {
  const user = empresa === 'Multired' ? process.env.SMTP_USER_MULTIRED : process.env.SMTP_USER;
  const pass = empresa === 'Multired' ? process.env.SMTP_PASS_MULTIRED : process.env.SMTP_PASS;
  return { user: user?.trim(), pass: pass?.trim() };
}

function createTransporter(empresa: EmpresaValida) {
  const { user, pass } = getSmtpCredentials(empresa);

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: false,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: { user, pass }
  });
}

interface SendExcelEmailOptions {
  empresa: EmpresaValida | string;
  filename: string;
  buffer: Buffer;
  periodo: string;
}

const SIGNATURES: Record<EmpresaValida, string> = {
  Servired: 'camilo andres calvache',
  Multired: 'Diego Giraldo Garcia'
};

export const sendExcelEmail = async (options: SendExcelEmailOptions): Promise<void> => {
  const empresa = normalizeEmpresa(options.empresa);
  if (!empresa) {
    throw new Error(`Empresa no válida para envío de correo: "${options.empresa ?? ''}". Debe ser Servired o Multired`);
  }

  const { filename, buffer, periodo } = options;
  const { user: from, pass } = getSmtpCredentials(empresa);
  const to = (process.env.ENVIO_MAIL ?? '')
    .split(',')
    .map((email) => email.trim())
    .filter(Boolean);
  const firma = SIGNATURES[empresa];

  if (!from || !pass) {
    throw new Error(`No hay configuradas credenciales SMTP para ${empresa}. Verifica las variables SMTP en .env`);
  }

  if (to.length === 0) {
    throw new Error(`No hay destinatario configurado para ${empresa}. Verifica ENVIO_MAIL en .env`);
  }

  const transporter = createTransporter(empresa);

  await transporter.sendMail({
    from,
    to,
    subject: `Reporte Horas Extras - ${empresa} - ${periodo}`,
    html: `
      <p>Cordial saludo,</p>
      <p>Se adjunta el reporte de horas extras de <strong>${empresa}</strong> correspondiente al período <strong>${periodo}</strong>.</p>
      <p>Att,<br/>${firma}</p>
    `,
    attachments: [
      {
        filename,
        content: buffer,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      }
    ]
  });
};
