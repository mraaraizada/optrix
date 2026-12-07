ALTER TABLE "SendAttempt"
  DROP CONSTRAINT "SendAttempt_mode_check",
  ADD CONSTRAINT "SendAttempt_mode_check" CHECK ("mode" IN ('capture', 'smtp', 'resend', 'emailjs'));
