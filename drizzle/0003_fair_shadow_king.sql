CREATE TABLE "notes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"book_id" uuid NOT NULL,
	"type" text DEFAULT 'pensamento' NOT NULL,
	"content" text NOT NULL,
	"progress_ref_page" integer,
	"progress_ref_percent" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notes_type_check" CHECK ("notes"."type" IN ('pensamento', 'citacao')),
	CONSTRAINT "notes_progress_ref_page_check" CHECK ("notes"."progress_ref_page" IS NULL OR "notes"."progress_ref_page" >= 0),
	CONSTRAINT "notes_progress_ref_percent_check" CHECK ("notes"."progress_ref_percent" IS NULL OR ("notes"."progress_ref_percent" >= 0 AND "notes"."progress_ref_percent" <= 100))
);
--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notes_book_id_created_at_idx" ON "notes" USING btree ("book_id","created_at");