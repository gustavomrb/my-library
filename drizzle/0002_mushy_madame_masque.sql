CREATE TABLE "book_shelves" (
	"book_id" uuid NOT NULL,
	"shelf_id" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "book_shelves_book_id_shelf_id_pk" PRIMARY KEY("book_id","shelf_id")
);
--> statement-breakpoint
CREATE TABLE "shelves" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"normalized_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "book_shelves" ADD CONSTRAINT "book_shelves_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_shelves" ADD CONSTRAINT "book_shelves_shelf_id_shelves_id_fk" FOREIGN KEY ("shelf_id") REFERENCES "public"."shelves"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "book_shelves_shelf_id_idx" ON "book_shelves" USING btree ("shelf_id");--> statement-breakpoint
CREATE UNIQUE INDEX "shelves_normalized_name_unique" ON "shelves" USING btree ("normalized_name");