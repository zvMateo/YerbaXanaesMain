import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrderStatus, PaymentStatus } from '@prisma/client';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { PrismaService } from '../prisma/prisma.service';
import { fetchWithTimeout } from '../common/fetch-with-timeout';

/** Qué le pasó al cobro, en palabras de la dueña. */
const PAYMENT_AT_RISK_COPY: Partial<
  Record<PaymentStatus, { title: string; detail: string }>
> = {
  [PaymentStatus.IN_DISPUTE]: {
    title: 'Reclamo abierto en Mercado Pago',
    detail:
      'El comprador abrió un reclamo. Mercado Pago retiene el dinero hasta resolverlo.',
  },
  [PaymentStatus.REFUNDED]: {
    title: 'Pago reembolsado en Mercado Pago',
    detail: 'El dinero de este pedido se le devolvió al comprador.',
  },
  [PaymentStatus.CHARGED_BACK]: {
    title: 'Contracargo en Mercado Pago',
    detail:
      'El comprador desconoció el pago ante su tarjeta. Revisá en Mercado Pago cómo se resolvió.',
  },
};

/** Lo que el comprador cargó en el botón de arrepentimiento, más el código. */
export interface TransferOrderNotice {
  orderId: string;
  total: number;
  customerName?: string | null;
  customerEmail: string;
  customerPhone?: string | null;
  deliveryType?: string | null;
  instructions: {
    alias: string | null;
    cbu: string | null;
    holder: string | null;
    bank: string | null;
  };
}

export interface WithdrawalRequestNotice {
  code: string;
  fullName: string;
  email: string;
  phone?: string;
  orderNumber: string;
  reason?: string;
  requestedAt: Date;
}

const WITHDRAWAL_RIGHT_SUMMARY =
  'El derecho de arrepentimiento te permite revocar la compra dentro de los 10 días corridos desde que recibiste el producto (Ley 24.240, art. 34).';

/**
 * Notificaciones de pedido (email).
 * - Fail-open: un fallo de email NUNCA revierte el estado de la orden.
 * - Idempotente: usa Order.notifiedPaidAt para no spamear en retries de webhook.
 * - Providers: Gmail/SMTP (arranque) o Resend (API). Sin config = solo log.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private smtpTransport: Transporter | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Envía emails de "pedido pagado" a dueña y comprador si aún no se notificó.
   */
  async notifyOrderPaidIfNeeded(orderId: string): Promise<void> {
    try {
      // Claim atómico: solo un caller gana el derecho a notificar
      const claimed = await this.prisma.order.updateMany({
        where: {
          id: orderId,
          status: OrderStatus.PAID,
          notifiedPaidAt: null,
          deletedAt: null,
        },
        data: { notifiedPaidAt: new Date() },
      });

      if (claimed.count === 0) {
        return;
      }

      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        include: {
          items: {
            include: {
              variant: {
                include: { product: { select: { name: true } } },
              },
            },
          },
        },
      });

      if (!order) {
        return;
      }

      const ownerEmail = await this.resolveOwnerEmail();
      const customerEmail = order.customerEmail?.trim();
      const subject = `Pedido pagado #${order.id.slice(0, 8)} — YerbaXanaes`;
      const bodyText = this.buildPaidEmailText(order);
      const bodyHtml = this.buildPaidEmailHtml(order);

      const sends: Promise<void>[] = [];

      if (ownerEmail) {
        sends.push(
          this.sendEmail({
            to: ownerEmail,
            subject: `[YerbaXanaes] ${subject}`,
            text: bodyText,
            html: bodyHtml,
          }),
        );
      } else {
        this.logger.warn(
          'ORDER_NOTIFY_EMAIL / notificationEmail no configurado — no se avisa a la dueña',
        );
      }

      if (customerEmail && customerEmail.includes('@')) {
        sends.push(
          this.sendEmail({
            to: customerEmail,
            subject: `¡Gracias por tu compra! #${order.id.slice(0, 8)} — YerbaXanaes`,
            text: this.buildCustomerPaidText(order),
            html: this.buildCustomerPaidHtml(order),
          }),
        );
      }

      await Promise.allSettled(sends);
      this.logger.log(`Notificaciones PAID enviadas para orden ${orderId}`);
    } catch (error) {
      this.logger.error(
        `Error notificando orden ${orderId} (fail-open, orden sigue PAID)`,
        error instanceof Error ? error.stack : error,
      );
    }
  }

  /**
   * Avisa a la dueña que el cobro de un pedido entró en reclamo o se revirtió
   * en Mercado Pago, para que no lo despache. Al comprador no se le escribe.
   * Fail-open como el aviso de pago. No necesita marca propia: quien llama
   * avisa solo cuando el estado del cobro cambió de verdad.
   */
  async notifyPaymentAtRisk(
    orderId: string,
    paymentStatus: PaymentStatus,
  ): Promise<void> {
    try {
      const copy = PAYMENT_AT_RISK_COPY[paymentStatus];
      if (!copy) return;

      const ownerEmail = await this.resolveOwnerEmail();
      if (!ownerEmail) {
        this.logger.warn(
          `Cobro en riesgo en la orden ${orderId} sin email de la dueña configurado`,
        );
        return;
      }

      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        select: {
          id: true,
          total: true,
          status: true,
          customerName: true,
          customerEmail: true,
        },
      });
      if (!order) return;

      const shortId = order.id.slice(0, 8);
      const alreadyShipped =
        order.status === OrderStatus.SHIPPED ||
        order.status === OrderStatus.DELIVERED;
      const advice = alreadyShipped
        ? 'El pedido ya salió. Si la mercadería vuelve, tocá "Devolución recibida" en el backoffice para sumarla al stock.'
        : 'No lo despaches. Revisá el caso en Mercado Pago y, si no se envía, cancelalo desde el backoffice: el stock vuelve al inventario.';
      const customer = order.customerName || order.customerEmail;
      const total = `$${Number(order.total).toFixed(2)} ARS`;

      await this.sendEmail({
        to: ownerEmail,
        subject: `[YerbaXanaes] ${copy.title} · pedido #${shortId}`,
        text: [
          copy.title,
          '',
          copy.detail,
          '',
          `Pedido: ${order.id}`,
          `Cliente: ${customer}`,
          `Total: ${total}`,
          '',
          advice,
        ].join('\n'),
        html: `
      <div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;color:#1c1917">
        <h1 style="color:#b91c1c;font-size:20px">${escapeHtml(copy.title)}</h1>
        <p>${escapeHtml(copy.detail)}</p>
        <p><strong>Pedido:</strong> ${escapeHtml(order.id)}<br/>
        <strong>Cliente:</strong> ${escapeHtml(customer)}<br/>
        <strong>Total:</strong> ${escapeHtml(total)}</p>
        <p style="font-weight:600">${escapeHtml(advice)}</p>
      </div>`,
      });
    } catch (error) {
      this.logger.error(
        `Error avisando cobro en riesgo de la orden ${orderId} (fail-open)`,
        error instanceof Error ? error.stack : error,
      );
    }
  }

  /**
   * Avisa a la dueña de una solicitud de arrepentimiento. A diferencia de los
   * avisos de pedido NO es fail-open: si el email no sale, lanza, para que
   * quien llama le diga al comprador que la solicitud no quedó registrada.
   */
  async notifyWithdrawalRequest(
    notice: WithdrawalRequestNotice,
  ): Promise<void> {
    const ownerEmail = await this.resolveOwnerEmail();
    if (!ownerEmail) {
      throw new ServiceUnavailableException(
        'ORDER_NOTIFY_EMAIL / notificationEmail no configurado',
      );
    }

    // 24 h: in es-AR the 12 h default omits "p. m." and 15:44 reads as 03:44.
    const requestedAt = notice.requestedAt.toLocaleString('es-AR', {
      timeZone: 'America/Argentina/Buenos_Aires',
      hourCycle: 'h23',
    });
    const fields: Array<[string, string]> = [
      ['Código', notice.code],
      ['Recibida', `${requestedAt} (hora de Argentina)`],
      ['Pedido', notice.orderNumber],
      ['Nombre', notice.fullName],
      ['Email', notice.email],
      ['Teléfono', notice.phone || '—'],
      ['Motivo', notice.reason || '—'],
    ];
    const nextStep =
      'Contactá al comprador para coordinar la devolución. El plazo es de 10 días corridos desde que recibió el producto (Ley 24.240, art. 34).';

    await this.sendEmail(
      {
        to: ownerEmail,
        subject: `[YerbaXanaes] Solicitud de arrepentimiento ${notice.code}`,
        text: [
          'Nueva solicitud de arrepentimiento (botón de arrepentimiento)',
          '',
          ...fields.map(([label, value]) => `${label}: ${value}`),
          '',
          nextStep,
        ].join('\n'),
        html: `
      <div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;color:#1c1917">
        <h1 style="color:#b91c1c;font-size:20px">Solicitud de arrepentimiento</h1>
        <p style="white-space:pre-line">${fields
          .map(
            ([label, value]) =>
              `<strong>${label}:</strong> ${escapeHtml(value)}`,
          )
          .join('<br/>')}</p>
        <p style="font-weight:600">${nextStep}</p>
      </div>`,
      },
      { requireProvider: true },
    );
  }

  /**
   * Confirma al comprador que recibimos su solicitud de arrepentimiento.
   * Lanza si el email no sale; quien llama decide qué hacer.
   */
  async confirmWithdrawalRequest(
    notice: WithdrawalRequestNotice,
  ): Promise<void> {
    const contact = 'Te vamos a contactar para coordinar los próximos pasos.';

    await this.sendEmail({
      to: notice.email,
      subject: `Recibimos tu solicitud de arrepentimiento ${notice.code} — YerbaXanaes`,
      text: [
        `¡Hola ${notice.fullName}!`,
        '',
        'Recibimos tu solicitud de arrepentimiento.',
        `Código de solicitud: ${notice.code}`,
        `Pedido: ${notice.orderNumber}`,
        '',
        WITHDRAWAL_RIGHT_SUMMARY,
        contact,
        '',
        'YerbaXanaes',
      ].join('\n'),
      html: `
      <div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;color:#1c1917">
        <h1 style="color:#4a7c3d;font-size:22px">Recibimos tu solicitud de arrepentimiento</h1>
        <p>Hola ${escapeHtml(notice.fullName)},</p>
        <p>Tu código de solicitud es <strong>${escapeHtml(notice.code)}</strong>.<br/>
        <strong>Pedido:</strong> ${escapeHtml(notice.orderNumber)}</p>
        <p>${WITHDRAWAL_RIGHT_SUMMARY}</p>
        <p>${contact}</p>
        <p style="color:#57534e;font-size:14px">YerbaXanaes</p>
      </div>`,
    });
  }

  /**
   * Pedido por transferencia recién creado: al comprador le manda los datos
   * para transferir (si cierra el navegador no los pierde) y a la dueña el
   * aviso de que tiene que esperar esa transferencia. Fail-open como
   * notifyOrderPaidIfNeeded: el pedido ya existe, un mail caído no lo cambia.
   * El mail de "pedido pagado" sale aparte cuando la dueña lo marca pagado.
   */
  async notifyTransferOrderCreated(order: TransferOrderNotice): Promise<void> {
    try {
      const reference = order.orderId.slice(0, 8).toUpperCase();
      const amount = formatArs(order.total);
      const days = this.offlinePendingDays();
      const bankRows = (
        [
          ['Alias', order.instructions.alias],
          ['CBU', order.instructions.cbu],
          ['Titular', order.instructions.holder],
          ['Banco', order.instructions.bank],
        ] as Array<[string, string | null]>
      ).filter((row): row is [string, string] => Boolean(row[1]));
      const storePhone = await this.resolveStorePhone();
      const receipt = storePhone
        ? `Después mandanos el comprobante respondiendo este mail o por WhatsApp al ${storePhone}.`
        : 'Después mandanos el comprobante respondiendo este mail.';
      const daysLabel = days === 1 ? '1 día' : `${days} días`;
      const reserve = `Te reservamos el pedido ${daysLabel}. Cuando se acredite la transferencia te avisamos por mail.`;
      const delivery =
        order.deliveryType === 'shipping' ? 'Envío' : 'Retiro en el local';

      const sends: Promise<void>[] = [];
      const customerEmail = order.customerEmail?.trim();
      if (customerEmail && customerEmail.includes('@')) {
        sends.push(
          this.sendEmail({
            to: customerEmail,
            subject: `Datos para transferir — pedido #${reference} — YerbaXanaes`,
            text: [
              `¡Hola${order.customerName ? ` ${order.customerName}` : ''}!`,
              '',
              `Registramos tu pedido #${reference}. Para confirmarlo, transferí ${amount} a:`,
              '',
              ...bankRows.map(([label, value]) => `${label}: ${value}`),
              '',
              receipt,
              reserve,
              '',
              'YerbaXanaes',
            ].join('\n'),
            html: `
      <div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;color:#1c1917">
        <h1 style="color:#4a7c3d;font-size:22px">Datos para transferir</h1>
        <p>Hola ${order.customerName ? escapeHtml(order.customerName) : 'mate'},</p>
        <p>Registramos tu pedido <strong>#${reference}</strong>. Para confirmarlo, transferí <strong>${amount}</strong> a:</p>
        <p>${bankRows
          .map(
            ([label, value]) =>
              `<strong>${label}:</strong> ${escapeHtml(value)}`,
          )
          .join('<br/>')}</p>
        <p>${escapeHtml(receipt)}</p>
        <p>${escapeHtml(reserve)}</p>
        <p style="color:#57534e;font-size:14px">YerbaXanaes</p>
      </div>`,
          }),
        );
      }

      const ownerEmail = await this.resolveOwnerEmail();
      if (ownerEmail) {
        const fields: Array<[string, string]> = [
          ['Pedido', order.orderId],
          ['Total a recibir', amount],
          ['Cliente', order.customerName || '—'],
          ['Email', order.customerEmail || '—'],
          ['Teléfono', order.customerPhone || '—'],
          ['Entrega', delivery],
        ];
        const nextStep = `Cuando veas la transferencia, abrí el pedido en el backoffice y marcalo como pagado. Si en ${daysLabel} no llega, se cancela solo y el stock vuelve.`;
        sends.push(
          this.sendEmail({
            to: ownerEmail,
            subject: `[YerbaXanaes] Pedido por transferencia #${reference} — esperá ${amount}`,
            text: [
              'Nuevo pedido por transferencia',
              '',
              ...fields.map(([label, value]) => `${label}: ${value}`),
              '',
              nextStep,
            ].join('\n'),
            html: `
      <div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;color:#1c1917">
        <h1 style="color:#4a7c3d;font-size:20px">Nuevo pedido por transferencia</h1>
        <p>${fields
          .map(
            ([label, value]) =>
              `<strong>${label}:</strong> ${escapeHtml(value)}`,
          )
          .join('<br/>')}</p>
        <p style="font-weight:600">${escapeHtml(nextStep)}</p>
      </div>`,
          }),
        );
      } else {
        this.logger.warn(
          'ORDER_NOTIFY_EMAIL / notificationEmail no configurado — no se avisa a la dueña',
        );
      }

      const results = await Promise.allSettled(sends);
      for (const result of results) {
        if (result.status === 'rejected') {
          this.logger.error(
            `Mail de transferencia no enviado (orden ${order.orderId})`,
            result.reason instanceof Error
              ? result.reason.stack
              : result.reason,
          );
        }
      }
    } catch (error) {
      this.logger.error(
        `Error avisando la transferencia de la orden ${order.orderId} (fail-open)`,
        error instanceof Error ? error.stack : error,
      );
    }
  }

  /** Mismo plazo que usa la limpieza de pedidos offline (payments.service). */
  private offlinePendingDays(): number {
    const minutes = Number(
      this.config.get('OFFLINE_PENDING_TTL_MINUTES') ?? 10080,
    );
    // Hacia abajo: nunca prometer más reserva de la que hay.
    return Math.max(1, Math.floor(minutes / 1440));
  }

  private async resolveStorePhone(): Promise<string | null> {
    try {
      const settings = await this.prisma.storeSettings.findUnique({
        where: { id: 'singleton' },
        select: { phone: true },
      });
      return settings?.phone?.trim() || null;
    } catch {
      return null;
    }
  }

  private async resolveOwnerEmail(): Promise<string | null> {
    const fromEnv = this.config.get<string>('ORDER_NOTIFY_EMAIL')?.trim();
    if (fromEnv) return fromEnv;

    try {
      const settings = await this.prisma.storeSettings.findUnique({
        where: { id: 'singleton' },
        select: { notificationEmail: true, email: true },
      });
      const candidate =
        settings?.notificationEmail?.trim() || settings?.email?.trim();
      return candidate || null;
    } catch {
      return null;
    }
  }

  /**
   * `requireProvider`: sin proveedor configurado, lanza en vez de solo
   * loguear. Para los avisos que no se pueden perder en silencio.
   */
  private async sendEmail(
    params: {
      to: string;
      subject: string;
      text: string;
      html: string;
    },
    { requireProvider = false }: { requireProvider?: boolean } = {},
  ): Promise<void> {
    const from = this.resolveFromAddress();

    // 1) Resend (cuando migren de Gmail)
    const resendKey = this.config.get<string>('RESEND_API_KEY')?.trim();
    if (resendKey) {
      await this.sendViaResend(params, from, resendKey);
      return;
    }

    // 2) SMTP / Gmail (arranque barato)
    if (this.hasSmtpConfig()) {
      await this.sendViaSmtp(params, from);
      return;
    }

    // 3) Dev / sin proveedor
    if (requireProvider) {
      throw new ServiceUnavailableException(
        'Sin proveedor de email: configurá SMTP o RESEND_API_KEY',
      );
    }
    this.logger.log({
      event: 'email_skipped_no_provider',
      to: params.to,
      subject: params.subject,
      hint: 'Configurá SMTP (Gmail App Password) o RESEND_API_KEY. Ver apps/api/.env.example',
    });
  }

  private resolveFromAddress(): string {
    const explicit = this.config.get<string>('EMAIL_FROM')?.trim();
    if (explicit) return explicit;

    const smtpUser = this.config.get<string>('SMTP_USER')?.trim();
    if (smtpUser) return `YerbaXanaes <${smtpUser}>`;

    return 'YerbaXanaes <onboarding@resend.dev>';
  }

  private hasSmtpConfig(): boolean {
    const host = this.config.get<string>('SMTP_HOST')?.trim();
    const user = this.config.get<string>('SMTP_USER')?.trim();
    const pass = this.config.get<string>('SMTP_PASS')?.trim();
    return Boolean(host && user && pass);
  }

  private getSmtpTransport(): Transporter {
    if (this.smtpTransport) return this.smtpTransport;

    const host = this.config.get<string>('SMTP_HOST')!.trim();
    const port = Number(this.config.get<string>('SMTP_PORT') ?? '465');
    const user = this.config.get<string>('SMTP_USER')!.trim();
    const pass = this.config.get<string>('SMTP_PASS')!.trim();
    // 465 = SSL; 587 = STARTTLS. Gmail soporta ambos.
    const secure =
      this.config.get<string>('SMTP_SECURE')?.trim() === 'true' || port === 465;

    this.smtpTransport = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
      // nodemailer espera hasta 2 min para conectar y 10 para el socket. El
      // botón de arrepentimiento manda dos mails y la tienda espera 30 s:
      // un SMTP colgado tiene que fallar rápido para responder 503 a tiempo.
      connectionTimeout: 8_000,
      greetingTimeout: 8_000,
      socketTimeout: 10_000,
    });

    return this.smtpTransport;
  }

  private async sendViaSmtp(
    params: { to: string; subject: string; text: string; html: string },
    from: string,
  ): Promise<void> {
    const transport = this.getSmtpTransport();
    await transport.sendMail({
      from,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });
    this.logger.log(`Email SMTP enviado a ${params.to}`);
  }

  private async sendViaResend(
    params: { to: string; subject: string; text: string; html: string },
    from: string,
    resendKey: string,
  ): Promise<void> {
    const response = await fetchWithTimeout('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: params.subject,
        text: params.text,
        html: params.html,
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(
        `Resend HTTP ${response.status}: ${detail.slice(0, 300)}`,
      );
    }
    this.logger.log(`Email Resend enviado a ${params.to}`);
  }

  private buildPaidEmailText(order: {
    id: string;
    total: unknown;
    customerName: string | null;
    customerEmail: string;
    customerPhone: string | null;
    deliveryType: string | null;
    shippingCity: string | null;
    shippingZip: string | null;
    items: Array<{
      quantity: number;
      price: unknown;
      variant: { name: string; product: { name: string } };
    }>;
  }): string {
    const lines = order.items.map(
      (i) =>
        `- ${i.quantity}x ${i.variant.product.name} (${i.variant.name}) — $${Number(i.price).toFixed(2)}`,
    );
    return [
      'Nuevo pedido PAGADO en YerbaXanaes',
      '',
      `Orden: ${order.id}`,
      `Cliente: ${order.customerName || '—'}`,
      `Email: ${order.customerEmail}`,
      `Tel: ${order.customerPhone || '—'}`,
      `Total: $${Number(order.total).toFixed(2)} ARS`,
      `Entrega: ${order.deliveryType || '—'} ${order.shippingCity || ''} ${order.shippingZip || ''}`,
      '',
      'Items:',
      ...lines,
      '',
      'Revisá el pedido en el backoffice → Órdenes.',
    ].join('\n');
  }

  private buildPaidEmailHtml(order: {
    id: string;
    total: unknown;
    customerName: string | null;
    customerEmail: string;
    customerPhone: string | null;
    deliveryType: string | null;
    shippingCity: string | null;
    shippingZip: string | null;
    items: Array<{
      quantity: number;
      price: unknown;
      variant: { name: string; product: { name: string } };
    }>;
  }): string {
    const rows = order.items
      .map(
        (i) =>
          `<tr><td style="padding:6px 0">${i.quantity}× ${escapeHtml(i.variant.product.name)} (${escapeHtml(i.variant.name)})</td><td style="text-align:right">$${Number(i.price).toFixed(2)}</td></tr>`,
      )
      .join('');
    return `
      <div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;color:#1c1917">
        <h1 style="color:#4a7c3d;font-size:20px">Pedido pagado</h1>
        <p><strong>Orden:</strong> ${escapeHtml(order.id)}</p>
        <p><strong>Cliente:</strong> ${escapeHtml(order.customerName || '—')}<br/>
        <strong>Email:</strong> ${escapeHtml(order.customerEmail)}<br/>
        <strong>Tel:</strong> ${escapeHtml(order.customerPhone || '—')}</p>
        <p><strong>Total:</strong> $${Number(order.total).toFixed(2)} ARS</p>
        <p><strong>Entrega:</strong> ${escapeHtml(order.deliveryType || '—')}
        ${escapeHtml(order.shippingCity || '')} ${escapeHtml(order.shippingZip || '')}</p>
        <table style="width:100%;border-collapse:collapse">${rows}</table>
        <p style="margin-top:24px;color:#57534e;font-size:14px">Abrí el backoffice → Órdenes para despachar.</p>
      </div>`;
  }

  private buildCustomerPaidText(order: {
    id: string;
    total: unknown;
    customerName: string | null;
  }): string {
    return [
      `¡Hola${order.customerName ? ` ${order.customerName}` : ''}!`,
      '',
      'Recibimos el pago de tu pedido en YerbaXanaes.',
      `Número de orden: ${order.id}`,
      `Total: $${Number(order.total).toFixed(2)} ARS`,
      '',
      'Te vamos a avisar cuando despachemos. ¡Gracias por tu compra!',
      '',
      'YerbaXanaes — Villa del Rosario, Córdoba',
    ].join('\n');
  }

  private buildCustomerPaidHtml(order: {
    id: string;
    total: unknown;
    customerName: string | null;
  }): string {
    const name = order.customerName ? escapeHtml(order.customerName) : 'mate';
    return `
      <div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;color:#1c1917">
        <h1 style="color:#4a7c3d;font-size:22px">¡Gracias por tu compra!</h1>
        <p>Hola ${name},</p>
        <p>Confirmamos el pago de tu pedido <strong>#${escapeHtml(order.id.slice(0, 8))}</strong>.</p>
        <p><strong>Total:</strong> $${Number(order.total).toFixed(2)} ARS</p>
        <p>Te contactamos cuando despachemos. Cualquier duda escribinos por WhatsApp.</p>
        <p style="color:#57534e;font-size:14px">YerbaXanaes · Villa del Rosario, Córdoba</p>
      </div>`;
  }
}

/** "$18.400" / "$18.400,50", como lo muestra la tienda. */
function formatArs(value: number): string {
  const amount = Number(value);
  const digits = Number.isInteger(amount) ? 0 : 2;
  return `$${amount.toLocaleString('es-AR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
