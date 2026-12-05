CREATE TABLE desks (space TEXT PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE report_photos (space TEXT NOT NULL, id TEXT NOT NULL, content_type TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY (space,id));
