# QA local (staging sin servidor)

Entorno aislado en tu máquina para validar pagos, emails y backoffice **antes** de tocar producción.
Reemplaza al staging de Railway/Vercel mientras no haya uno. Resultados van a `docs/qa-payments-evidence.md`.

## Qué queda aislado

| Pieza | En QA local | Seguridad |
|-------|-------------|-----------|
| Base de datos | Postgres propio en Docker (`:5437`), se borra con `down` | El script se niega a correr si `DATABASE_URL` no es esa |
| Emails | Mailpit (UI `http://localhost:8026`) | Nada sale a internet |
| Mercado Pago | Credenciales de **prueba** de la clienta | El script valida que el token sea de un usuario `TESTUSER…` y frena si no |
| API | Corre desde un directorio vacío | No lee `apps/api/.env` (el de producción) |
| Cloudinary / Sentry | Vacíos | Subir imágenes no funciona en QA (usá los productos del seed) |
| MiCorreo | Vacío (cotización manual) | Ver "MiCorreo" abajo |

Las variables viven en `~/.config/yerbaxanaes/qa-local.env`, **fuera del repo**.

## Antes de empezar

1. Docker andando.
2. En el panel de Mercado Pago de la clienta (Tus integraciones → la aplicación):
   - **Credenciales de prueba**: copiá `Access Token` y `Public Key`.
   - **Cuentas de prueba**: creá (o usá) un usuario **vendedor** y uno **comprador**. Anotá el email y la contraseña del comprador, para pagar con billetera.
3. Las credenciales de producción **no** se usan en QA.

## Paso a paso

```bash
./scripts/qa-local.sh init        # crea ~/.config/yerbaxanaes/qa-local.env
# Editalo y completá: MP_ACCESS_TOKEN y NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY
./scripts/qa-local.sh infra       # DB + Mailpit + migraciones + seed demo (10 productos)
```

Cada una en una terminal distinta:

```bash
./scripts/qa-local.sh api         # :3001
./scripts/qa-local.sh ecommerce   # :3000
./scripts/qa-local.sh backoffice  # :3002
```

Y una vez, para entrar al backoffice:

```bash
./scripts/qa-local.sh admin       # crea admin-qa@yerbaxanaes.test (clave en el archivo de variables)
```

### Webhook de Mercado Pago (túnel)

MP necesita una URL pública para avisar los pagos.

1. `./scripts/qa-local.sh tunnel` → imprime una URL `https://….trycloudflare.com` (cambia en cada corrida).
2. Panel MP → Tus integraciones → Webhooks → **modo de pruebas** → URL `https://….trycloudflare.com/payments/webhook`,
   eventos **Pagos** (y **Orders** si aparece).
3. MP muestra una **clave secreta**: pegala en `MP_WEBHOOK_SECRET` del archivo de variables y reiniciá la API.

Sin túnel el pago se aprueba igual, pero la orden se actualiza por la reconciliación (cada 5 min) y no por el webhook.

## Matriz de pruebas

Datos de tarjeta de prueba de MP Argentina (verificá que sigan vigentes en la documentación de MP):
Mastercard `5031 7557 3453 0604`, Visa `4509 9535 6623 3704`, vencimiento `11/30`, CVV `123`, DNI `12345678`.
**El resultado lo define el nombre del titular**: `APRO` aprobado · `OTHE` rechazado · `CONT` pendiente (in_process) · `FUND` fondos insuficientes.

| ID | Cómo reproducirlo | Esperado |
|----|-------------------|----------|
| P01 Tarjeta OK | Titular `APRO` | Success, orden `PAID`, stock descontado |
| P02 Rechazada | Titular `OTHE` | Toast de error, orden no confirmada |
| P03 in_process | Titular `CONT` | Pendiente + mensaje de verificación |
| P04 Ticket | Elegir Rapipago/Pago Fácil | Pendiente con `ticketUrl` |
| P05 Account money OK | Billetera, entrar con el comprador de prueba | `approved` |
| P06 Account money pending | Billetera en revisión | Pendiente, sin bloquear |
| P07 Wallet | Billetera MP desde el Brick | Orden consistente |
| P08 Mismatch de monto | Cargar el carrito, cambiar el precio de la variante en el backoffice y pagar | `400` con mensaje de recotización, sin cobro |
| P09 Stock insuficiente | Dejar stock 1 en el backoffice y comprar 2 | Rechazo previo al pago |
| B01 CASH | Backoffice → Órdenes → nueva venta manual (efectivo) | Orden creada, stock descontado |
| B02 TRANSFER | Ídem con transferencia | Ídem |
| B03 Cancel PENDING | Abrir el checkout hasta el Brick y abandonar | A los 15 min pasa a `CANCELLED` y devuelve stock (para acelerar: `MP_CART_ABANDONED_TTL_MINUTES=1` en el archivo de variables) |
| Webhook duplicado | Reenviar el mismo evento desde el panel de MP | El segundo se ignora |
| Email dueña/comprador en `PAID` | Mirar Mailpit (`http://localhost:8026`) | 2 mails por pago aprobado |

Por cada caso guardá: captura, orden en el backoffice (`PENDING`/`PAID`/`CANCELLED`) y la línea de log de la API.
Completá la tabla de `docs/qa-payments-evidence.md` con env = `local-qa`.

## Qué verifica este QA y qué no

- Verifica: lógica de pagos, webhook firmado, stock, emails, backoffice, estados de orden, el Brick real con credenciales de prueba.
- **No** verifica: `TRUST_PROXY` detrás de Railway (hay que mirar `req.ip` en el primer deploy), Cloudinary, Google OAuth, SMTP real de Gmail, ni el comportamiento del Brick con credenciales de **producción**.

## MiCorreo

La API de MiCorreo no tiene entorno de prueba para nosotros. Hay dos modos:

1. **Sin credenciales** (default): el checkout cae a cotización manual (`manual_quote_required`).
2. **Solo lectura**: cargar las `CA_*` de producción en el archivo de variables para probar cotización y sucursales.
   **No pulses "Importar a MiCorreo"**: eso crea un envío real en la cuenta de la clienta.

## Limpieza

```bash
./scripts/qa-local.sh down        # borra DB y Mailpit de QA
```

Los datos de QA no se mezclan con los de desarrollo (`:5432`) ni con los E2E (`:5433`).
