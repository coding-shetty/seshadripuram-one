CREATE TABLE `class_group_comments` (
	`id` text PRIMARY KEY NOT NULL,
	`post_id` text NOT NULL,
	`author_user_id` text NOT NULL,
	`content` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP,
	FOREIGN KEY (`post_id`) REFERENCES `class_group_posts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `class_group_comments_post_idx` ON `class_group_comments` (`post_id`);--> statement-breakpoint
CREATE INDEX `class_group_comments_author_idx` ON `class_group_comments` (`author_user_id`);--> statement-breakpoint
CREATE TABLE `class_group_members` (
	`id` text PRIMARY KEY NOT NULL,
	`section_id` text NOT NULL,
	`teacher_id` text NOT NULL,
	`role` text DEFAULT 'SUBJECT_TEACHER' NOT NULL,
	`added_by_teacher_id` text,
	`added_at` text DEFAULT CURRENT_TIMESTAMP,
	FOREIGN KEY (`section_id`) REFERENCES `sections`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`teacher_id`) REFERENCES `teachers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`added_by_teacher_id`) REFERENCES `teachers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `class_group_members_section_teacher_unique` ON `class_group_members` (`section_id`,`teacher_id`);--> statement-breakpoint
CREATE INDEX `class_group_members_section_idx` ON `class_group_members` (`section_id`);--> statement-breakpoint
CREATE INDEX `class_group_members_teacher_idx` ON `class_group_members` (`teacher_id`);--> statement-breakpoint
CREATE TABLE `class_group_posts` (
	`id` text PRIMARY KEY NOT NULL,
	`section_id` text NOT NULL,
	`author_user_id` text NOT NULL,
	`title` text NOT NULL,
	`content` text NOT NULL,
	`attachment_url` text,
	`is_pinned` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP,
	FOREIGN KEY (`section_id`) REFERENCES `sections`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `class_group_posts_section_idx` ON `class_group_posts` (`section_id`);--> statement-breakpoint
CREATE INDEX `class_group_posts_author_idx` ON `class_group_posts` (`author_user_id`);--> statement-breakpoint
CREATE INDEX `class_group_posts_pinned_idx` ON `class_group_posts` (`section_id`,`is_pinned`);--> statement-breakpoint
CREATE TABLE `subject_resources` (
	`id` text PRIMARY KEY NOT NULL,
	`institution_id` text,
	`subject_id` text NOT NULL,
	`section_id` text,
	`uploaded_by_teacher_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`resource_type` text NOT NULL,
	`unit_number` integer,
	`file_url` text NOT NULL,
	`file_name` text NOT NULL,
	`file_size` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP,
	FOREIGN KEY (`institution_id`) REFERENCES `institutions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_id`) REFERENCES `subjects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`section_id`) REFERENCES `sections`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`uploaded_by_teacher_id`) REFERENCES `teachers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `subject_resources_subject_idx` ON `subject_resources` (`subject_id`);--> statement-breakpoint
CREATE INDEX `subject_resources_section_idx` ON `subject_resources` (`section_id`);--> statement-breakpoint
CREATE INDEX `subject_resources_type_idx` ON `subject_resources` (`resource_type`);--> statement-breakpoint
CREATE INDEX `subject_resources_unit_idx` ON `subject_resources` (`subject_id`,`unit_number`);--> statement-breakpoint
ALTER TABLE `sections` ADD `class_teacher_id` text REFERENCES teachers(id);--> statement-breakpoint
CREATE INDEX `sections_class_teacher_idx` ON `sections` (`class_teacher_id`);--> statement-breakpoint
ALTER TABLE `teachers` ADD `department` text;--> statement-breakpoint
ALTER TABLE `teachers` ADD `designation` text;