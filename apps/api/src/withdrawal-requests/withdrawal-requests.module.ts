import { Module } from '@nestjs/common';
import { WithdrawalRequestsController } from './withdrawal-requests.controller';
import { WithdrawalRequestsService } from './withdrawal-requests.service';

// NotificationsService comes from the @Global NotificationsModule.
@Module({
  controllers: [WithdrawalRequestsController],
  providers: [WithdrawalRequestsService],
})
export class WithdrawalRequestsModule {}
