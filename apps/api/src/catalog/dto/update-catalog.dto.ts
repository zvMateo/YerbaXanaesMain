import { OmitType, PartialType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import { IsArray, IsOptional, IsUUID, ValidateNested } from 'class-validator';
import {
  CreateCatalogDto,
  CreateProductVariantDto,
} from './create-catalog.dto';

/**
 * Variant sent when editing a product. With `id` it updates that variant in
 * place (it may already have sales); without `id` it creates a new one.
 * Omitting `stock` leaves the stored stock untouched, so a price edit does not
 * overwrite units sold while the form was open.
 */
export class UpdateProductVariantDto extends CreateProductVariantDto {
  @IsUUID()
  @IsOptional()
  id?: string;
}

export class UpdateCatalogDto extends PartialType(
  OmitType(CreateCatalogDto, ['variants'] as const),
) {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateProductVariantDto)
  @IsOptional()
  variants?: UpdateProductVariantDto[];
}
