import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MailJob, MailJobSchema } from './mail.schema';
import { MailService } from './mail.service';
@Module({
  imports: [
    MongooseModule.forFeature([{ name: MailJob.name, schema: MailJobSchema }]),
  ],
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
