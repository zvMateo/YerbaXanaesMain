"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Check, Copy, LoaderCircle, MessageCircle } from "lucide-react";
import {
  withdrawalSchema,
  type WithdrawalFormValues,
  type WithdrawalRequest,
} from "@/schemas/withdrawal-schema";
import { whatsappUrl } from "@/lib/brand";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

type SubmitError = { title: string; detail: string; whatsappHref: string };

const inputClass =
  "block w-full min-h-11 rounded-lg border border-shadow/60 bg-white px-3.5 py-2.5 text-base text-shadow placeholder:text-shadow/60 transition-colors focus-visible:border-palm aria-invalid:border-danger";

/** Arma el mensaje de WhatsApp con lo que el comprador ya cargó. */
function whatsappFallbackHref(values: WithdrawalFormValues): string {
  const lines = [
    "Hola, quiero arrepentirme de mi compra (Ley 24.240, art. 34).",
    `Nombre: ${values.fullName.trim()}`,
    `Email: ${values.email.trim()}`,
    values.phone?.trim() && `Teléfono: ${values.phone.trim()}`,
    `Pedido: ${values.orderNumber.trim()}`,
    values.reason?.trim() && `Motivo: ${values.reason.trim()}`,
  ];
  return whatsappUrl(lines.filter(Boolean).join("\n"));
}

/** Traduce la respuesta de error de la API a algo que el comprador pueda resolver. */
async function describeFailure(
  response: Response,
): Promise<Omit<SubmitError, "whatsappHref">> {
  if (response.status === 429) {
    return {
      title: "Hiciste varios intentos seguidos",
      detail:
        "Esperá un minuto y volvé a enviar la solicitud, o mandala por WhatsApp.",
    };
  }
  if (response.status === 400) {
    const body = await response.json().catch(() => null);
    const message = Array.isArray(body?.message)
      ? body.message.join(". ")
      : typeof body?.message === "string"
        ? body.message
        : "";
    return {
      title: "Revisá los datos de la solicitud",
      detail: message
        ? `La tienda no aceptó estos datos: ${message}.`
        : "Alguno de los datos no es válido. Corregilo y volvé a enviar.",
    };
  }
  if (response.status === 503) {
    return {
      title: "Tu solicitud no llegó a la tienda",
      detail:
        "No pudimos avisarle a la tienda, así que la solicitud no quedó registrada. Mandala por WhatsApp para no perderla.",
    };
  }
  return {
    title: "No pudimos enviar tu solicitud",
    detail:
      "Algo falló de nuestro lado. Probá de nuevo en unos minutos o mandala por WhatsApp.",
  };
}

export function WithdrawalForm() {
  const uid = useId();
  const ids = {
    fullName: `${uid}-full-name`,
    email: `${uid}-email`,
    phone: `${uid}-phone`,
    orderNumber: `${uid}-order-number`,
    reason: `${uid}-reason`,
  };
  const [submitError, setSubmitError] = useState<SubmitError | null>(null);
  const [code, setCode] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(withdrawalSchema),
    defaultValues: {
      fullName: "",
      email: "",
      phone: "",
      orderNumber: "",
      reason: "",
    },
  });

  function fail(error: Omit<SubmitError, "whatsappHref">) {
    setSubmitError({ ...error, whatsappHref: whatsappFallbackHref(getValues()) });
    toast.error(error.title, { description: error.detail });
  }

  async function onSubmit(values: WithdrawalRequest) {
    setSubmitError(null);

    let response: Response;
    try {
      response = await fetch(`${API_URL}/withdrawal-requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      // Sin respuesta no sabemos si llegó: no afirmamos ni lo uno ni lo otro.
      fail({
        title: "No pudimos confirmar el envío",
        detail:
          "Revisá tu conexión y volvé a intentar, o mandá la solicitud por WhatsApp.",
      });
      return;
    }

    if (!response.ok) {
      fail(await describeFailure(response));
      return;
    }

    const body = await response.json().catch(() => null);
    const received: unknown = body?.data?.code;
    if (typeof received !== "string" || !received) {
      fail({
        title: "No pudimos obtener tu código",
        detail:
          "La tienda respondió sin el código de solicitud. Mandala por WhatsApp para tener un comprobante.",
      });
      return;
    }
    setCode(received);
  }

  if (code) return <WithdrawalReceipt code={code} />;

  // Ata cada campo a su ayuda y a su error para los lectores de pantalla.
  function a11y(field: keyof typeof ids, hasHint = false) {
    const id = ids[field];
    const hasError = Boolean(errors[field]);
    const describedBy = [hasHint && `${id}-hint`, hasError && `${id}-error`]
      .filter(Boolean)
      .join(" ");
    return {
      id,
      "aria-invalid": hasError || undefined,
      "aria-describedby": describedBy || undefined,
    };
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
      <h2 className="font-serif text-2xl font-bold text-shadow mb-1">
        Tu solicitud
      </h2>
      <p className="text-sm text-shadow/75 mb-6">
        Al enviarla te damos un código que la identifica.
      </p>

      {/* method="post": si el JS no cargó, los datos no viajan en la URL. */}
      <form
        method="post"
        noValidate
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-5"
      >
        <Field
          id={ids.fullName}
          label="Nombre y apellido"
          error={errors.fullName?.message}
        >
          <input
            {...register("fullName")}
            {...a11y("fullName")}
            type="text"
            autoComplete="name"
            maxLength={120}
            className={inputClass}
          />
        </Field>

        <Field id={ids.email} label="Email" error={errors.email?.message}>
          <input
            {...register("email")}
            {...a11y("email")}
            type="email"
            inputMode="email"
            autoComplete="email"
            spellCheck={false}
            className={inputClass}
          />
        </Field>

        <Field
          id={ids.phone}
          label="Teléfono"
          optional
          error={errors.phone?.message}
        >
          <input
            {...register("phone")}
            {...a11y("phone")}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={40}
            className={inputClass}
          />
        </Field>

        <Field
          id={ids.orderNumber}
          label="Número de pedido"
          hint="Está en el email de confirmación de tu compra, por ejemplo #A1B2C3D4. Si no lo encontrás, escribí la fecha de compra."
          error={errors.orderNumber?.message}
        >
          <input
            {...register("orderNumber")}
            {...a11y("orderNumber", true)}
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={40}
            className={inputClass}
          />
        </Field>

        <Field
          id={ids.reason}
          label="Motivo"
          optional
          hint="Hasta 1000 caracteres."
          error={errors.reason?.message}
        >
          <textarea
            {...register("reason")}
            {...a11y("reason", true)}
            rows={4}
            maxLength={1000}
            className={`${inputClass} resize-y`}
          />
        </Field>

        {submitError && (
          <div
            role="alert"
            className="rounded-xl border border-danger/40 bg-danger/5 p-4"
          >
            <p className="font-semibold text-danger">{submitError.title}</p>
            <p className="mt-1 text-sm text-shadow/85">{submitError.detail}</p>
            <a
              href={submitError.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex min-h-11 items-center gap-2 font-semibold text-yerba-700 underline underline-offset-4 hover:text-shadow"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              Mandar la solicitud por WhatsApp
            </a>
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-palm px-8 py-3 font-semibold text-white transition-colors hover:bg-yerba-700 disabled:cursor-wait disabled:opacity-80"
        >
          {isSubmitting && (
            <LoaderCircle
              className="h-5 w-5 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          )}
          {isSubmitting ? "Enviando…" : "Enviar solicitud"}
        </button>
      </form>
    </div>
  );
}

function Field({
  id,
  label,
  optional = false,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  optional?: boolean;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1.5 block text-sm font-semibold text-shadow"
      >
        {label}
        {optional && (
          <span className="font-normal text-shadow/75"> (opcional)</span>
        )}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-shadow/75">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function WithdrawalReceipt({ code }: { code: string }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [copied, setCopied] = useState(false);

  // El formulario desaparece: llevamos el foco al resultado para que el
  // lector de pantalla lo anuncie y el teclado no quede en el vacío.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      toast.error("No pudimos copiar el código", {
        description: "Seleccionalo y copialo a mano.",
      });
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="font-serif text-2xl sm:text-3xl font-bold text-shadow mb-2 focus:outline-none"
      >
        Recibimos tu solicitud
      </h2>
      <p className="text-shadow/80 mb-6">
        Guardá este código: es el comprobante de tu solicitud de
        arrepentimiento.
      </p>

      <div className="rounded-xl border border-border bg-cream/60 p-5 text-center">
        <p className="text-sm text-shadow/75 mb-1">Código de solicitud</p>
        <p className="font-mono text-3xl sm:text-4xl font-bold tracking-wider text-shadow select-all break-all">
          {code}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          <button
            type="button"
            onClick={copyCode}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-shadow/40 px-5 font-semibold text-shadow transition-colors hover:border-palm hover:text-yerba-700"
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
            Copiar código
          </button>
          <span
            role="status"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-yerba-700"
          >
            {copied && (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                Código copiado
              </>
            )}
          </span>
        </div>
      </div>

      <h3 className="mt-8 font-semibold text-shadow">Qué sigue</h3>
      <p className="mt-1 text-shadow/80">
        La tienda ya tiene tu solicitud. Te vamos a contactar para coordinar
        los próximos pasos de la devolución.
      </p>

      <Link
        href="/"
        className="mt-6 inline-flex min-h-11 items-center font-semibold text-yerba-700 underline underline-offset-4 hover:text-shadow"
      >
        Volver al inicio
      </Link>
    </div>
  );
}
