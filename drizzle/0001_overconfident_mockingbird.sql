CREATE TABLE "portfolio_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"current_project" text DEFAULT '' NOT NULL,
	"technical_focus" text DEFAULT '' NOT NULL,
	"learning" text DEFAULT '' NOT NULL,
	"objective" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
