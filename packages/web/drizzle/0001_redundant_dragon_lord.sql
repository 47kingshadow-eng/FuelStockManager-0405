CREATE TABLE `fuel_station_receipt_movement` (
	`receipt_id` text NOT NULL,
	`movement_id` text NOT NULL,
	PRIMARY KEY(`receipt_id`, `movement_id`),
	FOREIGN KEY (`receipt_id`) REFERENCES `fuel_station_receipt`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`movement_id`) REFERENCES `fuel_movement`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `receipt_movement_id` ON `fuel_station_receipt_movement` (`movement_id`);--> statement-breakpoint
CREATE TABLE `fuel_station_receipt` (
	`id` text PRIMARY KEY NOT NULL,
	`storage_key` text NOT NULL,
	`filename` text NOT NULL,
	`mime` text NOT NULL,
	`size` integer NOT NULL,
	`created_at` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor` text NOT NULL,
	FOREIGN KEY (`actor_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
