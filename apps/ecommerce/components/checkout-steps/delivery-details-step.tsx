"use client";

import { useFormContext, useWatch } from "react-hook-form";
import {
  CheckoutFormData,
  PROVINCES,
} from "@/schemas/checkout-schema";
import {
  MapPin,
  Home,
  Building,
  Loader2,
  CheckCircle2,
  AlertCircle,
  MessageCircle,
  Building2,
  Search,
  Store,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useState, useEffect, useCallback, useMemo, useId } from "react";
import { useCartStore } from "@/stores/cart-store";
import { brand, shippingWhatsappUrl } from "@/lib/brand";
import { formatARS } from "@/lib/format-ars";
import { useStoreSettings } from "@/hooks/use-store-settings";
import { clearShippingForPickup } from "./delivery-method-step";

// ============================================================
// TIPOS
// ============================================================

interface ShippingRate {
  deliveredType: "D" | "S";
  productName: string;
  price: number;
  deliveryTimeMin: string;
  deliveryTimeMax: string;
  label: string;
}

interface ShippingRatesResponse {
  rates: ShippingRate[];
  source: "correo_argentino";
  packageWeightGrams: number;
}

interface Agency {
  code: string;
  name: string;
  address: string;
  city: string;
  postalCode: string;
}

const MANUAL_SHIPPING_WHATSAPP_URL = shippingWhatsappUrl();

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");

// Mismo anillo de foco que las tarjetas-radio del paso 2 (input sr-only).
const RADIO_ROW_FOCUS =
  "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-shadow";
const ACTION_FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-shadow";

/** Ata el campo a su mensaje de error para los lectores de pantalla. */
function errorProps(fieldId: string, hasError: boolean) {
  return hasError
    ? { "aria-invalid": true, "aria-describedby": `${fieldId}-error` }
    : {};
}

/**
 * Salidas cuando Correo no cotiza o no lista sucursales: coordinar por WhatsApp
 * o, si el checkout lo permite, pasarse a retiro en local sin salir del paso.
 */
function ShippingFallbackActions({
  onSwitchToPickup,
}: {
  onSwitchToPickup?: () => void;
}) {
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <a
          href={MANUAL_SHIPPING_WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex min-h-11 items-center gap-2 rounded-full bg-palm px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-palm/90 ${ACTION_FOCUS}`}
        >
          <MessageCircle className="h-4 w-4" />
          Cotizar envío por WhatsApp
        </a>
        {onSwitchToPickup && (
          <button
            type="button"
            onClick={onSwitchToPickup}
            className={`inline-flex min-h-11 items-center gap-2 rounded-full border border-palm bg-card px-4 py-2 text-sm font-semibold text-shadow transition-colors hover:bg-cream ${ACTION_FOCUS}`}
          >
            <Store className="h-4 w-4" />
            Cambiar a retiro en local
          </button>
        )}
      </div>
      {onSwitchToPickup && (
        <p className="text-xs">
          Sin costo de envío: lo retirás en {brand.locationLabel}.
        </p>
      )}
    </>
  );
}

/**
 * Paso 3 del checkout — datos del envío.
 *
 * Renderiza un form distinto según `shippingDeliveryType` (D o S) seleccionado
 * en el paso anterior:
 * - D: calle, altura, piso, depto, ciudad, CP, provincia + tarifas filtradas a D
 * - S: provincia + CP + selector de sucursal + tarifas filtradas a S
 *
 * Si el cliente eligió pickup en el paso anterior, este paso se saltea desde
 * checkout-form (no se monta este componente).
 *
 * `onSwitchToPickup`: si checkout-form lo pasa, cuando Correo falla se ofrece
 * pasarse a retiro acá mismo. El paso deja el formulario igual que elegir
 * retiro en el paso 2; checkout-form solo tiene que navegar al pago.
 */
export function DeliveryDetailsStep({
  freeShipping = false,
  onSwitchToPickup,
}: {
  /** Decidido por checkout-form con la cotización del server. */
  freeShipping?: boolean;
  onSwitchToPickup?: () => void;
} = {}) {
  const {
    register,
    formState: { errors },
    setValue,
    getValues,
    control,
  } = useFormContext<CheckoutFormData>();

  const uid = useId();
  const streetId = `${uid}-street`;
  const streetNumberId = `${uid}-street-number`;
  const floorId = `${uid}-floor`;
  const apartmentId = `${uid}-apartment`;
  const cityId = `${uid}-city`;
  const zipId = `${uid}-zip`;
  const provinceId = `${uid}-province`;
  const agencySearchId = `${uid}-agency-search`;
  const agencyGroupLabelId = `${uid}-agency-label`;
  const agencyErrorId = `${uid}-agency-error`;
  const ratesLabelId = `${uid}-rates-label`;

  const { items } = useCartStore();
  // Con envío gratis no se elige tarifa: el server no cobra el envío y MiCorreo
  // se importa siempre como Clásico, así que la tarifa no cambia nada.
  const { data: storeSettings } = useStoreSettings();
  const freeShippingThreshold = storeSettings?.freeShippingThreshold;
  const deliveryType = useWatch({ control, name: "deliveryType" });
  const zipCode = useWatch({ control, name: "zipCode" });
  const provinceCode = useWatch({ control, name: "shippingProvinceCode" });
  const shippingDeliveryType = useWatch({
    control,
    name: "shippingDeliveryType",
  });
  const selectedAgencyCode = useWatch({ control, name: "shippingAgencyCode" });
  const selectedProductName = useWatch({
    control,
    name: "shippingProductName",
  });

  const [rates, setRates] = useState<ShippingRate[]>([]);
  const [ratesLoading, setRatesLoading] = useState(false);
  const [ratesError, setRatesError] = useState<string | null>(null);

  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [agenciesLoading, setAgenciesLoading] = useState(false);
  const [agenciesError, setAgenciesError] = useState<string | null>(null);
  // Filtro de búsqueda local — el endpoint /agencies solo filtra por provincia,
  // así que damos un input que filtra el array en cliente por name/city/code.
  const [agencyFilter, setAgencyFilter] = useState("");

  // Al pasarse a retiro desde acá, el paso sigue en pantalla mientras se anima
  // la salida: seguir mostrando el formulario que el comprador estaba viendo.
  const [shownDeliveryType, setShownDeliveryType] =
    useState(shippingDeliveryType);
  if (shippingDeliveryType && shippingDeliveryType !== shownDeliveryType) {
    setShownDeliveryType(shippingDeliveryType);
  }
  const isDomicilio = shownDeliveryType === "D";
  const isSucursal = shownDeliveryType === "S";

  // Filtrar rates al tipo elegido — la API devuelve D + S juntas pero solo
  // mostramos las del tipo correspondiente al paso actual.
  const filteredRates = useMemo(
    () => rates.filter((r) => r.deliveredType === shippingDeliveryType),
    [rates, shippingDeliveryType],
  );

  // Filtrar sucursales por texto (name / city / code / address). Case-insensitive
  // y normalizado para que tildes no afecten el match (ej. "cordoba" matchea
  // "Córdoba"). Usamos ̀-ͯ para borrar diacríticos combinatorios.
  const filteredAgencies = useMemo(() => {
    if (!agencyFilter.trim()) return agencies;
    const normalize = (s: string) =>
      s
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "");
    const q = normalize(agencyFilter.trim());
    return agencies.filter((a) => {
      return (
        normalize(a.name).includes(q) ||
        normalize(a.city).includes(q) ||
        normalize(a.code).includes(q) ||
        normalize(a.address).includes(q)
      );
    });
  }, [agencies, agencyFilter]);

  // Helper: aplicar la tarifa elegida al form
  const applyRate = useCallback(
    (rate: ShippingRate) => {
      setValue("shippingCost", rate.price);
      setValue("shippingProvider", "correo_argentino");
      setValue("shippingProductName", rate.productName);
    },
    [setValue],
  );

  // Cotizar envío cuando el CP tiene 4+ dígitos
  const fetchRates = useCallback(
    async (zip: string) => {
      if (!zip || zip.length < 4) return;
      if (items.length === 0) return;

      setRatesLoading(true);
      setRatesError(null);

      try {
        const response = await fetch(`${API_URL}/shipping/rates`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            postalCodeDestination: zip,
            items: items.map((item) => ({
              variantId: item.variantId,
              quantity: item.quantity,
            })),
          }),
        });

        if (!response.ok) throw new Error("Error al cotizar envío");

        const data: ShippingRatesResponse = await response.json();
        // Se pasó a retiro mientras se cotizaba: la respuesta ya no aplica.
        if (getValues("deliveryType") === "pickup") return;
        setRates(data.rates);

        // Auto-seleccionar la primera tarifa que coincida con el tipo elegido
        const firstMatching = data.rates.find(
          (r) => r.deliveredType === shippingDeliveryType,
        );
        if (firstMatching) {
          applyRate(firstMatching);
        } else {
          setValue("shippingCost", 0);
          setValue("shippingProvider", "manual_quote_required");
          setValue("shippingProductName", "");
          setRatesError(
            "No hay opciones disponibles para este tipo de envío. Coordiná la cotización manual por WhatsApp.",
          );
        }
      } catch {
        if (getValues("deliveryType") === "pickup") return;
        setRatesError(
          "No pudimos cotizar automáticamente el envío. Coordiná la cotización manual por WhatsApp.",
        );
        setRates([]);
        setValue("shippingCost", 0);
        setValue("shippingProvider", "manual_quote_required");
        setValue("shippingProductName", "");
      } finally {
        setRatesLoading(false);
      }
    },
    [applyRate, getValues, items, setValue, shippingDeliveryType],
  );

  // Reset the quote state when its inputs change (the zip, or the cart items or
  // delivery type captured by fetchRates). Adjusted during render, with the same
  // triggers as the debounce effect below, instead of inside that effect.
  const [quoteInputs, setQuoteInputs] = useState({ zipCode, fetchRates });
  if (quoteInputs.zipCode !== zipCode || quoteInputs.fetchRates !== fetchRates) {
    setQuoteInputs({ zipCode, fetchRates });
    setRates([]);
    setRatesError(null);
  }

  // Debounce 800ms cuando cambia el CP
  useEffect(() => {
    // Ya eligió retiro: no volver a marcar el envío como pendiente de cotizar.
    if (deliveryType === "pickup") return;
    if (freeShipping) {
      setValue("shippingCost", 0);
      setValue("shippingProvider", "correo_argentino");
      setValue("shippingProductName", "");
      return;
    }
    setValue("shippingCost", 0);
    setValue("shippingProvider", "manual_quote_required");
    setValue("shippingProductName", "");

    const timer = setTimeout(() => {
      if (zipCode && zipCode.length >= 4) {
        fetchRates(zipCode);
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [deliveryType, freeShipping, zipCode, fetchRates, setValue]);

  // When the selection changes, start a load (loader on, error cleared) or reset
  // the list. Adjusted during render with the same triggers as the fetch effect.
  const [agenciesFor, setAgenciesFor] = useState<{
    isSucursal: boolean;
    provinceCode: typeof provinceCode;
  } | null>(null);
  if (
    agenciesFor === null ||
    agenciesFor.isSucursal !== isSucursal ||
    agenciesFor.provinceCode !== provinceCode
  ) {
    setAgenciesFor({ isSucursal, provinceCode });
    setAgenciesError(null);
    if (isSucursal && provinceCode) {
      setAgenciesLoading(true);
    } else {
      setAgencies([]);
    }
  }

  // Sucursales: cargar cuando hay provincia y eligió S
  useEffect(() => {
    if (!isSucursal || !provinceCode) return;

    const fetchAgencies = async () => {
      try {
        const response = await fetch(
          `${API_URL}/shipping/agencies?provinceCode=${encodeURIComponent(provinceCode)}`,
        );
        if (!response.ok) throw new Error("Error al cargar sucursales");
        const data = (await response.json()) as Agency[];
        setAgencies(Array.isArray(data) ? data : []);
      } catch {
        setAgenciesError(
          "No pudimos cargar las sucursales. Probá nuevamente o coordiná manualmente por WhatsApp.",
        );
        setAgencies([]);
      } finally {
        setAgenciesLoading(false);
      }
    };

    void fetchAgencies();
  }, [isSucursal, provinceCode]);

  // Cuando cambia provincia, limpiar agencia seleccionada y filtro de búsqueda
  // (the filter is adjusted during render; the form fields stay in the effect).
  const [filterProvince, setFilterProvince] = useState(provinceCode);
  if (filterProvince !== provinceCode) {
    setFilterProvince(provinceCode);
    setAgencyFilter("");
  }
  useEffect(() => {
    setValue("shippingAgencyCode", "");
    setValue("shippingAgencyName", "");
  }, [provinceCode, setValue]);

  const handleSelectAgency = useCallback(
    (agency: Agency) => {
      setValue("shippingAgencyCode", agency.code);
      setValue(
        "shippingAgencyName",
        `${agency.name} — ${agency.address}, ${agency.city}`,
      );
    },
    [setValue],
  );

  // Mismo efecto que elegir "Retiro en local" en el paso 2.
  const switchToPickup = onSwitchToPickup
    ? () => {
        setValue("deliveryType", "pickup");
        clearShippingForPickup(setValue);
        onSwitchToPickup();
      }
    : undefined;

  return (
    <div className="space-y-6">
      <div className="text-center mb-8">
        <h2 className="text-2xl font-bold text-stone-900 mb-2">
          {isDomicilio ? "Dirección de envío" : "Sucursal de retiro"}
        </h2>
        <p className="text-stone-600">
          {isDomicilio
            ? "Completá los datos para que el envío llegue a tu casa"
            : "Elegí la sucursal donde querés retirar tu pedido"}
        </p>
      </div>

      {/* === FORM PARA ENVÍO A DOMICILIO === */}
      {isDomicilio && (
        <div className="space-y-4">
          {/* Calle + altura */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor={streetId}
                className="block text-sm font-medium text-stone-700 mb-2"
              >
                Calle
              </label>
              <div className="relative">
                <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-stone-400" />
                <input
                  {...register("streetName")}
                  id={streetId}
                  type="text"
                  autoComplete="address-line1"
                  placeholder="Ej: Av. Corrientes"
                  {...errorProps(streetId, !!errors.streetName)}
                  className="w-full min-h-11 pl-10 pr-4 py-3 border border-stone-200 rounded-lg text-base focus:ring-2 focus:ring-palm focus:border-transparent transition-all"
                />
              </div>
              {errors.streetName && (
                <p id={`${streetId}-error`} className="mt-1 text-sm text-red-600">
                  {errors.streetName.message}
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor={streetNumberId}
                className="block text-sm font-medium text-stone-700 mb-2"
              >
                Altura
              </label>
              <input
                {...register("streetNumber")}
                id={streetNumberId}
                type="text"
                inputMode="numeric"
                placeholder="1234"
                {...errorProps(streetNumberId, !!errors.streetNumber)}
                className="w-full min-h-11 px-4 py-3 border border-stone-200 rounded-lg text-base focus:ring-2 focus:ring-palm focus:border-transparent transition-all"
              />
              {errors.streetNumber && (
                <p
                  id={`${streetNumberId}-error`}
                  className="mt-1 text-sm text-red-600"
                >
                  {errors.streetNumber.message}
                </p>
              )}
            </div>
          </div>

          {/* Piso + Depto (opcionales) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor={floorId}
                className="block text-sm font-medium text-stone-700 mb-2"
              >
                Piso <span className="text-stone-400">(opcional)</span>
              </label>
              <input
                {...register("floor")}
                id={floorId}
                type="text"
                placeholder="Ej: 2"
                className="w-full min-h-11 px-4 py-3 border border-stone-200 rounded-lg text-base focus:ring-2 focus:ring-palm focus:border-transparent transition-all"
              />
            </div>
            <div>
              <label
                htmlFor={apartmentId}
                className="block text-sm font-medium text-stone-700 mb-2"
              >
                Depto <span className="text-stone-400">(opcional)</span>
              </label>
              <input
                {...register("apartment")}
                id={apartmentId}
                type="text"
                placeholder="Ej: B"
                className="w-full min-h-11 px-4 py-3 border border-stone-200 rounded-lg text-base focus:ring-2 focus:ring-palm focus:border-transparent transition-all"
              />
            </div>
          </div>

          {/* Ciudad + CP */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor={cityId}
                className="block text-sm font-medium text-stone-700 mb-2"
              >
                Ciudad
              </label>
              <div className="relative">
                <Building className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-stone-400" />
                <input
                  {...register("city")}
                  id={cityId}
                  type="text"
                  autoComplete="address-level2"
                  {...errorProps(cityId, !!errors.city)}
                  placeholder="Ej: Villa del Rosario"
                  className="w-full min-h-11 pl-10 pr-4 py-3 border border-stone-200 rounded-lg text-base focus:ring-2 focus:ring-palm focus:border-transparent transition-all"
                />
              </div>
              {errors.city && (
                <p id={`${cityId}-error`} className="mt-1 text-sm text-red-600">
                  {errors.city.message}
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor={zipId}
                className="block text-sm font-medium text-stone-700 mb-2"
              >
                Código Postal
              </label>
              <div className="relative">
                <Home className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-stone-400" />
                <input
                  {...register("zipCode")}
                  id={zipId}
                  type="text"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  placeholder="Ej: 5963"
                  {...errorProps(zipId, !!errors.zipCode)}
                  className="w-full min-h-11 pl-10 pr-4 py-3 border border-stone-200 rounded-lg text-base focus:ring-2 focus:ring-palm focus:border-transparent transition-all"
                />
              </div>
              {errors.zipCode && (
                <p id={`${zipId}-error`} className="mt-1 text-sm text-red-600">
                  {errors.zipCode.message}
                </p>
              )}
            </div>
          </div>

          {/* Provincia */}
          <div>
            <label
              htmlFor={provinceId}
              className="block text-sm font-medium text-stone-700 mb-2"
            >
              Provincia
            </label>
            <select
              {...register("shippingProvinceCode")}
              id={provinceId}
              autoComplete="address-level1"
              {...errorProps(provinceId, !!errors.shippingProvinceCode)}
              className="w-full min-h-11 px-4 py-3 border border-stone-200 rounded-lg text-base focus:ring-2 focus:ring-palm focus:border-transparent transition-all bg-white"
            >
              <option value="">Seleccioná una provincia...</option>
              {PROVINCES.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
            {errors.shippingProvinceCode && (
              <p id={`${provinceId}-error`} className="mt-1 text-sm text-red-600">
                {errors.shippingProvinceCode.message}
              </p>
            )}
          </div>
        </div>
      )}

      {/* === FORM PARA SUCURSAL === */}
      {isSucursal && (
        <div className="space-y-4">
          {/* Provincia + CP */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={provinceId}
                className="block text-sm font-medium text-stone-700 mb-2"
              >
                Provincia
              </label>
              <select
                {...register("shippingProvinceCode")}
                id={provinceId}
                autoComplete="address-level1"
                {...errorProps(provinceId, !!errors.shippingProvinceCode)}
                className="w-full min-h-11 px-4 py-3 border border-stone-200 rounded-lg text-base focus:ring-2 focus:ring-palm focus:border-transparent transition-all bg-white"
              >
                <option value="">Seleccioná una provincia...</option>
                {PROVINCES.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
              {errors.shippingProvinceCode && (
                <p
                  id={`${provinceId}-error`}
                  className="mt-1 text-sm text-red-600"
                >
                  {errors.shippingProvinceCode.message}
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor={zipId}
                className="block text-sm font-medium text-stone-700 mb-2"
              >
                Tu Código Postal{" "}
                <span className="text-stone-400 text-xs">(para cotizar)</span>
              </label>
              <div className="relative">
                <Home className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-stone-400" />
                <input
                  {...register("zipCode")}
                  id={zipId}
                  type="text"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  placeholder="Ej: 5963"
                  {...errorProps(zipId, !!errors.zipCode)}
                  className="w-full min-h-11 pl-10 pr-4 py-3 border border-stone-200 rounded-lg text-base focus:ring-2 focus:ring-palm focus:border-transparent transition-all"
                />
              </div>
              {errors.zipCode && (
                <p id={`${zipId}-error`} className="mt-1 text-sm text-red-600">
                  {errors.zipCode.message}
                </p>
              )}
            </div>
          </div>

          {/* Selector de sucursal */}
          <AnimatePresence>
            {provinceCode && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="space-y-2 pt-2"
              >
                <p
                  id={agencyGroupLabelId}
                  className="text-sm font-medium text-stone-700"
                >
                  Elegí una sucursal para retirar
                </p>

                {agenciesLoading && (
                  <div className="flex items-center gap-2 p-3 bg-stone-50 rounded-lg text-stone-600 text-sm">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Cargando sucursales disponibles...
                  </div>
                )}

                {agenciesError && !agenciesLoading && (
                  <div className="space-y-3 p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-sm">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                      <p>{agenciesError}</p>
                    </div>
                    <ShippingFallbackActions onSwitchToPickup={switchToPickup} />
                  </div>
                )}

                {!agenciesLoading && agencies.length > 0 && (
                  <>
                    {/* Input de búsqueda — filtra el listado on-the-fly */}
                    <div className="relative">
                      <label htmlFor={agencySearchId} className="sr-only">
                        Buscar sucursal
                      </label>
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400 pointer-events-none" />
                      <input
                        id={agencySearchId}
                        type="text"
                        value={agencyFilter}
                        onChange={(e) => setAgencyFilter(e.target.value)}
                        placeholder="Buscar por nombre, ciudad o dirección…"
                        className="w-full min-h-11 pl-9 pr-4 py-2 text-base border border-stone-200 rounded-lg focus:ring-2 focus:ring-palm focus:outline-none"
                      />
                    </div>

                    <div
                      role="radiogroup"
                      aria-labelledby={agencyGroupLabelId}
                      {...(errors.shippingAgencyCode
                        ? {
                            "aria-invalid": true,
                            "aria-describedby": agencyErrorId,
                          }
                        : {})}
                      className="max-h-72 overflow-y-auto space-y-2 border border-stone-200 rounded-lg p-2"
                    >
                      {filteredAgencies.length === 0 ? (
                        <p className="text-xs text-stone-400 text-center py-4">
                          No encontramos sucursales que coincidan con &ldquo;{agencyFilter}&rdquo;.
                        </p>
                      ) : (
                        filteredAgencies.map((agency) => (
                          <label
                            key={agency.code}
                            className={`relative flex items-start gap-3 p-3 rounded-lg cursor-pointer transition-all border-2 ${RADIO_ROW_FOCUS} ${
                              selectedAgencyCode === agency.code
                                ? "border-yerba-600 bg-yerba-50"
                                : "border-transparent hover:bg-stone-50"
                            }`}
                          >
                            <input
                              type="radio"
                              name={`${uid}-agency`}
                              value={agency.code}
                              checked={selectedAgencyCode === agency.code}
                              onChange={() => handleSelectAgency(agency)}
                              className="sr-only"
                            />
                            {selectedAgencyCode === agency.code ? (
                              <CheckCircle2 className="h-5 w-5 text-yerba-600 mt-0.5 shrink-0" />
                            ) : (
                              <Building2 className="h-5 w-5 text-stone-400 mt-0.5 shrink-0" />
                            )}
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-stone-900">
                                {agency.name}
                              </p>
                              <p className="text-xs text-stone-500 truncate">
                                {agency.address}
                                {agency.address && agency.city && " — "}
                                {agency.city}
                                {agency.postalCode && ` (CP ${agency.postalCode})`}
                              </p>
                            </div>
                          </label>
                        ))
                      )}
                    </div>

                    {agencyFilter.trim() && filteredAgencies.length > 0 && (
                      <p className="text-[10px] text-stone-400 text-right">
                        Mostrando {filteredAgencies.length} de {agencies.length} sucursales
                      </p>
                    )}
                  </>
                )}

                {!agenciesLoading &&
                  !agenciesError &&
                  agencies.length === 0 &&
                  provinceCode && (
                    <p className="text-xs text-stone-400 text-center py-2">
                      No hay sucursales disponibles para esta provincia.
                    </p>
                  )}

                {errors.shippingAgencyCode && (
                  <p id={agencyErrorId} className="text-sm text-red-600">
                    {errors.shippingAgencyCode.message}
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {!provinceCode && (
            <p className="text-xs text-stone-400 text-center py-2">
              Seleccioná tu provincia para ver las sucursales disponibles.
            </p>
          )}
        </div>
      )}

      {/* === COTIZACIÓN (tarifas filtradas al tipo elegido) === */}
      {freeShipping ? (
        <div className="mt-4 pt-4 border-t border-stone-200">
          <div className="flex items-start gap-2 rounded-xl border border-yerba-200 bg-yerba-50 p-4 text-sm text-yerba-800">
            <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <p>
              <span className="font-semibold">Envío sin cargo</span> con Correo
              Argentino en compras desde {formatARS(freeShippingThreshold)}.
            </p>
          </div>
        </div>
      ) : (
      <div className="mt-4 space-y-3 pt-4 border-t border-stone-200">
        {ratesLoading && (
          <div className="flex items-center gap-2 p-4 bg-stone-50 rounded-xl text-stone-600 text-sm">
            <Loader2 className="h-4 w-4 animate-spin" />
            Cotizando envío con Correo Argentino...
          </div>
        )}

        {/* Sin sucursales el bloque de arriba ya ofrece las salidas: no repetirlas. */}
        {ratesError && !ratesLoading && !(isSucursal && agenciesError) && (
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-800 text-sm">
            <div className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <p>{ratesError}</p>
            </div>
            <ShippingFallbackActions onSwitchToPickup={switchToPickup} />
          </div>
        )}

        {!ratesLoading && filteredRates.length > 0 && (
          <div
            role="radiogroup"
            aria-labelledby={ratesLabelId}
            className="space-y-2"
          >
            <p
              id={ratesLabelId}
              className="text-sm font-medium text-stone-700 flex items-center gap-1"
            >
              {isDomicilio
                ? "Tarifas de envío a domicilio"
                : "Tarifas de envío a sucursal"}
              <span className="text-xs text-yerba-600 bg-yerba-50 px-2 py-0.5 rounded-full">
                Correo Argentino
              </span>
            </p>
            {filteredRates.map((rate, i) => {
              const isSelected = selectedProductName === rate.productName;
              return (
                <label
                  key={`${rate.deliveredType}-${rate.productName}-${i}`}
                  className={`relative flex items-center justify-between p-3 border-2 rounded-xl cursor-pointer transition-all ${RADIO_ROW_FOCUS} ${
                    isSelected
                      ? "border-yerba-600 bg-yerba-50"
                      : "border-stone-200 hover:border-yerba-300"
                  }`}
                >
                  <input
                    type="radio"
                    name={`${uid}-rate`}
                    value={rate.productName}
                    checked={isSelected}
                    onChange={() => applyRate(rate)}
                    className="sr-only"
                  />
                  <div className="flex items-center gap-2">
                    {isSelected ? (
                      <CheckCircle2 className="h-5 w-5 text-yerba-600" />
                    ) : (
                      <div className="w-5 h-5 border-2 border-stone-300 rounded-full" />
                    )}
                    <div>
                      <p className="text-sm font-medium text-stone-900">
                        {rate.productName}
                      </p>
                      <p className="text-xs text-stone-500">
                        {rate.deliveryTimeMin} a {rate.deliveryTimeMax} días
                        hábiles
                      </p>
                    </div>
                  </div>
                  <span className="font-semibold text-stone-900">
                    {formatARS(rate.price)}
                  </span>
                </label>
              );
            })}
          </div>
        )}

        {!ratesLoading && !zipCode && (
          <p className="text-xs text-stone-400 text-center py-2">
            Ingresá tu código postal para ver las tarifas disponibles
          </p>
        )}
      </div>
      )}
    </div>
  );
}
