import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

const NAME_MESSAGE = 'Ingresá tu nombre (entre 2 y 120 caracteres)';
const PHONE_MESSAGE = 'El teléfono puede tener hasta 40 caracteres';
const ORDER_MESSAGE = 'Ingresá el número de pedido (hasta 40 caracteres)';
const REASON_MESSAGE = 'El motivo puede tener hasta 1000 caracteres';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/**
 * Body of POST /withdrawal-requests (public "Botón de arrepentimiento").
 * Fields are trimmed first so a whitespace-only value does not pass the
 * length checks.
 */
export class CreateWithdrawalRequestDto {
  @Transform(trim)
  @IsString({ message: NAME_MESSAGE })
  @Length(2, 120, { message: NAME_MESSAGE })
  fullName!: string;

  @Transform(trim)
  @IsEmail({}, { message: 'Ingresá un email válido' })
  email!: string;

  @IsOptional()
  @Transform(trim)
  @IsString({ message: PHONE_MESSAGE })
  @MaxLength(40, { message: PHONE_MESSAGE })
  phone?: string;

  @Transform(trim)
  @IsString({ message: ORDER_MESSAGE })
  @Length(1, 40, { message: ORDER_MESSAGE })
  orderNumber!: string;

  @IsOptional()
  @Transform(trim)
  @IsString({ message: REASON_MESSAGE })
  @MaxLength(1000, { message: REASON_MESSAGE })
  reason?: string;
}
