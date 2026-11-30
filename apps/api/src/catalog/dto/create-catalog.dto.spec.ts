import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateProductVariantDto } from './create-catalog.dto';

/** Errores de validación del peso de una variante (gramos, entero positivo). */
const weightErrors = async (weight: unknown) => {
  const dto = plainToInstance(CreateProductVariantDto, {
    name: '1kg',
    price: 5000,
    weight,
  });
  const errors = await validate(dto);
  return errors.filter((e) => e.property === 'weight');
};

describe('CreateProductVariantDto - peso para el envío', () => {
  it('acepta gramos enteros y positivos', async () => {
    expect(await weightErrors(1050)).toHaveLength(0);
  });

  it('acepta que no venga (se cotiza con el peso por defecto)', async () => {
    expect(await weightErrors(undefined)).toHaveLength(0);
  });

  it('acepta null para borrar un peso cargado', async () => {
    expect(await weightErrors(null)).toHaveLength(0);
  });

  // La columna es Int: un decimal llegaba a Prisma y fallaba con un 500.
  it.each([[500.5], [0], [-200]])('rechaza %p', async (weight) => {
    expect(await weightErrors(weight)).not.toHaveLength(0);
  });
});
