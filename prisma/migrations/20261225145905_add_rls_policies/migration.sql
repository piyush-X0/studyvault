-- 1. Enable Row Level Security on core tables--
ALTER TABLE "Document" ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE "DocumentChunks" ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;

--policy for Document Table --
CREATE POLICY user_isolation_document ON "Document"
    FOR ALL
    USING ("userId" = NULLIF(current_setting('app.current_user_id', true), ''))
    WITH CHECK ("userId" = NULLIF(current_setting('app.current_user_id', true), ''));

--policy for DocumentChunks Table --
CREATE POLICY user_isolation_chunks ON "DocumentChunks"
    FOR ALL
    USING (
        "documentId" IN (
            SELECT id FROM "Document" 
            WHERE "userId" = NULLIF(current_setting('app.current_user_id', true), '')
        )
    )
    WITH CHECK (
        "documentId" IN (
            SELECT id FROM "Document" 
            WHERE "userId" = NULLIF(current_setting('app.current_user_id', true), '')
        )
    );