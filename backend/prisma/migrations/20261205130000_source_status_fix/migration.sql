-- Semnox is waiting for payment/API; Thought Metrics arrives as manual uploads.
UPDATE "source_system" SET "status" = 'pending', "updated_at" = now() WHERE "code" = 'semnox';
UPDATE "source_system" SET "status" = 'access_confirmed', "updated_at" = now() WHERE "code" = 'thoughtmetrics';
