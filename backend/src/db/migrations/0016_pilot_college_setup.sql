ALTER TABLE `assessments` ADD `description` text;--> statement-breakpoint
ALTER TABLE `assessments` ADD `due_date` text;--> statement-breakpoint
ALTER TABLE `departments` ADD `hod_teacher_id` text REFERENCES teachers(id);--> statement-breakpoint
ALTER TABLE `enrollments` ADD `needs_review` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `otp_sessions` ADD `pending_email` text;--> statement-breakpoint
ALTER TABLE `sections` ADD `room` text;--> statement-breakpoint
ALTER TABLE `sections` ADD `floor` text;--> statement-breakpoint
CREATE UNIQUE INDEX `users_contact_email_unique` ON `users` (lower("contact_email"));