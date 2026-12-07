CREATE TABLE `fuel_user_permissions` (
	`user_id` text PRIMARY KEY NOT NULL,
	`permissions` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `fuel_audit` ADD `ip` text;--> statement-breakpoint
ALTER TABLE `fuel_movement` ADD `approval` text DEFAULT 'validated' NOT NULL;--> statement-breakpoint
ALTER TABLE `fuel_movement` ADD `approved_at` text;--> statement-breakpoint
ALTER TABLE `fuel_movement` ADD `approved_by` text;
--> statement-breakpoint
INSERT INTO `fuel_user_permissions` (`user_id`, `permissions`)
SELECT `id`, CASE `role`
  WHEN 'admin' THEN '["in.view","in.create","in.edit","in.delete","in.approve","out.view","out.create","out.edit","out.delete","out.approve","out.import","settings.view","settings.general","settings.price","settings.threshold","stock.view","history.view","reports.view","export.excel","export.pdf","recharge.request","assistant.use","receipts.view","receipts.manage","users.manage","permissions.manage","audit.view"]'
  WHEN 'operator' THEN '["out.view","stock.view","history.view","reports.view","export.excel","export.pdf","receipts.view","assistant.use","out.create","recharge.request"]'
  WHEN 'recharge' THEN '["out.view","stock.view","history.view","reports.view","export.excel","export.pdf","receipts.view","assistant.use","in.view","in.create"]'
  ELSE '["out.view","stock.view","history.view","reports.view","export.excel","export.pdf","receipts.view","assistant.use","in.view"]'
END FROM `user`;
