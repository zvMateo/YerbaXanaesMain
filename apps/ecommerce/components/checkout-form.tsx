"use client";

import { useState, useEffect, useId, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  checkoutSchemaValidated,
  CheckoutFormData,
} from "@/schemas/checkout-schema";
import { useCartStore } from "@/stores/cart-store";
import { useCheckoutQuote } from "@/hooks/use-checkout-quote";
import { useStoreSettings } from "@/hooks/use-store-settings";
import { formatARS } from "@/lib/format-ars";
import { qualifiesForFreeShipping, shippingSummary } from "@/lib/shipping-label";
import {
  CHECKOUT_STORAGE_KEY,
  CHECKOUT_STEP_KEY,
  cartFingerprint,
  clearCheckoutStorage,
  deliveryFingerprint,
  readCheckoutOrder,
  writeCheckoutOrder,
} from "@/lib/checkout-storage";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import {
  Loader2,
  AlertTriangle,
  Tag,
  Check,
  X,
  FileText,
  ChevronDown,
} from "lucide-react";
import dynamic from "next/dynamic";

import { useFormContext } from "react-hook-form";
import { PersonalInfoStep } from "./checkout-steps/personal-info-step";
import { DeliveryMethodStep } from "./checkout-steps/delivery-method-step";
import { DeliveryDetailsStep } from "./checkout-steps/delivery-details-step";
import { OrderSummary } from "./checkout-steps/order-summary";
import { FIELD_SKIN } from "./checkout-steps/field-classes";
import { PaymentMethodSelector } from "@/components/checkout/payment-method-selector";

const PaymentBrick = dynamic(
  () =>
    import("@/components/checkout/payment-brick").then(
      (mod) => mod.PaymentBrick,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="h-64 w-full bg-canchada-100 animate-pulse rounded-md flex items-center justify-center text-stone-400">
        Cargando formulario de pago...
      </div>
    ),
  },
);

function CouponInput({ total }: { total: number }) {
  const couponInputId = useId();
  const { setValue, watch } = useFormContext<CheckoutFormData>();
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const appliedCode = watch("couponCode");
  const discount = watch("couponDiscount") ?? 0;
  const apply = async () => {
    if (!code.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/coupons/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim(), orderAmount: total }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Cupón inválido");
        return;
      }
      setValue("couponCode", code.trim().toUpperCase());
      setValue("couponDiscount", data.discountAmount);
      setCode("");
    } catch {
      setError("Error al validar el cupón");
    } finally {
      setLoading(false);
    }
  };

  const remove = () => {
    setValue("couponCode", undefined);
    setValue("couponDiscount", 0);
    setError(null);
  };

  if (appliedCode) {
    return (
      <div className="flex items-center justify-between bg-monte-50 border border-monte-200 rounded-md px-4 py-1">
        <div className="flex items-center gap-2">
          <Tag className="h-4 w-4 text-yerba-600" />
          <span className="text-sm font-semibold text-yerba-700 font-mono">
            {appliedCode}
          </span>
          <span className="text-sm text-yerba-800">
            — {formatARS(discount)} de descuento
          </span>
        </div>
        <button
          type="button"
          onClick={remove}
          aria-label={`Quitar cupón ${appliedCode}`}
          className="inline-flex min-h-11 min-w-11 items-center justify-center text-shadow/70 hover:text-red-700 transition-colors"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <label htmlFor={couponInputId} className="sr-only">
            Código de cupón
          </label>
          <Tag className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-shadow/70" aria-hidden="true" />
          <input
            id={couponInputId}
            type="text"
            value={code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              setError(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && apply()}
            placeholder="¿Tenés un cupón?"
            className={`w-full min-h-11 pl-9 pr-4 py-2.5 rounded-md text-base ${FIELD_SKIN}`}
          />
        </div>
        <button
          type="button"
          onClick={apply}
          disabled={loading || !code.trim()}
          className="inline-flex min-h-11 items-center gap-1.5 px-4 py-2.5 bg-ink text-label rounded-md text-sm font-bold hover:bg-monte-800 disabled:opacity-50 transition-colors"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Check className="h-4 w-4" />
          )}
          Aplicar
        </button>
      </div>
      {error && <p className="text-red-600 text-xs mt-1.5 ml-1">{error}</p>}
    </div>
  );
}

/**
 * Nota y cupón, plegados: en el teléfono quedaban antes del pago y había que
 * pasarlos para llegar al Brick. Van antes del medio de pago porque el cupón
 * cambia el total. `<details>` deja todo montado, así que lo escrito no se
 * pierde al plegar; arranca abierto si ya hay una nota o un cupón cargados.
 */
function OrderExtras({ total, isPickup }: { total: number; isPickup: boolean }) {
  const notesId = useId();
  const { register, getValues } = useFormContext<CheckoutFormData>();
  const [open, setOpen] = useState(() =>
    Boolean(getValues("notes")?.trim() || getValues("couponCode")),
  );

  return (
    <details
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="group border-b border-stone-200"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-yerba-800 [&::-webkit-details-marker]:hidden">
        Agregar nota o cupón
        <ChevronDown
          className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </summary>
      <div className="space-y-4 pt-2 pb-5">
        <div>
          <label
            htmlFor={notesId}
            className="flex items-center gap-2 text-sm font-medium text-stone-700 mb-2"
          >
            <FileText className="h-4 w-4 text-stone-500" aria-hidden="true" />
            <span>Notas adicionales (opcional)</span>
          </label>
          <textarea
            id={notesId}
            {...register("notes")}
            rows={2}
            // Timbre y portería no aplican a quien retira en el local.
            placeholder={
              isPickup
                ? "¿Alguna instrucción especial? Ej: Lo retira otra persona, es para regalo…"
                : "¿Alguna instrucción especial? Ej: Tocar timbre, dejar en portería…"
            }
            className={`w-full min-h-11 px-3 py-2 text-base rounded-lg resize-none ${FIELD_SKIN}`}
          />
        </div>
        <CouponInput total={total} />
      </div>
    </details>
  );
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

// Steps del nuevo flow de 4 pasos.
// El step "details" se saltea cuando deliveryType === "pickup".
const steps = [
  { id: "personal", label: "Tus datos", number: 1 },
  { id: "method", label: "Entrega", number: 2 },
  { id: "details", label: "Datos de envío", number: 3 },
  { id: "payment", label: "Pago", number: 4 },
];

// Número que muestra el indicador en el paso donde se cotiza el envío.
const QUOTE_STEP_NUMBER =
  steps.find((step) => step.id === "details")?.number ?? 3;

/** Subtotal, envío y total de los pasos previos al pago. */
function StepTotals({
  subtotal,
  shippingLabel,
  couponDiscount,
  total,
  className,
}: {
  subtotal: number;
  shippingLabel: string;
  couponDiscount: number;
  total: number | null;
  className: string;
}) {
  return (
    <div className={`bg-canchada-100 rounded-md space-y-2 text-sm ${className}`}>
      <div className="flex justify-between gap-4 text-stone-600">
        <span>Subtotal</span>
        <span>{formatARS(subtotal)}</span>
      </div>
      <div className="flex justify-between gap-4 text-stone-600">
        <span>Envío</span>
        <span className="text-right">{shippingLabel}</span>
      </div>
      {couponDiscount > 0 && (
        <div className="flex justify-between gap-4 text-green-700">
          <span>Descuento</span>
          <span>−{formatARS(couponDiscount)}</span>
        </div>
      )}
      <div className="flex justify-between gap-4 font-bold text-lg pt-2 border-t border-stone-200">
        <span>Total</span>
        {total !== null ? (
          <span>{formatARS(total)}</span>
        ) : (
          <span className="text-stone-400 font-normal text-base">
            Calculando…
          </span>
        )}
      </div>
    </div>
  );
}

export function CheckoutForm() {
  const [currentStep, setCurrentStep] = useState(0);
  // El paso se guarda cada vez que cambia. Antes solo se guardaba junto con
  // los datos del formulario, así que un salto sin cambios en el formulario
  // (pasarse a retiro desde el paso 3) se perdía al recargar.
  const stepRef = useRef(0);
  const goToStep = (step: number) => {
    stepRef.current = step;
    setCurrentStep(step);
    try {
      localStorage.setItem(CHECKOUT_STEP_KEY, step.toString());
    } catch {
      // Error no crítico — continúa sin persistir
    }
  };
  const [isValidatingStock, setIsValidatingStock] = useState(false);
  // El Brick avisa mientras crea la orden. Volver atrás en ese hueco dispara
  // un segundo brick-init cuando el comprador vuelve a entrar.
  const [isBrickInitializing, setIsBrickInitializing] = useState(false);
  const [stockErrors, setStockErrors] = useState<
    Array<{ product: string; message: string }>
  >([]);
  // Hoist brick state so PaymentBrick doesn't re-init on every remount (step nav)
  const [brickOrderId, setBrickOrderId] = useState<string | null>(null);
  // Entrega con la que se creó brickOrderId (ver activeOrderId más abajo).
  const [brickDeliveryKey, setBrickDeliveryKey] = useState<string | null>(null);
  const [brickPreferenceId, setBrickPreferenceId] = useState<string | null>(
    null,
  );

  const { items, clearCart } = useCartStore();
  const router = useRouter();

  // Identidad del carrito actual, para no reusar una orden de otro carrito.
  const cartKey = useMemo(() => cartFingerprint(items), [items]);
  const orderRestoredRef = useRef(false);

  const total = useMemo(() => {
    return items.reduce((sum, item) => {
      const price = Number(item.price);
      const qty = Number(item.quantity);
      if (isNaN(price) || isNaN(qty)) return sum;
      return sum + price * qty;
    }, 0);
  }, [items]);

  const methods = useForm<CheckoutFormData>({
    resolver: zodResolver(checkoutSchemaValidated),
    mode: "onChange",
    defaultValues: {
      deliveryType: "shipping",
      paymentMethod: "mercadopago",
      shippingCost: 0,
      shippingProvider: "pickup",
      shippingProvinceCode: "",
    },
  });

  const { trigger, watch, reset, getValues, setValue } = methods;

  // Cotización autoritativa. El server decide envío, descuento y total; acá
  // solo se muestran. Los campos vacíos van como undefined porque el DTO
  // valida formato en cuanto vienen presentes.
  const watchedDeliveryType = watch("deliveryType");
  const watchedShippingDeliveryType = watch("shippingDeliveryType");
  const watchedZip = watch("zipCode");
  const watchedShippingProductName = watch("shippingProductName");
  const watchedCouponCode = watch("couponCode");
  const deliveryKey = deliveryFingerprint(
    watch([
      // The order belongs to this email (the server checks it on payment).
      "customerEmail",
      "deliveryType",
      "shippingDeliveryType",
      "zipCode",
      "shippingAgencyCode",
      "streetName",
      "streetNumber",
      "floor",
      "apartment",
      "city",
      "shippingProvinceCode",
    ]),
  );
  // La orden de brick-init congela dirección y costo de envío. Si el comprador
  // volvió y cambió la entrega, esa orden ya no coincide: el pago se rechazaba
  // con "Recargá la página" y recargar traía la misma orden. Sin coincidencia
  // no se reusa y brick-init crea una nueva; la vieja vence sola.
  // A record saved before this check existed has no key: trust it rather than
  // cancel an order that may be about to be paid.
  const activeOrderId =
    brickOrderId && (brickDeliveryKey === null || brickDeliveryKey === deliveryKey)
      ? brickOrderId
      : null;
  const activePreferenceId = activeOrderId ? brickPreferenceId : null;

  const quote = useCheckoutQuote(
    items.length > 0
      ? {
          orderItems: items.map((item) => ({
            variantId: item.variantId,
            quantity: item.quantity,
          })),
          deliveryType:
            watchedDeliveryType === "pickup" ? "pickup" : "shipping",
          shippingDeliveryType:
            watchedShippingDeliveryType === "D" ||
            watchedShippingDeliveryType === "S"
              ? watchedShippingDeliveryType
              : undefined,
          // Solo un CP completo: mandar "5" mientras el comprador tipea da
          // 400 y dispara una cotización por tecla.
          shippingZip: /^\d{4,8}$/.test(watchedZip ?? "")
            ? watchedZip
            : undefined,
          shippingProductName: watchedShippingProductName || undefined,
          couponCode: watchedCouponCode || undefined,
        }
      : null,
  );
  // Umbral de envío gratis de la tienda: solo decide el resumen mientras la
  // cotización no llegó. Después manda lo que cotizó el server.
  const { data: storeSettings } = useStoreSettings();
  // Envío gratis: decide la cotización del server; la regla del cliente solo
  // cubre mientras la cotización no llegó (un precio viejo en el carrito no
  // puede prometer un envío sin cargo que después se cobra).
  const freeShipping = quote.data
    ? quote.data.freeShippingApplied
    : qualifiesForFreeShipping(total, storeSettings?.freeShippingThreshold);

  // El cupón lo valida el server dentro de la cotización. Si lo rechaza, se
  // avisa y se limpia, en vez de dejar un descuento fantasma en pantalla que
  // después hace fallar el cobro.
  const quotedCouponError = quote.data?.couponError ?? null;
  useEffect(() => {
    if (!quotedCouponError) return;
    toast.error("Cupón rechazado", { description: quotedCouponError });
    setValue("couponCode", undefined);
    setValue("couponDiscount", 0);
  }, [quotedCouponError, setValue]);

  // Restaurar datos del localStorage
  useEffect(() => {
    try {
      const savedData = localStorage.getItem(CHECKOUT_STORAGE_KEY);
      const savedStep = localStorage.getItem(CHECKOUT_STEP_KEY);
      if (savedData) {
        const parsed = JSON.parse(savedData) as Partial<CheckoutFormData>;
        const restoredMethod = parsed.paymentMethod;
        const allowed = new Set<CheckoutFormData["paymentMethod"]>([
          "mercadopago",
          "transfer",
          "cash",
        ]);
        const paymentMethod: CheckoutFormData["paymentMethod"] =
          restoredMethod && allowed.has(restoredMethod)
            ? restoredMethod
            : "mercadopago";
        const deliveryType = parsed.deliveryType === "pickup" ? "pickup" : "shipping";
        reset({
          ...parsed,
          deliveryType,
          paymentMethod:
            paymentMethod === "cash" && deliveryType !== "pickup"
              ? "mercadopago"
              : paymentMethod,
        });
      }
      if (savedStep) {
        let step = parseInt(savedStep, 10);
        // Los datos de envío no existen para quien retira: ir al pago.
        if (step === 2 && savedData?.includes('"deliveryType":"pickup"')) step = 3;
        if (step >= 0 && step < steps.length) {
          stepRef.current = step;
          setCurrentStep(step);
        }
      }
    } catch {
      // Error no crítico — continúa sin datos guardados
    }
  }, [reset]);

  // Restaurar la orden PENDING ya creada. Es lo que evita que un F5 en el paso
  // de pago cree una segunda orden y descuente el stock otra vez. Se intenta
  // una sola vez, y recién cuando el carrito hidrató: sin ítems la huella no
  // coincide con ninguna y descartaría una orden buena.
  useEffect(() => {
    if (orderRestoredRef.current || items.length === 0) return;
    orderRestoredRef.current = true;

    const saved = readCheckoutOrder(cartKey);
    if (!saved) return;
    setBrickOrderId(saved.orderId);
    setBrickPreferenceId(saved.preferenceId);
    setBrickDeliveryKey(saved.deliveryFingerprint ?? null);
  }, [items.length, cartKey]);

  // Persistir datos en localStorage
  useEffect(() => {
    const subscription = watch((data) => {
      try {
        localStorage.setItem(CHECKOUT_STORAGE_KEY, JSON.stringify(data));
        localStorage.setItem(CHECKOUT_STEP_KEY, stepRef.current.toString());
      } catch {
        // Error no crítico — continúa sin persistir
      }
    });
    return () => subscription.unsubscribe();
  }, [watch]);

  // Watches usados para lógica de navegación
  const deliveryType = watch("deliveryType");
  const isPickup = deliveryType === "pickup";

  const handleNext = async () => {
    let isStepValid = false;
    switch (currentStep) {
      case 0: // Datos personales
        isStepValid = await trigger([
          "customerName",
          "customerEmail",
          "customerPhone",
        ]);
        break;

      case 1: // Método de entrega
        isStepValid = await trigger(["deliveryType"]);
        // Si eligió envío, verificar también que haya elegido D o S
        if (isStepValid && getValues().deliveryType === "shipping") {
          const sdt = getValues().shippingDeliveryType;
          if (sdt !== "D" && sdt !== "S") {
            toast.error("Falta elegir el tipo de envío", {
              description:
                "Seleccioná Envío a domicilio o Retiro en sucursal.",
            });
            return;
          }
        }
        break;

      case 2: {
        // Datos del envío — depende de D o S
        const sdt = getValues().shippingDeliveryType;
        if (sdt === "D") {
          isStepValid = await trigger([
            "streetName",
            "streetNumber",
            "city",
            "zipCode",
            "shippingProvinceCode",
          ]);
        } else if (sdt === "S") {
          isStepValid = await trigger([
            "zipCode",
            "shippingProvinceCode",
            "shippingAgencyCode",
          ]);
        }
        // Con envío gratis no hace falta tarifa: el server no cobra envío y
        // MiCorreo se importa siempre como Clásico (shipping.service.ts).
        if (isStepValid && !freeShipping) {
          const d = getValues();
          if (
            (d.shippingCost ?? 0) <= 0 ||
            d.shippingProvider !== "correo_argentino"
          ) {
            toast.error("Falta cotizar el envío", {
              description:
                "Elegí una tarifa para tu código postal o volvé y elegí retiro en local.",
            });
            return;
          }
        }
        break;
      }

      case 3: // Pago — validamos stock antes de mostrar el brick
        isStepValid = await validateStockBeforeSubmit();
        break;
    }

    if (!isStepValid) return;

    // Skip de step 2 cuando es pickup: de step 1 (Método) → step 3 (Pago) directo
    if (currentStep === 1 && isPickup) {
      goToStep(3);
      setStockErrors([]);
      return;
    }

    if (currentStep < steps.length - 1) {
      goToStep(currentStep + 1);
      setStockErrors([]);
    }
  };

  const handleBack = () => {
    if (currentStep === 0) return;
    // Volver de step 3 (Pago) → step 1 (Método) directo cuando es pickup
    if (currentStep === 3 && isPickup) {
      goToStep(1);
      setStockErrors([]);
      return;
    }
    goToStep(currentStep - 1);
    setStockErrors([]);
  };

  const validateStockBeforeSubmit = async (): Promise<boolean> => {
    setIsValidatingStock(true);
    setStockErrors([]);
    try {
      const response = await fetch(`${API_URL}/orders/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: items.map((item) => ({
            variantId: item.variantId,
            quantity: item.quantity,
          })),
        }),
      });
      if (!response.ok) throw new Error("Error al validar stock");
      const validation = await response.json();
      if (!validation.valid) {
        setStockErrors(validation.errors);
        toast.error("Stock insuficiente", {
          description: "Algunos productos no tienen el stock necesario",
        });
        return false;
      }
      return true;
    } catch {
      toast.error("No pudimos validar stock", {
        description:
          "Intentá de nuevo en unos segundos. No continuamos para evitar sobreventa.",
      });
      return false;
    } finally {
      setIsValidatingStock(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="text-center py-12">
        <h2 className="text-xl font-semibold text-ink mb-2">
          Tu carrito está vacío
        </h2>
        <button
          onClick={() => router.push("/productos")}
          className="bg-ink text-label font-bold min-h-11 px-6 py-3 rounded-md mt-4"
        >
          Ver Productos
        </button>
      </div>
    );
  }

  const selectedPaymentMethod = watch("paymentMethod");
  // Envío, descuento y total salen de la cotización del server. El formulario
  // ya no suma nada: sumar acá y cobrar allá era lo que hacía que el Brick
  // rechazara el pago por diferencia de centavos.
  const couponDiscount = quote.data?.couponDiscount ?? 0;
  const brickAmount = quote.data?.total ?? 0;
  // Solo para mostrar en los pasos previos al pago: no toca lo que se cobra.
  const summary = shippingSummary({
    deliveryType: isPickup ? "pickup" : "shipping",
    cartSubtotal: total,
    freeShippingThreshold: storeSettings?.freeShippingThreshold,
    quote: quote.data,
    quoteStep: QUOTE_STEP_NUMBER,
    onQuoteStep: currentStep === QUOTE_STEP_NUMBER - 1,
  });
  const stepTotalsProps = {
    subtotal: total,
    shippingLabel: summary.label,
    couponDiscount,
    total: summary.total,
  };

  // Label del botón Continuar — cambia cuando es pickup en step 1
  const continueLabel =
    currentStep === 1 && isPickup ? "Continuar al pago" : "Continuar";

  // En step 4 (Pago) usamos un container más ancho en desktop para que el
  // layout de 2 columnas (form + resumen sticky) tenga aire suficiente.
  const containerMaxW =
    currentStep === 3 ? "max-w-4xl lg:max-w-6xl" : "max-w-4xl";

  return (
    <FormProvider {...methods}>
      <div className={`${containerMaxW} mx-auto transition-[max-width] duration-300`}>
        {/* Errores de stock */}
        {stockErrors.length > 0 && (
          <div className="mb-6 bg-red-50 p-4 rounded-md border border-red-200">
            <div className="flex gap-3">
              <AlertTriangle className="text-red-600 w-5 h-5 shrink-0" />
              <div>
                <h3 className="font-semibold text-red-900">
                  Stock insuficiente
                </h3>
                {stockErrors.map((e, i) => (
                  <p key={i} className="text-sm text-red-700">
                    • {e.product}
                  </p>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Indicador de pasos.
            Cuando es pickup, el step "details" se ve muted con guión
            en lugar de número y label tachado.
        */}
        <div className="mb-8 grid grid-cols-4 gap-1 sm:flex sm:justify-between">
          {steps.map((step, index) => {
            const isSkipped = step.id === "details" && isPickup;
            const isCompleted = !isSkipped && index < currentStep;
            const isActive = !isSkipped && index === currentStep;

            return (
              <div
                key={step.id}
                className="flex flex-col items-center"
                title={
                  isSkipped ? "Saltado: elegiste retiro en local" : undefined
                }
              >
                <div
                  className={`h-10 w-10 sm:h-11 sm:w-11 rounded-full flex items-center justify-center font-bold transition-colors ${
                    isSkipped
                      ? "bg-transparent text-stone-600 border border-dashed border-stone-400"
                      : isActive
                        ? "bg-ink text-label"
                        : isCompleted
                          ? "bg-monte-600 text-label"
                          : "border border-ink/30 bg-label text-stone-700"
                  }`}
                >
                  {isSkipped ? (
                    "—"
                  ) : isCompleted ? (
                    <Check className="h-5 w-5" aria-label="Completado" />
                  ) : (
                    step.number
                  )}
                </div>
                <span
                  className={`mt-2 max-w-full truncate text-[11px] sm:text-xs ${
                    isSkipped
                      ? "text-stone-600 line-through decoration-stone-400"
                      : "text-stone-700"
                  }`}
                >
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>

        <div className="relative bg-label rounded-md shadow-[0_18px_38px_-22px_rgba(28,42,28,0.5)] p-4 pt-9 sm:p-6 sm:pt-11 overflow-x-clip">
          <span aria-hidden="true" className="greca absolute inset-x-0 top-0 h-4 text-ink" />
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStep}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.3 }}
            >
              {currentStep === 0 && <PersonalInfoStep />}
              {currentStep === 1 && <DeliveryMethodStep />}
              {currentStep === 2 && (
                <DeliveryDetailsStep
                  freeShipping={freeShipping}
                  // Mismo salto que hace handleNext para quien eligió retiro en el paso 2.
                  onSwitchToPickup={() => {
                    goToStep(3);
                    setStockErrors([]);
                  }}
                />
              )}
              {/* Sin cotización no se cobra: el Brick arrancaría con monto 0
                  y Mercado Pago rechazaría el pago. */}
              {currentStep === 3 && !quote.data && (
                <div className="py-12 text-center">
                  {quote.isError ? (
                    <div className="space-y-3">
                      <AlertTriangle className="mx-auto h-6 w-6 text-red-600" />
                      <p className="text-sm text-stone-700">
                        No pudimos calcular el total de tu pedido.
                      </p>
                      <button
                        type="button"
                        onClick={() => void quote.refetch()}
                        className="inline-flex min-h-11 items-center justify-center px-6 py-3 bg-ink text-label rounded-md font-bold hover:bg-monte-800"
                      >
                        Reintentar
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-center gap-2 text-stone-500">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Calculando el total…
                    </div>
                  )}
                </div>
              )}

              {currentStep === 3 && quote.data && (
                <div className="lg:grid lg:grid-cols-3 lg:gap-6">
                  {/* MOBILE: resumen colapsable arriba (hidden en lg+) */}
                  <div className="lg:hidden mb-6">
                    <OrderSummary
                      items={items}
                      quote={quote.data}
                      collapsible
                    />
                  </div>

                  {/* COLUMNA IZQUIERDA: nota y cupón plegados + medio de pago + brick (2/3 en desktop) */}
                  <div className="lg:col-span-2 space-y-6">
                    <OrderExtras
                      total={quote.data.itemsSubtotal}
                      isPickup={isPickup}
                    />

                    <PaymentMethodSelector
                      amount={brickAmount}
                      isPickup={isPickup}
                      existingOrderId={activeOrderId}
                      onOfflineSuccess={({ orderId, method }) => {
                        clearCheckoutStorage();
                        clearCart();
                        router.push(
                          `/checkout/success?orderId=${orderId}&method=${method}`,
                        );
                      }}
                    />

                    {/* Payment Brick: Mercado Pago — protagonista visual */}
                    {selectedPaymentMethod === "mercadopago" && (
                      <div>
                        <h3 className="text-base font-semibold text-ink mb-3">
                          Completá tu pago
                        </h3>
                        <PaymentBrick
                          amount={brickAmount}
                          existingOrderId={activeOrderId}
                          existingPreferenceId={activePreferenceId}
                          replacesOrderId={activeOrderId ? null : brickOrderId}
                          onInit={({ orderId, preferenceId }) => {
                            setBrickOrderId(orderId);
                            setBrickPreferenceId(preferenceId);
                            setBrickDeliveryKey(deliveryKey);
                            // Se persiste acá y no en un efecto para congelar
                            // el carrito exacto que originó esta orden.
                            writeCheckoutOrder({
                              orderId,
                              preferenceId,
                              cartFingerprint: cartKey,
                              deliveryFingerprint: deliveryKey,
                              savedAt: Date.now(),
                            });
                          }}
                          onInitializingChange={setIsBrickInitializing}
                          onGoToDelivery={() => {
                            // Si es pickup volvemos al método; si no al detalle
                            goToStep(isPickup ? 1 : 2);
                          }}
                          onSuccess={({ orderId }) => {
                            clearCheckoutStorage();
                            clearCart();
                            router.push(`/checkout/success?orderId=${orderId}`);
                          }}
                          // PaymentBrick ya muestra el error: otro toast acá lo duplicaba.
                        />
                      </div>
                    )}
                  </div>

                  {/* COLUMNA DERECHA: resumen completo sticky (solo desktop, 1/3) */}
                  <div className="hidden lg:block">
                    <div className="sticky top-6">
                      <OrderSummary items={items} quote={quote.data} />
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {/* MOBILE: el total queda pegado al botón Continuar. Abajo de la
              card quedaba fuera de pantalla. */}
          {currentStep < 3 && (
            <StepTotals {...stepTotalsProps} className="mt-6 p-4 sm:hidden" />
          )}

          {/* Botones de navegación */}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between mt-8 pt-6 border-t border-stone-200">
            <button
              onClick={handleBack}
              disabled={
                currentStep === 0 || isValidatingStock || isBrickInitializing
              }
              className="inline-flex min-h-11 items-center justify-center px-6 py-3 text-shadow/70 disabled:opacity-50"
            >
              {currentStep === 0 ? "Cancelar" : "Volver"}
            </button>

            {currentStep < steps.length - 1 ? (
              <button
                onClick={handleNext}
                disabled={isValidatingStock || quote.isFetching}
                className="inline-flex min-h-11 items-center justify-center gap-2 px-8 py-3 bg-ink text-label rounded-md font-bold hover:bg-monte-800 disabled:opacity-50"
              >
                {isValidatingStock || quote.isFetching ? (
                  <>
                    <Loader2 className="animate-spin w-5 h-5" />
                    {isValidatingStock ? "Validando..." : "Calculando..."}
                  </>
                ) : (
                  continueLabel
                )}
              </button>
            ) : null}
          </div>
        </div>

        {/* Resumen del total en steps 0/1/2 (desktop; en mobile va arriba de
            los botones). En el step 3 (Pago) se omite porque el OrderSummary
            ya muestra el total. */}
        {currentStep < 3 && (
          <StepTotals
            {...stepTotalsProps}
            className="mt-8 p-6 hidden sm:block"
          />
        )}
      </div>
    </FormProvider>
  );
}
