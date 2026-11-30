"use client";

import { useEffect, useState } from "react";
import { useFormContext } from "react-hook-form";
import { toast } from "sonner";
import { Dialog } from "radix-ui";
import {
  Banknote,
  Building2,
  Check,
  Copy,
  Loader2,
  MessageCircle,
  Store,
  Wallet,
} from "lucide-react";
import { CheckoutFormData } from "@/schemas/checkout-schema";
import { useCartStore } from "@/stores/cart-store";
import { useStoreSettings } from "@/hooks/use-store-settings";
import { brand, shippingWhatsappUrl } from "@/lib/brand";
import { formatARS } from "@/lib/format-ars";
import { buildPublicCheckoutPayload } from "@/lib/checkout-payload";
import {
  ApiEnvelope,
  OfflineCheckoutResult,
  TransferInstructions,
} from "@repo/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

type PaymentMethodSelectorProps = {
  amount: number;
  isPickup: boolean;
  existingOrderId?: string | null;
  onOfflineSuccess: (data: {
    orderId: string;
    method: "transfer" | "cash";
  }) => void;
};

async function copyText(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(`${label} copiado`);
  } catch {
    toast.error("No se pudo copiar. Seleccioná el texto a mano.");
  }
}

function isTestTransferData(instructions: TransferInstructions) {
  if (instructions.test) return true;
  const blob =
    `${instructions.holder ?? ""} ${instructions.alias ?? ""}`.toLowerCase();
  return blob.includes("prueba");
}

export function TransferFields({
  instructions,
}: {
  instructions: TransferInstructions;
}) {
  const rows: { label: string; value: string; copy?: boolean }[] = [];
  if (instructions.alias) {
    rows.push({ label: "Alias", value: instructions.alias, copy: true });
  }
  if (instructions.cbu) {
    rows.push({ label: "CBU", value: instructions.cbu, copy: true });
  }
  if (instructions.holder) {
    rows.push({ label: "Titular", value: instructions.holder });
  }
  if (instructions.bank) {
    rows.push({ label: "Banco", value: instructions.bank });
  }

  if (rows.length === 0) return null;

  return (
    <div className="space-y-2">
      {isTestTransferData(instructions) ? (
        <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
          Datos de prueba
        </span>
      ) : null}
      <ul className="space-y-2">
        {rows.map((row) => (
          <li
            key={row.label}
            className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-cream/60 px-3 py-2.5"
          >
            <div className="min-w-0">
              <p className="text-xs text-shadow/70">{row.label}</p>
              <p className="font-mono text-sm font-semibold text-shadow truncate">
                {row.value}
              </p>
            </div>
            {row.copy ? (
              <button
                type="button"
                onClick={() => copyText(row.value, row.label)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-shadow/70 hover:bg-stone-100"
                aria-label={`Copiar ${row.label}`}
              >
                <Copy className="h-4 w-4" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function WhatsAppFallback() {
  return (
    <p className="text-sm text-shadow/80">
      Luz te confirma alias y CBU por WhatsApp.{" "}
      <a
        href={shippingWhatsappUrl()}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 font-semibold text-palm underline-offset-2 hover:underline"
      >
        <MessageCircle className="h-4 w-4" />
        Escribir por WhatsApp
      </a>
    </p>
  );
}

export function PaymentMethodSelector({
  amount,
  isPickup,
  existingOrderId,
  onOfflineSuccess,
}: PaymentMethodSelectorProps) {
  const { setValue, watch, getValues } = useFormContext<CheckoutFormData>();
  const { items } = useCartStore();
  const { data: settings } = useStoreSettings();
  const paymentMethod = watch("paymentMethod");

  const [transferInfo, setTransferInfo] = useState<TransferInstructions | null>(
    null,
  );
  const [transferInfoLoaded, setTransferInfoLoaded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [transferResult, setTransferResult] =
    useState<OfflineCheckoutResult | null>(null);

  useEffect(() => {
    if (paymentMethod !== "cash" || isPickup) return;
    setValue("paymentMethod", "mercadopago");
  }, [isPickup, paymentMethod, setValue]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`${API_URL}/payments/transfer-info`);
        if (!res.ok) throw new Error("transfer-info");
        const json = (await res.json()) as ApiEnvelope<{
          transferInstructions: TransferInstructions | null;
          test?: boolean;
        }>;
        const instructions = json.data?.transferInstructions ?? null;
        const isTest =
          json.data?.test === true ||
          (instructions != null && isTestTransferData(instructions));
        if (!cancelled) {
          setTransferInfo(isTest ? null : instructions);
        }
      } catch {
        if (!cancelled) setTransferInfo(null);
      } finally {
        if (!cancelled) setTransferInfoLoaded(true);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!transferInfoLoaded) return;
    if (paymentMethod !== "transfer") return;
    if (!transferInfo) setValue("paymentMethod", "mercadopago");
  }, [paymentMethod, transferInfo, transferInfoLoaded, setValue]);

  const submitOffline = async (provider: "TRANSFER" | "CASH") => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${API_URL}/payments/offline-checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...buildPublicCheckoutPayload(
            getValues(),
            items.map((item) => ({
              variantId: item.variantId,
              quantity: item.quantity,
            })),
          ),
          paymentProvider: provider,
          existingOrderId: existingOrderId || undefined,
        }),
      });
      const json = (await res.json()) as ApiEnvelope<OfflineCheckoutResult> & {
        message?: string;
      };
      if (!res.ok) {
        const message =
          typeof json.message === "string"
            ? json.message
            : "No se pudo registrar el pedido. Intentá de nuevo.";
        toast.error("No pudimos confirmar el pedido", { description: message });
        return;
      }
      const data = json.data;
      if (!data?.orderId) {
        toast.error("No pudimos confirmar el pedido");
        return;
      }
      if (provider === "TRANSFER") {
        setTransferResult(data);
        return;
      }
      onOfflineSuccess({ orderId: data.orderId, method: "cash" });
    } catch {
      toast.error("No pudimos confirmar el pedido", {
        description: "Revisá tu conexión e intentá de nuevo.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const transferEnabled = Boolean(transferInfo);

  // `!== false` en vez de `=== true`: mientras la configuración no cargó, el
  // método se muestra. Si estuviera apagado el server lo rechaza igual
  // (assertPaymentMethodEnabled), así que no hay riesgo de cobrar por un medio
  // deshabilitado — solo se evita un checkout vacío durante el primer render.
  const mercadoPagoEnabled = settings?.paymentMercadoPago !== false;
  const cashEnabled = settings?.paymentCash !== false;
  const transferToggleEnabled = settings?.paymentTransfer !== false;

  const methods = [
    ...(mercadoPagoEnabled
      ? [
          {
            id: "mercadopago" as const,
            label: "Mercado Pago",
            copy: "Pago instantáneo con tarjeta, débito o dinero en cuenta.",
            icon: Wallet,
          },
        ]
      : []),
    ...(transferEnabled && transferToggleEnabled
      ? [
          {
            id: "transfer" as const,
            label: "Transferencia",
            copy: "Te mostramos alias y CBU para transferir.",
            icon: Building2,
          },
        ]
      : []),
    ...(isPickup && cashEnabled
      ? [
          {
            id: "cash" as const,
            label: "Efectivo en el local",
            copy: `Pagás al retirar en ${brand.locationLabel}.`,
            icon: Banknote,
          },
        ]
      : []),
  ];

  // Si la clienta apaga el medio que estaba seleccionado, el formulario queda
  // apuntando a una opción que ya no se dibuja. Los otros dos efectos caen a
  // "mercadopago", que también puede estar apagado, así que acá se elige el
  // primero que quede en pie.
  const availableIds = methods.map((method) => method.id).join(",");
  useEffect(() => {
    const ids = availableIds ? availableIds.split(",") : [];
    if (ids.length === 0 || ids.includes(paymentMethod)) return;
    setValue("paymentMethod", ids[0] as CheckoutFormData["paymentMethod"]);
  }, [availableIds, paymentMethod, setValue]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold text-shadow mb-1">
          Elegí cómo pagar
        </h2>
        <p className="text-sm text-shadow/70">
          {transferEnabled
            ? "Mercado Pago es inmediato. Transferencia y efectivo los confirma Luz."
            : isPickup
              ? "Mercado Pago es inmediato. El efectivo lo confirma Luz al retirar."
              : "Mercado Pago es inmediato."}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {methods.map((method) => {
          const selected = paymentMethod === method.id;
          const Icon = method.icon;
          return (
            <button
              key={method.id}
              type="button"
              aria-pressed={selected}
              onClick={() => setValue("paymentMethod", method.id)}
              className={`text-left p-4 border-2 rounded-xl transition-all ${
                selected
                  ? "border-palm bg-cream"
                  : "border-stone-200 hover:border-palm/40 bg-white"
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`p-2.5 rounded-lg ${
                    selected ? "bg-palm/15" : "bg-stone-100"
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 ${
                      selected ? "text-palm" : "text-shadow/50"
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-shadow">{method.label}</p>
                  <p className="text-sm text-shadow/70 mt-1">{method.copy}</p>
                </div>
                {selected ? (
                  <Check className="h-5 w-5 text-palm shrink-0 ml-auto" />
                ) : null}
              </div>
            </button>
          );
        })}
      </div>

      {paymentMethod === "transfer" && (
        <div className="space-y-4 border border-stone-200 rounded-xl p-4 bg-cream/40">
          <p className="text-sm font-medium text-shadow">
            Total a transferir: {formatARS(amount)}
          </p>
          {transferInfoLoaded && transferInfo ? (
            <TransferFields instructions={transferInfo} />
          ) : transferInfoLoaded ? (
            <WhatsAppFallback />
          ) : (
            <p className="text-sm text-shadow/70">Cargando datos…</p>
          )}
          <button
            type="button"
            onClick={() => void submitOffline("TRANSFER")}
            disabled={submitting}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 px-6 py-3 bg-monte-800 text-white rounded-full font-semibold hover:bg-terra/90 disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                Confirmando…
              </>
            ) : (
              "Confirmar pedido y ver datos"
            )}
          </button>
        </div>
      )}

      {paymentMethod === "cash" && isPickup && (
        <div className="space-y-4 border border-stone-200 rounded-xl p-4 bg-cream/40">
          <div className="flex items-start gap-3">
            <Store className="h-5 w-5 text-palm mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-medium text-shadow">
                Pagás en efectivo al retirar
              </p>
              <p className="text-sm text-shadow/70 mt-1">
                {brand.locationLabel}
              </p>
              <p className="text-sm text-shadow/70 mt-1">
                Total: {formatARS(amount)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void submitOffline("CASH")}
            disabled={submitting}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 px-6 py-3 bg-monte-800 text-white rounded-full font-semibold hover:bg-terra/90 disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                Confirmando…
              </>
            ) : (
              "Confirmar pedido para retirar"
            )}
          </button>
        </div>
      )}

      {/* El pedido ya está creado: el modal no se cierra hasta "Ya transferí",
          así el comprador no pierde los datos. Radix lo pone en un portal por
          encima del header (z-[90]), atrapa el foco y bloquea la página. */}
      <Dialog.Root open={transferResult !== null}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[100] bg-shadow/50" />
          <Dialog.Content
            onEscapeKeyDown={(event) => event.preventDefault()}
            onPointerDownOutside={(event) => event.preventDefault()}
            className="fixed left-1/2 top-1/2 z-[100] max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-cream p-6 shadow-xl space-y-4"
          >
            {transferResult && (
              <>
                <Dialog.Title className="text-lg font-semibold text-shadow">
                  Transferí el importe
                </Dialog.Title>
                <Dialog.Description className="text-sm text-shadow/80">
                  Monto:{" "}
                  <span className="font-semibold">
                    {formatARS(transferResult.total)}
                  </span>
                </Dialog.Description>
                {transferResult.transferInstructions ? (
                  <TransferFields
                    instructions={transferResult.transferInstructions}
                  />
                ) : (
                  <WhatsAppFallback />
                )}
                <button
                  type="button"
                  onClick={() =>
                    onOfflineSuccess({
                      orderId: transferResult.orderId,
                      method: "transfer",
                    })
                  }
                  className="inline-flex min-h-11 w-full items-center justify-center px-6 py-3 bg-monte-800 text-white rounded-full font-semibold hover:bg-terra/90"
                >
                  Ya transferí
                </button>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
