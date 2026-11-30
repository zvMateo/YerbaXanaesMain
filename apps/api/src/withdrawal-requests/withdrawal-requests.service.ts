import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomInt } from 'crypto';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateWithdrawalRequestDto } from './dto/create-withdrawal-request.dto';

const CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const CODE_LENGTH = 6;

function generateCode(): string {
  const suffix = Array.from(
    { length: CODE_LENGTH },
    () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
  ).join('');
  return `ARR-${suffix}`;
}

@Injectable()
export class WithdrawalRequestsService {
  private readonly logger = new Logger(WithdrawalRequestsService.name);

  constructor(private readonly notifications: NotificationsService) {}

  /**
   * DEBT: no table, so a request lives only in the owner's inbox (ceiling: no
   * listing, no status, lost if the mailbox is). Upgrade: persist requests and
   * list them in the backoffice.
   */
  async create(dto: CreateWithdrawalRequestDto): Promise<{ code: string }> {
    const notice = { ...dto, code: generateCode(), requestedAt: new Date() };

    // The owner's email is the only record of the request: if it does not go
    // out, the buyer must not get a code that nobody else knows about.
    try {
      await this.notifications.notifyWithdrawalRequest(notice);
    } catch (error) {
      this.logger.error(
        `Withdrawal request ${notice.code}: owner email failed`,
        error instanceof Error ? error.stack : error,
      );
      throw new ServiceUnavailableException(
        'No pudimos registrar tu solicitud de arrepentimiento. Escribinos por WhatsApp y la gestionamos por ahí.',
      );
    }

    try {
      await this.notifications.confirmWithdrawalRequest(notice);
    } catch (error) {
      this.logger.warn(
        `Withdrawal request ${notice.code}: buyer confirmation failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    return { code: notice.code };
  }
}
