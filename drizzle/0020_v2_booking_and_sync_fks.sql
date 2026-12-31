ALTER TABLE "applications" ADD COLUMN "flight_group_id" uuid;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "package_option_id" uuid;--> statement-breakpoint
ALTER TABLE "vendor_sync_items" ADD COLUMN "published_flight_group_id" uuid;--> statement-breakpoint
ALTER TABLE "vendor_sync_items" ADD COLUMN "published_option_id" uuid;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_flight_group_id_umrah_flight_groups_id_fk" FOREIGN KEY ("flight_group_id") REFERENCES "public"."umrah_flight_groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_package_option_id_umrah_package_options_id_fk" FOREIGN KEY ("package_option_id") REFERENCES "public"."umrah_package_options"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_sync_items" ADD CONSTRAINT "vendor_sync_items_published_flight_group_id_umrah_flight_groups_id_fk" FOREIGN KEY ("published_flight_group_id") REFERENCES "public"."umrah_flight_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_sync_items" ADD CONSTRAINT "vendor_sync_items_published_option_id_umrah_package_options_id_fk" FOREIGN KEY ("published_option_id") REFERENCES "public"."umrah_package_options"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_app_flight_group" ON "applications" USING btree ("flight_group_id") WHERE "applications"."flight_group_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_app_package_option" ON "applications" USING btree ("package_option_id") WHERE "applications"."package_option_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_vsi_published_flight_group" ON "vendor_sync_items" USING btree ("published_flight_group_id") WHERE "vendor_sync_items"."published_flight_group_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_vsi_published_option" ON "vendor_sync_items" USING btree ("published_option_id") WHERE "vendor_sync_items"."published_option_id" IS NOT NULL;