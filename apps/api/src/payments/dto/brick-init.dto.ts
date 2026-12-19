import {
  IsArray,
  IsEmail,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

class BrickInitOrderItemDto {
  @IsString()
  variantId!: string;

  @IsNumber()
  @Min(1)
  quantity!: number;
}

/**
 * Payload para inicializar el Payment Brick con preferenceId.
 * Se llama al entrar al paso de pago para:
 *  1. Crear la orden PENDING (decrementa stock)
 *  2. Crear preferencia MP con external_reference = orderId
 *  3. Devolver preferenceId → habilita "Mercado Pago Wallet" y "Cuotas sin Tarjeta"
 */
export class BrickInitDto {
  @IsEmail()
  customerEmail!: string;

  /**
   * Orden de un checkout anterior que este reemplaza (el comprador cambió la
   * entrega). Se cancela si sigue PENDING y es del mismo email.
   */
  @IsUUID()
  @IsOptional()
  replacesOrderId?: string;

  @IsString()
  customerName!: string;

  @IsOptional()
  @IsString()
  customerPhone?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BrickInitOrderItemDto)
  orderItems!: BrickInitOrderItemDto[];

  @IsOptional()
  @IsString()
  deliveryType?: string;

  // Dirección estructurada (preferida — separa cada campo para MiCorreo)
  @IsOptional()
  @IsString()
  shippingStreetName?: string;

  @IsOptional()
  @IsString()
  shippingStreetNumber?: string;

  @IsOptional()
  @IsString()
  shippingFloor?: string;

  @IsOptional()
  @IsString()
  shippingApartment?: string;

  // Legacy: si el cliente todavía manda dirección en un solo string (DEPRECATED)
  @IsOptional()
  @IsString()
  shippingAddress?: string;

  @IsOptional()
  @IsString()
  shippingCity?: string;

  @IsOptional()
  @IsString()
  shippingProvinceCode?: string;

  @IsOptional()
  @IsString()
  shippingZip?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  shippingCost?: number;

  @IsOptional()
  @IsString()
  shippingProvider?: string;

  // Tipo de envío Correo Argentino: "D" (domicilio) o "S" (sucursal)
  @IsOptional()
  @IsString()
  shippingDeliveryType?: string;

  // Nombre de la tarifa que eligio el comprador (ej. "Clasico Domicilio").
  // El server la usa para cotizar la misma y no otra del mismo tipo.
  @IsOptional()
  @IsString()
  shippingProductName?: string;

  // Código de sucursal de Correo (requerido si shippingDeliveryType=S)
  @IsOptional()
  @IsString()
  shippingAgencyCode?: string;

  @IsOptional()
  @IsString()
  couponCode?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
