ALTER TABLE `change_requests` ADD `imported` text;--> statement-breakpoint
UPDATE `entries` SET `type` = 'species' WHERE `type` = 'race';--> statement-breakpoint
UPDATE `entries` SET `type` = 'lineage' WHERE `type` = 'subrace';--> statement-breakpoint
DELETE FROM `characters` WHERE `is_sample` = 1 AND json_extract(`build`, '$.version') = 1;--> statement-breakpoint
UPDATE `campaigns` SET `ruleset` = '2024', `options` = json_object('multiclassing', json(CASE WHEN json_extract(`options`, '$.multiclassing') = 0 THEN 'false' ELSE 'true' END));
