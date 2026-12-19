"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Payment, usePaymentBrick } from "@mercadopago/sdk-react";
import { useRouter } from "next/navigation";
import { useFormContext } from "react-hook-form";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { useCartStore } from "@/stores/cart-store";
import { CheckoutFormData } from "@/schemas/checkout-schema";
import { ApiEnvelope, BrickPaymentResult } from "@repo/types";
import { mapMpErrorToSpanish, rejectionMessage } from "@/lib/payment-errors";
import { buildPublicCheckoutPayload } from "@/lib/checkout-payload";

type BrickSelectedPaymentMethod =
  | "credit_card"
  | "debit_card"
  | "prepaid_card"
  | "ticket"
  | "account_money"
  | "wallet_purchase";

interface PaymentBrickProps {
  /** Monto final (items + envío - descuento cupón) */
  amount: number;
  /**
   * Si el padre ya realizó un brick-init previo, pasar el orderId aquí
   * para evitar crear una nueva orden PENDING al remontar el componente.
   */
  existingOrderId?: string | null;
  /** preferenceId de un brick-init previo (hoisted desde el padre) */
  existingPreferenceId?: string | null;
  /**
   * Order from an earlier brick-init that this one replaces because the buyer
   * changed the delivery. The server cancels it so it stops holding stock.
   */
  replacesOrderId?: string | null;
  /** Callback que notifica al padre cuando se completa el brick-init */
  onInit?: (data: { orderId: string; preferenceId: string }) => void;
  /**
   * Avisa al padre si el brick-init está en vuelo, para que bloquee la
   * navegación: irse en ese hueco deja la orden a medio reportar.
   */
  onInitializingChange?: (isInitializing: boolean) => void;
  onSuccess?: (data: { orderId: string; status: string }) => void;
  onError?: (error: Error) => void;
  /** Callback para editar datos de envío desde el review step del Brick */
  onGoToDelivery?: () => void;
}

/** Payload que devuelve el brick en su callback onSubmit */
interface BrickFormData {
  token?: string;
  issuer_id?: string | number;
  payment_method_id: string;
  transaction_amount: number;
  installments?: number;
  payer: {
    email?: string;
    identification?: { type: string; number: string };
  };
}

interface BrickInitialization {
  amount: number;
  payer?: {
    email?: string;
    firstName?: string;
    lastName?: string;
    address?: {
      zipCode?: string;
      federalUnit?: string;
      city?: string;
      streetName?: string;
      streetNumber?: string;
      complement?: string;
    };
  };
}

interface BrickSdkError {
  message?: string;
  cause?: {
    message?: string;
  };
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

type PaymentProps = React.ComponentProps<typeof Payment>;

/** Estático: si cambiara de identidad, el SDK recrearía el Brick. */
const BRICK_CUSTOMIZATION: PaymentProps["customization"] = {
  visual: {
    style: {
      theme: "default",
      customVariables: {
        // The storefront world (globals.css): ink button, label-cream form.
        baseColor: "#1C2A1C",
        textPrimaryColor: "#1C2A1C",
        textSecondaryColor: "#594D3F",
        buttonTextColor: "#FDF6EE",
        borderRadiusMedium: "0.375rem",
        formBackgroundColor: "#FDF6EE",
        outlinePrimaryColor: "#1C2A1C",
      },
    },
    defaultPaymentOption: {
      creditCardForm: true,
    },
    texts: {
      payerFirstName: {
        label: "Nombre",
        placeholder: "Tu nombre",
      },
      payerLastName: {
        label: "Apellido",
        placeholder: "Tu apellido",
      },
      zipCode: {
        label: "Código postal",
        placeholder: "Ej: 1000",
      },
      addressState: {
        label: "Provincia",
      },
      addressCity: {
        label: "Ciudad",
      },
      addressStreet: {
        label: "Calle",
      },
      addressNumber: {
        label: "Altura",
      },
      // reviewConfirm: soportado en runtime pero aún no tipado en el SDK
      reviewConfirm: {
        componentTitle: "Revisá tu compra",
        paymentMethodDetailsTitle: "Medio de pago",
        shippingDetailsTitle: "Datos de entrega",
        summaryItemsTitle: "Productos",
        summaryShippingTitle: "Envío",
        summaryDiscountTitle: "Descuento",
        summaryYouPayTitle: "Total a pagar",
      },
    } as Record<string, unknown>,
  },
  enableReviewStep: true,
  reviewCardsOrder: ["payment_method", "shipping"],
  paymentMethods: {
    creditCard: "all",
    debitCard: "all",
    prepaidCard: "all",
    ticket: "all",
    mercadoPago: "all",
    minInstallments: 1,
    maxInstallments: 12,
  },
};

function splitFullName(fullName: string): {
  firstName?: string;
  lastName?: string;
} {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) {
    return {};
  }

  const [firstName, ...rest] = parts;

  return {
    firstName,
    lastName: rest.length > 0 ? rest.join(" ") : undefined,
  };
}

function normalizeMpErrorMessage(error: unknown): string {
  if (typeof error === "string") {
    return error;
  }

  if (typeof error === "object" && error !== null) {
    const typedError = error as BrickSdkError;
    if (typedError.message) return typedError.message;
    if (typedError.cause?.message) return typedError.cause.message;
  }

  return "Error al inicializar el formulario de pago";
}

/** Cota del brick-init. Ver el comentario del fetch: bloquea la navegación. */
const BRICK_INIT_TIMEOUT_MS = 15_000;

function createCorrelationId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

export function PaymentBrick({
  amount,
  existingOrderId,
  existingPreferenceId,
  replacesOrderId,
  onInit,
  onInitializingChange,
  onSuccess,
  onError,
  onGoToDelivery,
}: PaymentBrickProps) {
  const router = useRouter();
  const { getValues } = useFormContext<CheckoutFormData>();
  const { items, clearCart } = useCartStore();
  const [isProcessing, setIsProcessing] = useState(false);
  const [isBrickReady, setIsBrickReady] = useState(false);
  const currentBinRef = useRef<string | null>(null);
  // Evita doble brick-init bajo React StrictMode / re-mount rápido,
  // que crearía órdenes PENDING duplicadas.
  const brickInitStartedRef = useRef(false);
  const { update } = usePaymentBrick();

  // Estado de inicialización: crea orden + preferencia para habilitar Wallet y Cuotas
  // A brick-init from a previous visit to this step (hoisted to the parent) is
  // restored through the initial state, so the init effect skips the backend.
  const hasExistingInit = Boolean(existingOrderId && existingPreferenceId);
  const [preferenceId, setPreferenceId] = useState<string | null>(
    hasExistingInit ? (existingPreferenceId ?? null) : null,
  );
  const [brickOrderId, setBrickOrderId] = useState<string | null>(
    hasExistingInit ? (existingOrderId ?? null) : null,
  );
  const [isInitializing, setIsInitializing] = useState(!hasExistingInit);
  const [initError, setInitError] = useState<string | null>(null);

  // Espejo del estado hacia el padre. Al desmontar se reporta false para no
  // dejarle el botón "Volver" trabado.
  useEffect(() => {
    onInitializingChange?.(isInitializing);
    return () => onInitializingChange?.(false);
  }, [isInitializing, onInitializingChange]);

  const {
    customerName,
    customerEmail,
    streetName,
    streetNumber,
    floor,
    apartment,
    city,
    shippingProvinceCode,
    zipCode,
    deliveryType,
    shippingCost,
    shippingProvider,
    shippingDeliveryType,
    shippingAgencyCode,
    couponCode,
    couponDiscount,
    customerPhone,
    notes,
  } = getValues();

  const hasAddress = !!(
    streetName ||
    streetNumber ||
    city ||
    zipCode ||
    shippingProvinceCode
  );

  const payerInitialization: BrickInitialization["payer"] = {
    email: customerEmail,
    ...splitFullName(customerName),
    ...(hasAddress
      ? {
          address: {
            zipCode: zipCode || undefined,
            federalUnit: shippingProvinceCode || undefined,
            city: city || undefined,
            streetName: streetName || undefined,
            streetNumber: streetNumber || undefined,
          },
        }
      : {}),
  };

  // Items para el review step — estabilizado con useMemo para evitar loops en useEffect
  const totalItemsAmount = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  );
  const brickItems = useMemo(
    () => ({
      totalItemsAmount,
      itemsList: items.map((item) => ({
        units: item.quantity,
        value: item.price,
        name: item.productName,
        description: item.variantName || undefined,
        imageURL: item.image || undefined,
      })),
    }),
    [items, totalItemsAmount],
  );

  // Envío para el review step (solo si es entrega a domicilio)
  const brickShipping = useMemo(
    () =>
      deliveryType === "shipping" && (streetName || city || zipCode)
        ? {
            costs: shippingCost ?? 0,
            shippingMode: "custom",
            description: shippingProvider || "Envío a domicilio",
            receiverAddress: {
              streetName: streetName || "",
              streetNumber: streetNumber || "",
              zipCode: zipCode || "",
              city: city || "",
              federalUnit: shippingProvinceCode || "",
            },
          }
        : undefined,
    [
      deliveryType,
      streetName,
      streetNumber,
      city,
      zipCode,
      shippingCost,
      shippingProvider,
      shippingProvinceCode,
    ],
  );

  // Descuentos para el review step — también estabilizado con useMemo
  const brickDiscounts = useMemo(
    () =>
      couponDiscount && couponDiscount > 0
        ? {
            totalDiscountsAmount: couponDiscount,
            discountsList: [
              {
                name: couponCode ? `Cupón ${couponCode}` : "Descuento",
                value: couponDiscount,
              },
            ],
          }
        : undefined,
    [couponDiscount, couponCode],
  );

  // Brick-init: crea la orden PENDING + preferencia MP al entrar al paso de pago.
  // El preferenceId habilita "Mercado Pago Wallet" y "Cuotas sin Tarjeta" en el Brick.
  // Si el padre ya tiene una orden inicializada, restauramos el estado local y salimos
  // sin llamar al backend — así evitamos crear órdenes PENDING duplicadas al volver al paso.
  // Montado real: StrictMode (dev) hace mount → cleanup → mount. Si usáramos un flag
  // `cancelled` por efecto, el fetch del primer mount se descartaría y el segundo no
  // reintenta (brickInitStartedRef), dejando el Brick cargando para siempre.
  const isMountedRef = useRef(false);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (hasExistingInit) return;

    // Guard: sin esto, StrictMode (dev) dispara el efecto 2 veces y crea
    // 2 órdenes PENDING antes de que el primer fetch resuelva.
    if (brickInitStartedRef.current) return;
    brickInitStartedRef.current = true;

    const initBrick = async () => {
      try {
        const res = await fetch(`${API_URL}/payments/brick-init`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // Con timeout porque mientras esto está en vuelo el padre bloquea
          // el botón "Volver": sin cota, una request colgada deja al
          // comprador encerrado en el paso de pago.
          signal: AbortSignal.timeout(BRICK_INIT_TIMEOUT_MS),
          body: JSON.stringify({
            ...buildPublicCheckoutPayload(
              getValues(),
              items.map((item) => ({
                variantId: item.variantId,
                quantity: item.quantity,
              })),
            ),
            ...(replacesOrderId ? { replacesOrderId } : {}),
          }),
        });

        if (!res.ok) {
          throw new Error("Error al inicializar el pago");
        }

        const json = await res.json();

        // El hoist va ANTES del guard de desmontaje: la orden ya existe en la
        // base y el stock ya se descontó. Si el comprador volvió atrás
        // mientras esto viajaba, perder el id acá lo obliga a crear otra.
        onInit?.({
          orderId: json.data.orderId,
          preferenceId: json.data.preferenceId,
        });

        if (isMountedRef.current) {
          setPreferenceId(json.data.preferenceId);
          setBrickOrderId(json.data.orderId);
          setIsInitializing(false);
        }
      } catch {
        if (isMountedRef.current) {
          setInitError(
            "No se pudo inicializar el pago. Por favor recargá la página.",
          );
          setIsInitializing(false);
        }
      }
    };

    void initBrick();
    // Solo ejecutar una vez al montar — los valores del form están fijos en este paso
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mantener el monto del Brick montado al día. Mercado Pago solo aplica
  // `amount` en update(): un cambio de descuento recrea el Brick (ver
  // brickInitialization). useMemo en brickDiscounts/brickShipping previene
  // loops de re-render por referencias de objeto nuevas.
  useEffect(() => {
    if (!isBrickReady) return;
    update({
      amount,
      ...(brickDiscounts ? { discounts: brickDiscounts } : {}),
      ...(brickShipping ? { shipping: brickShipping } : {}),
    });
  }, [amount, brickDiscounts, brickShipping, isBrickReady, update]);

  // El SDK recrea el Brick entero cada vez que initialization, customization o
  // un callback cambian de identidad (su efecto depende de ellos) y, al hacerlo,
  // desmonta el controlador global anterior. Con props en línea, cada render del
  // checkout destruía el Brick, y un segundo desmontaje del controlador viejo
  // tiraba "Field 'cardNumber' already unmounted". Se inicializa una vez por
  // preferenceId; monto, descuentos y envío siguen por update() (efecto de arriba).
  const brickInitialization = useMemo<PaymentProps["initialization"]>(
    () => ({
      amount,
      preferenceId: preferenceId ?? undefined,
      payer: payerInitialization,
      items: brickItems,
      ...(brickShipping ? { shipping: brickShipping } : {}),
      ...(brickDiscounts ? { discounts: brickDiscounts } : {}),
    }),
    // Mercado Pago solo deja actualizar el monto: un cupón aplicado o quitado
    // en este paso tiene que recrear el Brick, si no su resumen de revisión
    // muestra un descuento que ya no existe. Lo demás no cambia en este paso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [preferenceId, brickDiscounts],
  );

  // Los callbacks del Brick son estables y leen los handlers vigentes de acá.
  const handlersRef = useRef<{
    handleSubmit: typeof handleSubmit;
    onError: typeof onError;
    onGoToDelivery: typeof onGoToDelivery;
  } | null>(null);

  const brickCallbacks = useMemo(
    () => ({
      onReady: () => setIsBrickReady(true),
      onSubmit: async ({
        selectedPaymentMethod,
        formData,
      }: {
        selectedPaymentMethod: unknown;
        formData: unknown;
      }) => {
        await handlersRef.current?.handleSubmit(
          selectedPaymentMethod as BrickSelectedPaymentMethod,
          formData as BrickFormData,
        );
      },
      onBinChange: (bin: unknown) => {
        const cleanedBin =
          typeof bin === "string" ? bin.replace(/\D/g, "") : "";
        currentBinRef.current =
          cleanedBin.length >= 6 ? cleanedBin.slice(0, 6) : null;
      },
      onError: (error: unknown) => {
        const raw = normalizeMpErrorMessage(error);
        const detail = mapMpErrorToSpanish(raw);
        toast.error("Error en el pago", { description: detail });
        handlersRef.current?.onError?.(new Error(detail));
      },
      onClickEditShippingData: () => handlersRef.current?.onGoToDelivery?.(),
      // El usuario avanzó al review step: scroll al top del Brick.
      onRenderNextStep: () => window.scrollTo({ top: 0, behavior: "smooth" }),
    }),
    [],
  );

  const handleSubmit = async (
    selectedPaymentMethod: BrickSelectedPaymentMethod,
    formData: BrickFormData,
  ) => {
    // wallet_purchase / onboarding_credits: MP redirige al usuario a su cuenta.
    // La orden ya fue creada en brick-init con el preferenceId correcto.
    // El webhook de MP actualizará el estado cuando el usuario pague.
    // El back_url del preference lleva al usuario a /checkout/success con el orderId.
    if (selectedPaymentMethod === "wallet_purchase") {
      return; // El SDK de MP maneja el redirect — solo resolvemos el Promise
    }

    if (isProcessing) return;
    setIsProcessing(true);

    const correlationId = createCorrelationId();
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    try {
      const {
        customerName,
        customerEmail,
        customerPhone,
        deliveryType,
        streetName,
        streetNumber,
        floor,
        apartment,
        city,
        shippingProvinceCode,
        zipCode,
        shippingCost,
        shippingProvider,
        shippingDeliveryType,
        shippingAgencyCode,
        couponCode,
        notes,
      } = getValues();

      const controller = new AbortController();
      // Above the server's worst case (MiCorreo quote ~16 s + Mercado Pago
      // 15 s): aborting first left the buyer guessing whether they were charged.
      timeoutId = setTimeout(() => controller.abort(), 60000);

      const response = await fetch(`${API_URL}/payments/brick`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Correlation-Id": correlationId,
          "X-Checkout-Channel": "payment-brick",
        },
        body: JSON.stringify({
          selectedPaymentMethod,
          // Si brick-init ya creó la orden, la reutilizamos para evitar duplicados
          ...(brickOrderId ? { existingOrderId: brickOrderId } : {}),
          formData: {
            ...formData,
            // Asegurar que transaction_amount coincida con el amount inicializado
            transaction_amount: amount,
            payer: {
              email: formData.payer?.email ?? customerEmail,
              identification: formData.payer?.identification,
            },
            issuer_id:
              formData.issuer_id != null && String(formData.issuer_id) !== "0"
                ? String(formData.issuer_id)
                : undefined,
          },
          customerName,
          customerPhone,
          deliveryType,
          // Dirección estructurada (preferida)
          shippingStreetName: streetName,
          shippingStreetNumber: streetNumber,
          shippingFloor: floor,
          shippingApartment: apartment,
          shippingCity: city,
          shippingProvinceCode,
          shippingZip: zipCode,
          shippingCost: shippingCost ?? 0,
          shippingProvider,
          // D/S + sucursal
          shippingDeliveryType: shippingDeliveryType || undefined,
          shippingAgencyCode: shippingAgencyCode || undefined,
          couponCode: couponCode || undefined,
          notes: notes || undefined,
          orderItems: items.map((item) => ({
            variantId: item.variantId,
            quantity: item.quantity,
          })),
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      const data = (await response
        .json()
        .catch(() => ({}))) as ApiEnvelope<BrickPaymentResult> & {
        message?: string;
        detail?: string;
      };

      if (!response.ok) {
        // El id de correlación sirve para soporte y logs, no para el comprador.
        console.warn(
          `[checkout] pago rechazado (cid ${correlationId}, HTTP ${response.status})`,
          data.detail ?? data.message,
        );
        throw new Error(rejectionMessage(data));
      }

      const result = data.data;

      if (!result) {
        throw new Error("Respuesta inválida del servidor al procesar pago.");
      }

      const mpParam = result.mpPaymentId
        ? `&mpPaymentId=${encodeURIComponent(result.mpPaymentId)}`
        : "";

      if (result.status === "approved") {
        clearCart();
        toast.success("¡Pago aprobado!", {
          description: `Orden #${result.orderId.slice(0, 8).toUpperCase()} confirmada`,
        });
        if (onSuccess) {
          onSuccess({ orderId: result.orderId, status: result.status });
        } else {
          router.push(
            `/checkout/success?orderId=${result.orderId}${mpParam}&cid=${encodeURIComponent(correlationId)}`,
          );
        }
        return;
      }

      // Pago offline o en proceso (Rapipago, etc.)
      if (result.status === "pending" || result.status === "in_process") {
        clearCart();
        const hasTicker = Boolean(result.ticketUrl);
        toast.info(hasTicker ? "Comprobante generado" : "Pago en proceso", {
          description: hasTicker
            ? "Abrí el link para pagar en Rapipago o Pago Fácil"
            : "Te notificaremos cuando se confirme el pago",
        });
        router.push(
          `/checkout/success?orderId=${result.orderId}&status=pending${mpParam}${result.ticketUrl ? `&ticketUrl=${encodeURIComponent(result.ticketUrl)}` : ""}&cid=${encodeURIComponent(correlationId)}`,
        );
        return;
      }

      // Estado inesperado
      throw new Error("El pago no pudo completarse. Intentá de nuevo.");
    } catch (err) {
      const error =
        err instanceof Error
          ? err
          : new Error("Error desconocido al procesar el pago");

      if (error.name === "AbortError") {
        error.message =
          "No pudimos confirmar el pago a tiempo. Antes de volver a intentar, revisá tu email: si el cobro entró, te llega la confirmación.";
      }

      toast.error("Error en el pago", {
        description: mapMpErrorToSpanish(error.message),
      });
      if (onError) onError(error);
    } finally {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      setIsProcessing(false);
    }
  };

  // Después de declarar handleSubmit y antes de cualquier return temprano.
  useEffect(() => {
    handlersRef.current = { handleSubmit, onError, onGoToDelivery };
  });

  if (amount <= 0) {
    return (
      <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
        <p className="text-sm text-amber-800">
          El total debe ser mayor a $0 para continuar.
        </p>
      </div>
    );
  }

  // Error al crear la preferencia (brick-init falló)
  if (initError) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-xl text-center space-y-3">
        <p className="text-sm font-medium text-red-700">{initError}</p>
        <button
          onClick={() => window.location.reload()}
          className="text-sm text-red-600 underline underline-offset-2"
        >
          Recargar página
        </button>
      </div>
    );
  }

  // Fallback: brick-init terminó sin error pero tampoco devolvió preferenceId
  if (!isInitializing && !preferenceId) {
    return (
      <div className="p-6 bg-amber-50 border border-amber-200 rounded-xl text-center space-y-3">
        <p className="text-sm font-medium text-amber-800">
          No se pudo inicializar el formulario de pago. Recargá la página para
          intentar nuevamente.
        </p>
        <button
          onClick={() => window.location.reload()}
          className="text-sm text-amber-700 underline underline-offset-2"
        >
          Recargar página
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-stone-200 relative">
      {/* Overlay de procesamiento */}
      {isProcessing && (
        <div className="absolute inset-0 bg-white/85 flex flex-col items-center justify-center rounded-xl z-10 gap-2">
          <Loader2 className="animate-spin w-6 h-6 text-yerba-600" />
          <span className="text-sm font-medium text-stone-700">
            Procesando pago...
          </span>
        </div>
      )}

      {/* Skeleton mientras carga brick-init o el SDK del Brick */}
      {(isInitializing || !isBrickReady) && (
        <div className="absolute inset-0 bg-white rounded-xl z-10 flex flex-col gap-4 p-6">
          <div className="h-5 w-1/3 bg-stone-100 animate-pulse rounded" />
          <div className="h-12 bg-stone-100 animate-pulse rounded-lg" />
          <div className="h-12 bg-stone-100 animate-pulse rounded-lg" />
          <div className="grid grid-cols-2 gap-3">
            <div className="h-12 bg-stone-100 animate-pulse rounded-lg" />
            <div className="h-12 bg-stone-100 animate-pulse rounded-lg" />
          </div>
          <div className="h-12 bg-stone-100 animate-pulse rounded-lg" />
          <div className="h-12 bg-yerba-100 animate-pulse rounded-lg mt-2" />
        </div>
      )}

      {/* El Brick solo se monta una vez que brick-init devuelve el preferenceId */}
      {!isInitializing && preferenceId && (
        <Payment
          initialization={brickInitialization}
          customization={BRICK_CUSTOMIZATION}
          locale="es-AR"
          onReady={brickCallbacks.onReady}
          onSubmit={brickCallbacks.onSubmit}
          onBinChange={brickCallbacks.onBinChange}
          onError={brickCallbacks.onError}
          onClickEditShippingData={brickCallbacks.onClickEditShippingData}
          onRenderNextStep={brickCallbacks.onRenderNextStep}
        />
      )}
    </div>
  );
}
