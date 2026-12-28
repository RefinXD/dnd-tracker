DROP INDEX `users_email`;--> statement-breakpoint
ALTER TABLE `users` RENAME COLUMN `email` TO `username`;--> statement-breakpoint
-- Two people with the same name: the later one becomes 'Sam 2'
UPDATE `users` SET `name` = `users`.`name` || ' ' || `same`.`n` FROM (SELECT `id`, row_number() OVER (PARTITION BY lower(`name`) ORDER BY `created_at`, `rowid`) AS `n` FROM `users`) AS `same` WHERE `same`.`id` = `users`.`id` AND `same`.`n` > 1;--> statement-breakpoint
UPDATE `users` SET `username` = lower(`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_username` ON `users` (`username`);
