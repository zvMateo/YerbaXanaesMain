import { Body, Controller, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CreateWithdrawalRequestDto } from './dto/create-withdrawal-request.dto';
import { WithdrawalRequestsService } from './withdrawal-requests.service';

@ApiTags('withdrawal-requests')
@Controller('withdrawal-requests')
export class WithdrawalRequestsController {
  constructor(private readonly withdrawals: WithdrawalRequestsService) {}

  // Public on purpose: the "Botón de arrepentimiento" cannot require an
  // account (Res. SCI 424/2020). Each request sends two emails, hence the
  // tight throttle.
  @Post()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Registrar una solicitud de arrepentimiento' })
  @ApiResponse({ status: 201, description: 'Solicitud registrada' })
  @ApiResponse({ status: 503, description: 'No se pudo avisar a la tienda' })
  async create(@Body() dto: CreateWithdrawalRequestDto) {
    const result = await this.withdrawals.create(dto);
    return {
      data: result,
      message:
        'Recibimos tu solicitud de arrepentimiento. Guardá el código: te vamos a contactar para coordinar los próximos pasos.',
    };
  }
}
