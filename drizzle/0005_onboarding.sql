ALTER TABLE `invites` ADD `character_id` text REFERENCES characters(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `users` ADD `hidden` text;