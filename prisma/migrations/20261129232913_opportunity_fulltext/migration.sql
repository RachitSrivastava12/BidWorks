-- Full-text search over opportunities (used by searchOpportunities via websearch_to_tsquery).
CREATE INDEX IF NOT EXISTS "Opportunity_fts_idx" ON "Opportunity" USING GIN (
  to_tsvector('english', coalesce(title,'') || ' ' || coalesce("solicitationNumber",'') || ' ' || coalesce(agency,'') || ' ' || coalesce(office,'') || ' ' || coalesce(description,''))
);
