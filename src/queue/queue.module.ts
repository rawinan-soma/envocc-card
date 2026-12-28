import { BullModule } from '@nestjs/bullmq';
import { Module, forwardRef } from '@nestjs/common';
import { EmailProcessor } from './email.processor';
import { MailModule } from 'src/mail/mail.module';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'email',
    }),
    forwardRef(() => MailModule),
  ],
  providers: [EmailProcessor],
  exports: [BullModule],
})
export class QueueModule {}
