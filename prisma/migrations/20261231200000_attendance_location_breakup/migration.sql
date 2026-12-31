-- Where the hours of a finished day were spent (minutes per place). Additive: null = not worked out yet.
ALTER TABLE "AttDay" ADD COLUMN "locationBreakup" JSONB;
