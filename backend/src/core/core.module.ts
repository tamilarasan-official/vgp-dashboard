import { Global, Module } from '@nestjs/common';
import { AiService } from './ai.service';
import { AlertSettingsService } from './alert-settings.service';
import { AuditService } from './audit.service';
import { MailService } from './mail.service';
import { NotificationService } from './notification.service';

/** Shared services used across the app: activity log, alert settings, mail, notifications, AI. */
@Global()
@Module({
  providers: [AuditService, AlertSettingsService, MailService, NotificationService, AiService],
  exports: [AuditService, AlertSettingsService, MailService, NotificationService, AiService],
})
export class CoreModule {}
