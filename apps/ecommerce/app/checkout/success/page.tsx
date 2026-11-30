import { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import {
  CheckCircle,
  Package,
  Clock,
  Mail,
  ShoppingBag,
  ArrowRight,
  AlertCircle,
  XCircle,
  SearchX,
  RefreshCw,
  MessageCircle,
} from "lucide-react";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { CheckoutSuccessCleanup } from "@/components/checkout/checkout-success-cleanup";
import { StatusScreenBrick } from "@/components/checkout/status-screen-lazy";
import { brand, mailtoUrl, whatsappUrl } from "@/lib/brand";
import { TransferFields } from "@/components/checkout/payment-method-selector";
import type { TransferInstructions } from "@repo/types";

interface SuccessPageProps {
  // Un parámetro repetido (?orderId=a&orderId=b) llega como array.
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export const metadata: Metadata = {
  title: "Estado del pedido",
  description: "Información sobre el estado de tu compra",
  robots: { index: false, follow: false },
};

/**
 * Resultado de consultar la orden al backend. Un 404 (la orden no existe) y
 * una consulta fallida (red, timeout, 5xx) son estados distintos: ninguno de
 * los dos permite afirmar nada sobre el pago.
 */
type OrderLookup =
  | { state: "found"; status: string | null; paymentProvider: string | null }
  | { state: "not-found" }
  | { state: "unavailable" };

/** Datos bancarios vigentes (variables TRANSFER_* de la API), o null. */
async function fetchTransferInstructions(
  apiUrl: string,
): Promise<TransferInstructions | null> {
  try {
    const response = await fetch(`${apiUrl}/payments/transfer-info`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      data?: { transferInstructions?: TransferInstructions | null };
    };
    return payload.data?.transferInstructions ?? null;
  } catch {
    return null;
  }
}

async function lookupOrder(
  apiUrl: string,
  orderId: string,
): Promise<OrderLookup> {
  try {
    const response = await fetch(
      `${apiUrl}/payments/order-status/${encodeURIComponent(orderId)}`,
      { cache: "no-store", signal: AbortSignal.timeout(8000) },
    );
    if (response.status === 404) return { state: "not-found" };
    if (!response.ok) return { state: "unavailable" };

    const payload = (await response.json()) as {
      data?: {
        status?: string;
        paymentProvider?: string;
        deliveryType?: string;
      };
    };
    return {
      state: "found",
      status: payload.data?.status ?? null,
      paymentProvider: payload.data?.paymentProvider ?? null,
    };
  } catch {
    return { state: "unavailable" };
  }
}

export default async function CheckoutSuccessPage({
  searchParams,
}: SuccessPageProps) {
  const rawParams = await searchParams;
  const param = (name: string) => {
    const value = rawParams[name];
    return Array.isArray(value) ? value[0] : value;
  };
  const orderId = param("orderId");
  const paymentId = param("paymentId");
  const status = param("status"); // approved | pending | in_process | rejected…
  const payment_id = param("payment_id"); // param que agrega MP al redirigir
  const mpPaymentId = param("mpPaymentId"); // ID del pago en MP (StatusScreen)
  const ticketUrl = param("ticketUrl"); // comprobante para pagos offline
  const method = param("method"); // transfer | cash | (vacío = Mercado Pago)

  // Normalizar: MP puede volver con ?payment_id=xxx o ?paymentId=xxx
  const resolvedPaymentId = paymentId || payment_id;
  const resolvedId = orderId || resolvedPaymentId;

  if (!resolvedId) {
    redirect("/");
  }

  // Estado canónico desde backend (fuente de verdad) cuando tenemos orderId.
  // Server Component: use private API_URL (not exposed to browser bundle)
  const apiUrl = (
    process.env.API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://localhost:3001"
  ).replace(/\/$/, "");

  const lookup = orderId ? await lookupOrder(apiUrl, orderId) : null;

  // ── Estado: la orden no existe ────────────────────────────────────────────
  // No se limpia el carrito: no hay pedido que lo reemplace.
  if (lookup?.state === "not-found") {
    return (
      <PageShell showHelp={false}>
        <StatusCard
          tone="neutral"
          icon={<SearchX className="w-10 h-10" aria-hidden="true" />}
          title="No encontramos tu pedido"
        >
          <Lead>
            No hay ningún pedido con esta referencia. Puede que el enlace esté
            incompleto o mal copiado.
          </Lead>
          <OrderIdBox id={resolvedId} label="Referencia" />
          <p className="text-shadow/80 mb-8">
            Si hiciste un pedido o ves un cobro, escribinos con esta referencia
            y lo buscamos.
          </p>
          <div className="space-y-3">
            <PrimaryAction
              href={whatsappUrl(
                `Hola, no encuentro mi pedido en la web. Referencia: ${resolvedId.slice(0, 64)}`,
              )}
              external
            >
              <MessageCircle className="w-5 h-5" aria-hidden="true" />
              Escribinos por WhatsApp
            </PrimaryAction>
            <SecondaryAction href="/contacto">
              Otras formas de contacto
            </SecondaryAction>
            <TextAction href="/">Volver al inicio</TextAction>
          </div>
        </StatusCard>
      </PageShell>
    );
  }

  // ── Estado: no se pudo consultar ──────────────────────────────────────────
  // El pedido puede existir y estar pago: no se afirma nada ni se toca el
  // carrito. Al actualizar, la página vuelve a consultar.
  if (lookup?.state === "unavailable") {
    // Primer valor de cada parámetro, como param(): filtrar solo los strings
    // perdía un orderId repetido y el reintento quedaba sin referencia.
    const retryHref = `/checkout/success?${new URLSearchParams(
      Object.keys(rawParams).flatMap((name): [string, string][] => {
        const value = param(name);
        return value === undefined ? [] : [[name, value]];
      }),
    )}`;
    return (
      <PageShell showHelp={false}>
        <StatusCard
          tone="wait"
          icon={<AlertCircle className="w-10 h-10" aria-hidden="true" />}
          title="No pudimos confirmar el estado de tu pedido"
        >
          <Lead>
            Tuvimos un problema al consultar tu pedido, así que todavía no
            podemos decirte si el pago se acreditó.
          </Lead>
          <OrderIdBox id={resolvedId} label="Número de referencia" />
          <p className="text-shadow/80 mb-8">
            Probá actualizar en unos minutos. Si el problema sigue, escribinos
            con esta referencia.
          </p>
          <div className="space-y-3">
            {/* <a> y no <Link>: fuerza una carga completa que vuelve a consultar. */}
            <a href={retryHref} className={primaryActionClass}>
              <RefreshCw className="w-5 h-5" aria-hidden="true" />
              Actualizar estado
            </a>
            <SecondaryAction
              href={whatsappUrl(
                `Hola, no puedo ver el estado de mi pedido en la web. Referencia: ${resolvedId.slice(0, 64)}`,
              )}
              external
            >
              <MessageCircle className="w-5 h-5" aria-hidden="true" />
              Escribinos por WhatsApp
            </SecondaryAction>
            <TextAction href="/">Volver al inicio</TextAction>
          </div>
        </StatusCard>
      </PageShell>
    );
  }

  const backendOrderStatus = lookup?.status ?? null;
  const backendPaymentProvider = lookup?.paymentProvider ?? null;

  const methodParam = (method || "").toLowerCase();
  const isTransfer =
    backendPaymentProvider === "TRANSFER" || methodParam === "transfer";
  const isCash = backendPaymentProvider === "CASH" || methodParam === "cash";

  const queryStatus = (status || "").toLowerCase();

  const isPending =
    backendOrderStatus === "PENDING" ||
    (!backendOrderStatus &&
      ["", "approved", "pending", "in_process"].includes(queryStatus));

  const isFailure =
    backendOrderStatus === "CANCELLED" ||
    (!backendOrderStatus && ["failure", "rejected"].includes(queryStatus));

  const isSuccess = backendOrderStatus === "PAID";

  // ── Estado: Pedido Pendiente ──────────────────────────────────────────────
  if (isPending) {
    // Si tenemos mpPaymentId mostramos el Status Screen Brick de MP
    if (mpPaymentId) {
      return (
        <PageShell>
          {/* La orden ya existe (brick-init la creó) → limpiar carrito siempre que haya orderId */}
          <CheckoutSuccessCleanup shouldClearCart={Boolean(orderId)} />
          <div className="space-y-4">
            <StatusScreenBrick mpPaymentId={mpPaymentId} />
            {ticketUrl && (
              <a
                href={ticketUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 items-center justify-center gap-2 w-full bg-monte-800 text-white px-6 py-3 rounded-full font-semibold hover:bg-terra/90 transition-colors"
              >
                Ver comprobante de pago
                <ArrowRight className="w-5 h-5" aria-hidden="true" />
              </a>
            )}
            <ActionButtons />
          </div>
        </PageShell>
      );
    }

    if (isTransfer) {
      // Si cerró el modal, acá vuelve a tener los datos (también le llegan
      // por mail) y una forma directa de mandar el comprobante.
      const transferInstructions = await fetchTransferInstructions(apiUrl);
      const reference = resolvedId.slice(0, 8).toUpperCase();
      return (
        <PageShell>
          <CheckoutSuccessCleanup shouldClearCart={Boolean(orderId)} />
          <StatusCard
            tone="wait"
            icon={<Clock className="w-10 h-10" aria-hidden="true" />}
            title="Pedido pendiente de acreditación"
          >
            <Lead>
              Recibimos tu pedido. Queda pendiente hasta que se acredite la
              transferencia.
            </Lead>
            <OrderIdBox id={resolvedId} label="Número de pedido" />
            {transferInstructions && (
              <section
                aria-labelledby="transfer-data-title"
                className="mb-6 space-y-3 text-left"
              >
                <h2
                  id="transfer-data-title"
                  className="text-base font-semibold text-shadow"
                >
                  Datos para transferir
                </h2>
                <TransferFields instructions={transferInstructions} />
                <p className="text-sm text-shadow/75">
                  También te los mandamos por mail.
                </p>
              </section>
            )}
            <a
              href={whatsappUrl(
                `Hola, te mando el comprobante de la transferencia del pedido #${reference}.`,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="mb-6 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border-2 border-palm px-6 py-3 font-semibold text-yerba-800 hover:bg-palm/10"
            >
              Enviar comprobante por WhatsApp
            </a>
            <NextSteps title="¿Qué sigue?">
              <InfoRow
                icon={<Clock className="w-4 h-4" aria-hidden="true" />}
                tone="wait"
                title="Acreditación"
                text="Luz confirma la transferencia y el pedido pasa a pagado"
              />
              <InfoRow
                icon={<Package className="w-4 h-4" aria-hidden="true" />}
                tone="wait"
                title="Preparación"
                text="Cuando se acredite, preparamos tu yerba"
              />
            </NextSteps>
            <ActionButtons />
          </StatusCard>
        </PageShell>
      );
    }

    if (isCash) {
      return (
        <PageShell>
          <CheckoutSuccessCleanup shouldClearCart={Boolean(orderId)} />
          <StatusCard
            tone="wait"
            icon={<Clock className="w-10 h-10" aria-hidden="true" />}
            title="Pedido para retirar"
          >
            <Lead>Pagás en efectivo al retirar en {brand.locationLabel}.</Lead>
            <OrderIdBox id={resolvedId} label="Número de pedido" />
            <NextSteps title="¿Qué sigue?">
              <InfoRow
                icon={<Package className="w-4 h-4" aria-hidden="true" />}
                tone="wait"
                title="Retiro"
                text={`Te esperamos en ${brand.locationLabel}`}
              />
              <InfoRow
                icon={<Clock className="w-4 h-4" aria-hidden="true" />}
                tone="wait"
                title="Pago"
                text="El pedido queda pendiente hasta que pagues al retirar"
              />
            </NextSteps>
            <ActionButtons />
          </StatusCard>
        </PageShell>
      );
    }

    return (
      <PageShell>
        {/* La orden ya existe (brick-init la creó) → limpiar carrito si tenemos orderId */}
        <CheckoutSuccessCleanup shouldClearCart={Boolean(orderId)} />
        <StatusCard
          tone="wait"
          icon={<Clock className="w-10 h-10" aria-hidden="true" />}
          title="Pago en proceso"
        >
          <Lead>
            Tu pago está siendo verificado. Esto puede tardar unos minutos para
            medios offline (Rapipago, Pago Fácil, etc.)
          </Lead>
          <OrderIdBox id={resolvedId} label="Número de referencia" />
          <NextSteps title="¿Qué pasa ahora?">
            <InfoRow
              icon={<Mail className="w-4 h-4" aria-hidden="true" />}
              tone="wait"
              title="Confirmación por email"
              text="Te avisamos cuando se acredite el pago"
            />
            <InfoRow
              icon={<Package className="w-4 h-4" aria-hidden="true" />}
              tone="wait"
              title="Preparación del pedido"
              text="Empezamos a preparar tu yerba cuando se confirme el pago"
            />
          </NextSteps>
          <ActionButtons />
        </StatusCard>
      </PageShell>
    );
  }

  // ── Estado: Pago Fallido ──────────────────────────────────────────────────
  if (isFailure) {
    return (
      <PageShell>
        <StatusCard
          tone="error"
          icon={<XCircle className="w-10 h-10" aria-hidden="true" />}
          title="Pago no completado"
        >
          <p className="text-shadow/80 mb-8">
            El pago no pudo procesarse. Podés intentar de nuevo con otro medio
            de pago.
          </p>
          <div className="space-y-3">
            <PrimaryAction href="/checkout">
              Intentar de nuevo
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </PrimaryAction>
            <TextAction href="/">Volver al inicio</TextAction>
          </div>
        </StatusCard>
      </PageShell>
    );
  }

  // ── Estado: Pago Exitoso (solo confirmado por backend) ────────────────────
  if (isSuccess) {
    if (mpPaymentId) {
      return (
        <PageShell>
          <CheckoutSuccessCleanup shouldClearCart={true} />
          <div className="space-y-4">
            <StatusScreenBrick mpPaymentId={mpPaymentId} />
            <ActionButtons />
          </div>
        </PageShell>
      );
    }

    return (
      <PageShell>
        <CheckoutSuccessCleanup shouldClearCart={true} />
        <StatusCard
          tone="ok"
          icon={<CheckCircle className="w-10 h-10" aria-hidden="true" />}
          title="¡Pedido confirmado!"
        >
          <Lead>
            Gracias por tu compra. Te enviamos un email con todos los detalles.
          </Lead>
          <OrderIdBox id={resolvedId} label="Número de orden" />
          <NextSteps title="¿Qué sigue?">
            <InfoRow
              icon={<Mail className="w-4 h-4" aria-hidden="true" />}
              tone="ok"
              title="Confirmación por email"
              text="Te enviamos un email con todos los detalles de tu pedido"
            />
            <InfoRow
              icon={<Clock className="w-4 h-4" aria-hidden="true" />}
              tone="ok"
              title="Procesamiento"
              text="Prepararemos tu pedido en 24-48 horas hábiles"
            />
            <InfoRow
              icon={<Package className="w-4 h-4" aria-hidden="true" />}
              tone="ok"
              title="Envío"
              text="Te notificaremos cuando tu pedido esté en camino"
            />
          </NextSteps>
          <ActionButtons />
        </StatusCard>
      </PageShell>
    );
  }

  // ── Estado conservador por defecto: pendiente de verificación ─────────────
  return (
    <PageShell>
      <CheckoutSuccessCleanup shouldClearCart={Boolean(orderId)} />
      <StatusCard
        tone="wait"
        icon={<Clock className="w-10 h-10" aria-hidden="true" />}
        title="Estamos verificando tu pago"
      >
        <Lead>
          Todavía no tenemos confirmación final del pago. Te avisamos por email
          apenas se acredite.
        </Lead>
        <OrderIdBox id={resolvedId} label="Número de referencia" />
        <NextSteps title="¿Qué pasa ahora?">
          <InfoRow
            icon={<AlertCircle className="w-4 h-4" aria-hidden="true" />}
            tone="wait"
            title="Validación en curso"
            text="Mercado Pago está terminando de validar la operación"
          />
          <InfoRow
            icon={<Mail className="w-4 h-4" aria-hidden="true" />}
            tone="wait"
            title="Notificación"
            text="Te notificaremos cuando el estado final cambie"
          />
        </NextSteps>
        <ActionButtons />
      </StatusCard>
    </PageShell>
  );
}

// ── Componentes auxiliares ────────────────────────────────────────────────────

type Tone = "ok" | "wait" | "error" | "neutral";

// Ícono grande del estado. Los colores de texto pasan AA sobre su fondo.
const TONE_BADGE: Record<Tone, string> = {
  ok: "bg-yerba-100 text-yerba-700",
  wait: "bg-muted text-earth-700",
  error: "bg-danger/10 text-danger",
  neutral: "bg-muted text-shadow/80",
};

const primaryActionClass =
  "flex min-h-11 items-center justify-center gap-2 w-full bg-palm text-white px-6 py-3 rounded-full font-semibold hover:bg-yerba-700 transition-colors";

function PageShell({
  children,
  showHelp = true,
}: {
  children: React.ReactNode;
  showHelp?: boolean;
}) {
  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1 bg-cream px-4 py-12 sm:py-16">
        <div className="max-w-lg w-full mx-auto">
          {children}
          {showHelp && (
            <p className="text-center text-sm text-shadow/80 mt-6">
              ¿Tenés alguna pregunta? Escribinos por{" "}
              <a
                href={whatsappUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center font-semibold text-yerba-700 underline underline-offset-4 hover:text-shadow"
              >
                WhatsApp
              </a>{" "}
              o por{" "}
              <a
                href={mailtoUrl("Consulta por mi pedido")}
                className="inline-flex min-h-11 items-center font-semibold text-yerba-700 underline underline-offset-4 hover:text-shadow"
              >
                email
              </a>
              .
            </p>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}

function StatusCard({
  tone,
  icon,
  title,
  children,
}: {
  tone: Tone;
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-card border border-border rounded-2xl p-6 sm:p-8 text-center">
      <div
        className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6 ${TONE_BADGE[tone]}`}
      >
        {icon}
      </div>
      <h1 className="font-serif text-3xl font-bold text-shadow text-balance mb-3">
        {title}
      </h1>
      {children}
    </div>
  );
}

function Lead({ children }: { children: React.ReactNode }) {
  return <p className="text-shadow/80 mb-6">{children}</p>;
}

function OrderIdBox({ id, label }: { id: string; label: string }) {
  return (
    <div className="bg-cream/70 border border-border rounded-xl p-4 mb-6">
      <p className="text-sm text-shadow/75 mb-1">{label}</p>
      <p className="text-xl font-mono font-semibold text-shadow break-all">
        #{id.slice(0, 8).toUpperCase()}
      </p>
    </div>
  );
}

function NextSteps({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="text-left space-y-4 mb-8">
      <h2 className="font-semibold text-shadow">{title}</h2>
      {children}
    </div>
  );
}

function InfoRow({
  icon,
  tone,
  title,
  text,
}: {
  icon: React.ReactNode;
  tone: Tone;
  title: string;
  text: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <div
        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${TONE_BADGE[tone]}`}
      >
        {icon}
      </div>
      <div>
        <p className="font-medium text-shadow">{title}</p>
        <p className="text-sm text-shadow/75">{text}</p>
      </div>
    </div>
  );
}

function PrimaryAction({
  href,
  external = false,
  children,
}: {
  href: string;
  external?: boolean;
  children: React.ReactNode;
}) {
  if (external) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={primaryActionClass}
      >
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={primaryActionClass}>
      {children}
    </Link>
  );
}

function SecondaryAction({
  href,
  external = false,
  children,
}: {
  href: string;
  external?: boolean;
  children: React.ReactNode;
}) {
  const className =
    "flex min-h-11 items-center justify-center gap-2 w-full border border-shadow/40 text-shadow px-6 py-3 rounded-full font-semibold hover:border-palm hover:text-yerba-700 transition-colors";
  if (external) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
      >
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

function TextAction({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex min-h-11 items-center justify-center w-full text-shadow/80 px-6 py-3 rounded-full font-medium hover:text-shadow transition-colors"
    >
      {children}
    </Link>
  );
}

function ActionButtons() {
  return (
    <div className="space-y-3">
      <PrimaryAction href="/productos">
        <ShoppingBag className="w-5 h-5" aria-hidden="true" />
        Seguir comprando
        <ArrowRight className="w-5 h-5" aria-hidden="true" />
      </PrimaryAction>
      <TextAction href="/">Volver al inicio</TextAction>
    </div>
  );
}
