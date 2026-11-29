"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useMemo } from "react";
import { fetchWithAuth } from "@/lib/fetch-with-auth";
import type { PaymentStatus } from "@/lib/payment-status";

// ============================================
// TIPOS
// ============================================

export type OrderStatus =
  | "PENDING"
  | "PAID"
  | "PROCESSING"
  | "SHIPPED"
  | "DELIVERED"
  | "REJECTED"
  | "CANCELLED"
  | "REFUNDED";

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: "Pendiente",
  PAID: "Pagada",
  PROCESSING: "En preparación",
  SHIPPED: "Enviada",
  DELIVERED: "Entregada",
  REJECTED: "Rechazada",
  CANCELLED: "Cancelada",
  REFUNDED: "Reembolsada",
};

export function statusLabel(
  status: OrderStatus,
  opts?: { pickup?: boolean },
) {
  if (opts?.pickup) {
    if (status === "SHIPPED") return "Lista para retiro";
    if (status === "DELIVERED") return "Retirada";
  }
  return ORDER_STATUS_LABELS[status] ?? status;
}

export type SalesChannel =
  | "ONLINE"
  | "STORE"
  | "INSTAGRAM"
  | "WHATSAPP"
  | "FAIR";

export interface CreateOrderInput {
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  channel: SalesChannel;
  paymentMethod: "CASH" | "TRANSFER" | "MERCADOPAGO";
  deliveryType?: "pickup" | "shipping";
  shippingAddress?: string;
  shippingStreetName?: string;
  shippingStreetNumber?: string;
  shippingFloor?: string;
  shippingApartment?: string;
  shippingCity?: string;
  shippingProvinceCode?: string;
  shippingDeliveryType?: "D" | "S";
  shippingAgencyCode?: string;
  shippingZip?: string;
  shippingCost?: number;
  shippingProvider?: string;
  notes?: string;
  items: { variantId: string; quantity: number }[];
}

/** Forma del item de orden que consume el panel. El API devuelve mas campos;
 *  aca solo se declaran los que se leen, con `variant` opcional porque los
 *  listados no siempre lo incluyen. */
export interface OrderItemSummary {
  id?: string;
  quantity?: number;
  price?: number;
  variant?: {
    name?: string;
    product?: { name?: string };
  };
}

export interface Order {
  id: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  total: number;
  status: OrderStatus;
  channel?: SalesChannel;
  notes?: string;
  createdAt: string; // ISO string
  paymentProvider: string;
  items: OrderLineItem[];
  mpPaymentId?: string;
  mpStatus?: string;
  /** Cobro según Mercado Pago, independiente del estado del pedido. */
  paymentStatus?: PaymentStatus;
  user?: {
    name?: string;
    email: string;
  };
  // Datos de envío
  deliveryType?: string;
  // Dirección estructurada (preferida)
  shippingStreetName?: string;
  shippingStreetNumber?: string;
  shippingFloor?: string;
  shippingApartment?: string;
  // Legacy single-string (DEPRECATED)
  shippingAddress?: string;
  shippingCity?: string;
  shippingZip?: string;
  shippingProvinceCode?: string;
  shippingCost?: number;
  shippingProvider?: string;
  // D/S + sucursal para Correo Argentino
  shippingDeliveryType?: string; // "D" | "S"
  shippingAgencyCode?: string;
  trackingNumber?: string;
  correoShippingId?: string;
  correoImportedAt?: string;
  // Cambio manual desde backoffice
  manualOverrideAt?: string;
  manualOverrideReason?: string;
}

/** Retiro en local: misma regla que la columna Entrega (todo lo que no es shipping). */
export function isPickupOrder(order: Pick<Order, "deliveryType">) {
  return order.deliveryType !== "shipping";
}

export interface StateChangeEntry {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  source: string;
  reason?: string | null;
  changedByEmail?: string | null;
  createdAt: string;
}

export interface OrderLineItem {
  id: string;
  quantity: number;
  price: number;
  variant: {
    name: string;
    product: {
      name: string;
    };
  };
}

export interface OrderDetails extends Order {
  items: OrderLineItem[];
  // Agrega más campos si la API los devuelve
}

// ============================================
// API FUNCTIONS
// ============================================

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");

async function fetchOrders(): Promise<Order[]> {
  const response = await fetchWithAuth(`${API_URL}/orders`);
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("No autorizado");
    }
    throw new Error("Error al cargar órdenes");
  }
  return response.json();
}

async function fetchOrderById(id: string): Promise<OrderDetails> {
  const response = await fetchWithAuth(`${API_URL}/orders/${id}`);
  if (!response.ok) throw new Error("Orden no encontrada");
  return response.json();
}

async function updateOrderStatus(
  id: string,
  status: OrderStatus,
  note?: string,
): Promise<Order> {
  const response = await fetchWithAuth(`${API_URL}/orders/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ status, note }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    const raw = (err as { message?: string | string[] }).message;
    throw new Error((Array.isArray(raw) ? raw.join(", ") : raw) || "Error al actualizar orden");
  }
  return response.json();
}

async function bulkUpdateOrderStatus(
  ids: string[],
  status: OrderStatus,
): Promise<void> {
  // Implementar endpoint de bulk update en backend si es necesario
  // Por ahora hacemos múltiples requests en paralelo
  await Promise.all(ids.map((id) => updateOrderStatus(id, status)));
}

// ============================================
// REACT QUERY KEYS
// ============================================

export const orderKeys = {
  all: ["orders"] as const,
  lists: () => [...orderKeys.all, "list"] as const,
  list: (filters: { status?: string; search?: string }) =>
    [...orderKeys.lists(), { filters }] as const,
  details: () => [...orderKeys.all, "detail"] as const,
  detail: (id: string) => [...orderKeys.details(), id] as const,
  stats: () => [...orderKeys.all, "stats"] as const,
};

// ============================================
// HOOKS
// ============================================

/**
 * Hook para obtener todas las órdenes
 * Cache: 2 minutos (las órdenes cambian frecuentemente)
 */
export function useOrders() {
  return useQuery({
    queryKey: orderKeys.lists(),
    queryFn: fetchOrders,
    staleTime: 1000 * 60 * 2, // 2 minutos
  });
}

/**
 * Hook para obtener una orden específica con detalles
 */
export function useOrder(id: string) {
  return useQuery({
    queryKey: orderKeys.detail(id),
    queryFn: () => fetchOrderById(id),
    enabled: !!id,
    staleTime: 1000 * 60, // 1 minuto
  });
}

/**
 * Hook para actualizar el estado de una orden
 * Optimistic Update: Actualiza el UI inmediatamente
 */
export function useUpdateOrderStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      status,
      note,
    }: {
      id: string;
      status: OrderStatus;
      note?: string;
    }) => updateOrderStatus(id, status, note),

    onMutate: async ({ id, status }) => {
      // Cancelar re-fetches
      await queryClient.cancelQueries({ queryKey: orderKeys.lists() });
      await queryClient.cancelQueries({ queryKey: orderKeys.detail(id) });

      // Guardar estado anterior
      const previousOrders = queryClient.getQueryData<Order[]>(
        orderKeys.lists(),
      );
      const previousOrder = queryClient.getQueryData<OrderDetails>(
        orderKeys.detail(id),
      );

      // Actualizar optimistamente la lista
      if (previousOrders) {
        queryClient.setQueryData(
          orderKeys.lists(),
          previousOrders.map((order) =>
            order.id === id ? { ...order, status } : order,
          ),
        );
      }

      // Actualizar optimistamente el detalle
      if (previousOrder) {
        queryClient.setQueryData(orderKeys.detail(id), {
          ...previousOrder,
          status,
        });
      }

      return { previousOrders, previousOrder };
    },

    onSuccess: (_, variables) => {
      toast.success("Estado actualizado", {
        description: `Orden marcada como ${statusLabel(variables.status)}`,
      });
      // Invalidar para traer datos frescos del server
      queryClient.invalidateQueries({ queryKey: orderKeys.lists() });
    },

    onError: (error, variables, context) => {
      // Revertir cambios
      if (context?.previousOrders) {
        queryClient.setQueryData(orderKeys.lists(), context.previousOrders);
      }
      if (context?.previousOrder) {
        queryClient.setQueryData(
          orderKeys.detail(variables.id),
          context.previousOrder,
        );
      }

      toast.error("Error", {
        description:
          error instanceof Error ? error.message : "Error al actualizar",
      });
    },
  });
}

/**
 * Hook para actualizar múltiples órdenes a la vez
 */
export function useBulkUpdateOrderStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ ids, status }: { ids: string[]; status: OrderStatus }) =>
      bulkUpdateOrderStatus(ids, status),

    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: orderKeys.lists() });
      toast.success("Órdenes actualizadas", {
        description: `${variables.ids.length} órdenes marcadas como ${statusLabel(variables.status)}`,
      });
    },

    onError: (error) => {
      toast.error("Error", {
        description:
          error instanceof Error ? error.message : "Error al actualizar",
      });
    },
  });
}

/**
 * Hook para estadísticas de órdenes
 * Calcula métricas derivadas de las órdenes
 */
export function useOrderStats() {
  const { data: orders, isLoading, error } = useOrders();

  const stats = useMemo(() => {
    if (!orders) return null;

    const totalOrders = orders.length;
    const totalRevenue = orders.reduce((sum, o) => sum + Number(o.total), 0);
    const pendingOrders = orders.filter((o) => o.status === "PENDING").length;
    const paidStatuses: OrderStatus[] = [
      "PAID",
      "PROCESSING",
      "SHIPPED",
      "DELIVERED",
    ];
    const completedOrders = orders.filter((o) =>
      paidStatuses.includes(o.status),
    ).length;

    const statusCounts = orders.reduce(
      (acc, order) => {
        acc[order.status] = (acc[order.status] || 0) + 1;
        return acc;
      },
      {} as Record<OrderStatus, number>,
    );

    const today = new Date().toISOString().split("T")[0];
    // Ajustar lógica de fecha según formato de backend (ISO String completo)
    const todayOrders = orders.filter((o) => o.createdAt.startsWith(today));
    const todayRevenue = todayOrders.reduce(
      (sum, o) => sum + Number(o.total),
      0,
    );

    return {
      totalOrders,
      totalRevenue,
      pendingOrders,
      completedOrders,
      statusCounts,
      todayOrders: todayOrders.length,
      todayRevenue,
      averageOrderValue: totalOrders > 0 ? totalRevenue / totalOrders : 0,
    };
  }, [orders]);

  return { stats, isLoading, error };
}

// ============================================================
// HOOK: Importar envío a Correo Argentino
// ============================================================

// ============================================================
// HOOK: Crear orden manual
// ============================================================

async function createOrderApi(input: CreateOrderInput): Promise<Order> {
  const response = await fetchWithAuth(`${API_URL}/orders`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(
      (err as { message?: string }).message || "Error al registrar la venta",
    );
  }
  return response.json() as Promise<Order>;
}

export function useCreateOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createOrderApi,
    onSuccess: (order) => {
      void queryClient.invalidateQueries({ queryKey: orderKeys.lists() });
      toast.success("Venta registrada", {
        description: `Orden #${order.id.slice(0, 8)} creada correctamente`,
      });
    },
    onError: (error: Error) => {
      toast.error("Error al registrar la venta", {
        description: error.message,
      });
    },
  });
}

async function importShippingToCorreo(
  orderId: string,
): Promise<{
  correoImportedAt: string;
  message: string;
  trackingNumber?: string;
  correoShippingId?: string;
}> {
  const response = await fetchWithAuth(
    `${API_URL}/shipping/import/${orderId}`,
    { method: "POST" },
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      (error as { message?: string }).message ||
        "Error al importar envío a Correo Argentino",
    );
  }
  return response.json();
}

export function useImportShipping() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (orderId: string) => importShippingToCorreo(orderId),
    onSuccess: (data, orderId) => {
      toast.success("Envío creado en MiCorreo", {
        description:
          data.message ||
          (data.trackingNumber
            ? `Número de seguimiento: ${data.trackingNumber}. Imprimí la oblea desde el dashboard de MiCorreo.`
            : "Imprimí la oblea desde el dashboard de MiCorreo y cargá el número de seguimiento cuando esté disponible."),
        duration: 8000,
      });
      queryClient.invalidateQueries({ queryKey: orderKeys.lists() });
      queryClient.invalidateQueries({ queryKey: orderKeys.detail(orderId) });
    },
    onError: (error: Error) => {
      toast.error("Error al importar envío", {
        description: error.message,
        duration: 8000,
      });
    },
  });
}

// ============================================================
// HOOK: Cargar manualmente el número de seguimiento de Correo
// El admin lo copia desde el dashboard de MiCorreo después de importar.
// ============================================================

async function setTrackingNumberApi(params: {
  orderId: string;
  trackingNumber: string;
  correoShippingId?: string;
}): Promise<{ trackingNumber: string; correoShippingId: string }> {
  const response = await fetchWithAuth(
    `${API_URL}/shipping/orders/${params.orderId}/tracking-number`,
    {
      method: "POST",
      body: JSON.stringify({
        trackingNumber: params.trackingNumber,
        ...(params.correoShippingId
          ? { correoShippingId: params.correoShippingId }
          : {}),
      }),
    },
  );
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(
      (err as { message?: string }).message || "Error al cargar tracking",
    );
  }
  return response.json();
}

export function useSetTrackingNumber() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: setTrackingNumberApi,
    onSuccess: (data, variables) => {
      toast.success("Número de seguimiento cargado", {
        description: `Seguimiento: ${data.trackingNumber}`,
      });
      queryClient.invalidateQueries({ queryKey: orderKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: orderKeys.detail(variables.orderId),
      });
    },
    onError: (error: Error) => {
      toast.error("Error al cargar el seguimiento", {
        description: error.message,
      });
    },
  });
}


// ============================================================
// HOOK: Consultar tracking de Correo Argentino
// GET /shipping/tracking/:orderId — requiere trackingNumber guardado.
// ============================================================

export interface ShippingTrackingEvent {
  event?: string;
  date?: string;
  branch?: string;
  status?: string;
}

/** Forma real de GET /shipping/tracking/:orderId (shipping.service#getTracking). */
export interface ShippingTracking {
  trackingNumber?: string;
  events?: ShippingTrackingEvent[];
  trackingUrl?: string;
  message?: string;
}

function apiErrorMessage(err: unknown, fallback: string): string {
  const raw = (err as { message?: string | string[] } | null)?.message;
  if (Array.isArray(raw)) return raw.join(", ");
  if (typeof raw === "string" && raw.trim()) return raw;
  return fallback;
}

async function fetchShippingTracking(
  orderId: string,
): Promise<ShippingTracking> {
  const response = await fetchWithAuth(
    `${API_URL}/shipping/tracking/${orderId}`,
  );

  if (response.status === 404) {
    const err = await response.json().catch(() => ({}));
    throw new Error(
      apiErrorMessage(
        err,
        "Esta orden aún no tiene número de seguimiento",
      ),
    );
  }

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(
      apiErrorMessage(err, "No se pudo consultar el tracking"),
    );
  }

  const data = (await response.json()) as ShippingTracking | null;
  if (!data || (typeof data === "object" && Object.keys(data).length === 0)) {
    throw new Error("Correo no devolvió datos de seguimiento");
  }
  return data;
}

export function useShippingTracking() {
  return useMutation({
    mutationFn: fetchShippingTracking,
  });
}

// ============================================================
// HOOK: Cambio manual de estado (con auditoría)
// ============================================================

async function overrideOrderStatusApi(params: {
  orderId: string;
  status: OrderStatus;
  reason: string;
}): Promise<{ data: { updated: boolean; orderId: string; newStatus: string } }> {
  const response = await fetchWithAuth(
    `${API_URL}/payments/orders/${params.orderId}/override-status`,
    {
      method: "PATCH",
      body: JSON.stringify({ status: params.status, reason: params.reason }),
    },
  );
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(
      (err as { message?: string }).message || "Error al cambiar el estado",
    );
  }
  return response.json();
}

export function useOverrideOrderStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: overrideOrderStatusApi,
    onSuccess: (result, variables) => {
      queryClient.invalidateQueries({ queryKey: orderKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: orderKeys.detail(variables.orderId),
      });
      if (result.data.updated) {
        toast.success("Cambio manual aplicado", {
          description: `Orden marcada como ${statusLabel(variables.status)}. Mercado Pago no va a revertir este cambio.`,
        });
      } else {
        toast.info("Sin cambios", {
          description:
            "La orden ya tenía ese estado o tiene un cambio manual más reciente.",
        });
      }
    },
    onError: (error: Error) => {
      toast.error("Error al cambiar el estado", { description: error.message });
    },
  });
}

// ============================================================
// HOOK: Historial de cambios de estado
// ============================================================

async function fetchOrderStateHistory(
  orderId: string,
): Promise<StateChangeEntry[]> {
  const response = await fetchWithAuth(
    `${API_URL}/payments/orders/${orderId}/state-history`,
  );
  if (!response.ok) throw new Error("Error al cargar historial");
  const data = await response.json();
  return data.data ?? data;
}

export function useOrderStateHistory(orderId: string | null) {
  return useQuery({
    queryKey: ["order-state-history", orderId],
    queryFn: () => fetchOrderStateHistory(orderId!),
    enabled: !!orderId,
    staleTime: 0,
  });
}
