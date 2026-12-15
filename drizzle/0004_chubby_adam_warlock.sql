CREATE TABLE "series" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"normalized_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "series_known_volumes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"series_id" uuid NOT NULL,
	"title" text NOT NULL,
	"authors" text[] DEFAULT '{}'::text[] NOT NULL,
	"volume_number" numeric(6, 2),
	"isbn" text,
	"cover_url" text,
	"external_rating" numeric(3, 2),
	"external_ratings_count" integer,
	"dismissed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "series_id" uuid;--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "series_volume" numeric(6, 2);--> statement-breakpoint
ALTER TABLE "series_known_volumes" ADD CONSTRAINT "series_known_volumes_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "series_normalized_name_unique" ON "series" USING btree ("normalized_name");--> statement-breakpoint
CREATE INDEX "series_known_volumes_series_id_idx" ON "series_known_volumes" USING btree ("series_id");--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "books_series_id_idx" ON "books" USING btree ("series_id");