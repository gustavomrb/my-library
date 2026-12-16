CREATE TABLE "dismissed_recommendations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"normalized_key" text NOT NULL,
	"title" text NOT NULL,
	"authors" text[] NOT NULL,
	"isbn" text,
	"dismissed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dismissed_recommendations_normalized_key_unique" UNIQUE("normalized_key")
);
--> statement-breakpoint
CREATE TABLE "recommendations_cache" (
	"id" uuid PRIMARY KEY NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"payload" jsonb NOT NULL,
	"library_snapshot_count" integer DEFAULT 0 NOT NULL
);
