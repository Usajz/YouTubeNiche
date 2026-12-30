BEGIN;

-- Install only in a database that also hosts the quiz tables from schema.sql.
CREATE TABLE IF NOT EXISTS research.review_queue (
  entity_id bigint NOT NULL REFERENCES research.entities,
  category text NOT NULL,
  answer text NOT NULL,
  report_id integer NOT NULL UNIQUE REFERENCES public.reports,
  PRIMARY KEY (entity_id, category, answer)
);

CREATE OR REPLACE FUNCTION research.queue_review(
  source_entity_id bigint, game_category text, proposed_answer text
)
RETURNS integer
LANGUAGE plpgsql
AS $function$
DECLARE
  queued_report_id integer;
  evidence_url text;
BEGIN
  IF nullif(btrim(game_category), '') IS NULL
    OR nullif(btrim(proposed_answer), '') IS NULL OR length(proposed_answer) > 80 THEN
    RAISE EXCEPTION 'Podaj kategorię i proponowaną odpowiedź (do 80 znaków)';
  END IF;

  PERFORM 1 FROM research.entities entity
  JOIN research.import_batches batch ON batch.id = entity.import_id
  WHERE entity.id = source_entity_id AND batch.status = 'pelny'
    AND entity.section IN ('tworcy', 'kanaly', 'serie', 'materialy', 'wydarzenia', 'cytaty', 'pozostale_obiekty')
  FOR UPDATE OF entity;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wymagany obiekt treściowy z pełnego importu';
  END IF;

  SELECT queue.report_id INTO queued_report_id
  FROM research.review_queue queue
  WHERE queue.entity_id = source_entity_id AND queue.category = game_category
    AND queue.answer = proposed_answer;
  IF FOUND THEN
    RETURN queued_report_id;
  END IF;

  SELECT source.url INTO evidence_url
  FROM research.claims claim
  JOIN research.claim_evidence link ON link.claim_id = claim.id
  JOIN research.evidence evidence ON evidence.id = link.evidence_id
  JOIN research.sources source ON source.id = evidence.source_id
  WHERE claim.entity_id = source_entity_id
    AND source.url ~ '^https://www\.youtube\.com/watch\?v=[A-Za-z0-9_-]{11}$'
  ORDER BY evidence.id
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Brak dowodu z linkiem YouTube dla tego obiektu';
  END IF;

  INSERT INTO public.reports (day, player, round, category, raw, link)
  VALUES (
    to_char(now() AT TIME ZONE 'Europe/Warsaw', 'YYYY-MM-DD'),
    'research:' || source_entity_id || ':' || game_category || ':' || proposed_answer,
    0, game_category, proposed_answer, evidence_url
  )
  RETURNING id INTO queued_report_id;

  INSERT INTO research.review_queue VALUES (
    source_entity_id, game_category, proposed_answer, queued_report_id
  );
  RETURN queued_report_id;
END;
$function$;

CREATE OR REPLACE VIEW research.review_status AS
SELECT queue.entity_id, queue.category, queue.answer, queue.report_id, report.decision
FROM research.review_queue queue
JOIN public.reports report ON report.id = queue.report_id;

COMMIT;
