BEGIN;

CREATE SCHEMA IF NOT EXISTS research;

CREATE TABLE IF NOT EXISTS research.import_batches (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  filename text NOT NULL,
  schema_version integer NOT NULL CHECK (schema_version = 1),
  status text NOT NULL CHECK (status IN ('pelny', 'czesciowy', 'brak_dostepu')),
  payload jsonb NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS research.entities (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  import_id bigint NOT NULL REFERENCES research.import_batches,
  external_id text NOT NULL,
  section text NOT NULL,
  name text,
  data jsonb NOT NULL,
  UNIQUE (import_id, external_id)
);

CREATE OR REPLACE VIEW research.import_entities AS
SELECT import_id, external_id, id AS entity_id FROM research.entities;

CREATE TABLE IF NOT EXISTS research.sources (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  import_id bigint NOT NULL REFERENCES research.import_batches,
  filename text NOT NULL,
  url text,
  UNIQUE NULLS NOT DISTINCT (import_id, filename, url)
);

CREATE TABLE IF NOT EXISTS research.evidence (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_id bigint NOT NULL REFERENCES research.sources,
  external_id text NOT NULL,
  fragment text NOT NULL CHECK (length(btrim(fragment)) > 0)
);

CREATE TABLE IF NOT EXISTS research.claims (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity_id bigint NOT NULL REFERENCES research.entities,
  field_path text NOT NULL,
  statement text NOT NULL,
  UNIQUE (entity_id, field_path, statement)
);

CREATE TABLE IF NOT EXISTS research.claim_evidence (
  claim_id bigint NOT NULL REFERENCES research.claims,
  evidence_id bigint NOT NULL REFERENCES research.evidence,
  PRIMARY KEY (claim_id, evidence_id)
);

CREATE TABLE IF NOT EXISTS research.relationships (
  from_entity_id bigint NOT NULL REFERENCES research.entities,
  relation text NOT NULL,
  to_entity_id bigint NOT NULL REFERENCES research.entities,
  PRIMARY KEY (from_entity_id, relation, to_entity_id)
);

CREATE TABLE IF NOT EXISTS research.aliases (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity_id bigint NOT NULL REFERENCES research.entities,
  position integer NOT NULL,
  alias text NOT NULL,
  search_key text GENERATED ALWAYS AS (lower(btrim(alias))) STORED,
  data jsonb NOT NULL,
  UNIQUE (entity_id, position)
);

CREATE TABLE IF NOT EXISTS research.verification_candidates (
  entity_id bigint PRIMARY KEY REFERENCES research.entities,
  target_entity_id bigint REFERENCES research.entities,
  statement text NOT NULL,
  reason text NOT NULL,
  status text NOT NULL
);

CREATE TABLE IF NOT EXISTS research.editorial_decisions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity_id bigint NOT NULL REFERENCES research.entities,
  alias_id bigint REFERENCES research.aliases,
  accepted boolean NOT NULL,
  note text,
  decided_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION research.import_json(document jsonb, input_filename text)
RETURNS bigint
LANGUAGE plpgsql
AS $function$
DECLARE
  batch_id bigint;
  input_section text;
  source_record jsonb;
  assertion jsonb;
  current_source_id bigint;
  current_evidence_id bigint;
  current_entity_id bigint;
  current_claim_id bigint;
BEGIN
  IF document->'schema_version' IS DISTINCT FROM '1'::jsonb
    OR jsonb_typeof(document->'analiza') IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Oczekiwano paczki JSON ze schema_version = 1';
  END IF;

  -- Serialize retries of the same JSON, including across simultaneous imports.
  PERFORM pg_advisory_xact_lock(hashtextextended(document::text, 0));
  SELECT id INTO batch_id FROM research.import_batches WHERE payload = document;
  IF FOUND THEN
    RETURN batch_id;
  END IF;

  INSERT INTO research.import_batches (filename, schema_version, status, payload)
  VALUES (input_filename, 1, document#>>'{analiza,status}', document)
  RETURNING id INTO batch_id;

  FOREACH input_section IN ARRAY ARRAY[
    'tworcy', 'kanaly', 'aktywnosci', 'serie', 'materialy', 'wydarzenia',
    'cytaty', 'pozostale_obiekty', 'statystyki', 'kandydaci_do_weryfikacji',
    'przeslanki_redakcyjne', 'decyzje_redakcyjne', 'zrodla'
  ] LOOP
    IF jsonb_typeof(document->input_section) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Oczekiwano tablicy %', input_section;
    END IF;
    IF input_section <> 'zrodla' THEN
      INSERT INTO research.entities (import_id, external_id, section, name, data)
      SELECT batch_id, item->>'id', input_section,
        coalesce(item->>'nazwa', item->>'tytul', item->>'tekst'), item
      FROM jsonb_array_elements(document->input_section) AS entries(item);
    END IF;
  END LOOP;

  INSERT INTO research.sources (import_id, filename, url)
  SELECT batch_id, item->>'nazwa', item->>'url'
  FROM jsonb_array_elements(document#>'{analiza,pliki}') AS entries(item)
  ON CONFLICT DO NOTHING;

  FOR source_record IN SELECT * FROM jsonb_array_elements(document->'zrodla') LOOP
    INSERT INTO research.sources (import_id, filename, url)
    VALUES (batch_id, source_record->>'plik', source_record->>'url')
    ON CONFLICT DO NOTHING;

    SELECT id INTO STRICT current_source_id
    FROM research.sources
    WHERE import_id = batch_id AND filename = source_record->>'plik'
      AND url IS NOT DISTINCT FROM source_record->>'url';

    IF EXISTS (
      SELECT 1 FROM research.evidence evidence
      JOIN research.sources source ON source.id = evidence.source_id
      WHERE source.import_id = batch_id AND evidence.external_id = source_record->>'id'
    ) THEN
      RAISE EXCEPTION 'Powtórzone ID dowodu %', source_record->>'id';
    END IF;

    INSERT INTO research.evidence (source_id, external_id, fragment)
    VALUES (current_source_id, source_record->>'id', source_record->>'fragment')
    RETURNING id INTO current_evidence_id;

    FOR assertion IN SELECT * FROM jsonb_array_elements(source_record->'potwierdza') LOOP
      SELECT id INTO current_entity_id FROM research.entities
      WHERE import_id = batch_id AND external_id = assertion->>'obiekt_id';
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Dowód % wskazuje nieznany obiekt %',
          source_record->>'id', assertion->>'obiekt_id';
      END IF;

      INSERT INTO research.claims (entity_id, field_path, statement)
      VALUES (current_entity_id, assertion->>'pole', assertion->>'twierdzenie')
      ON CONFLICT (entity_id, field_path, statement) DO UPDATE
        SET statement = EXCLUDED.statement
      RETURNING id INTO current_claim_id;

      INSERT INTO research.claim_evidence VALUES (current_claim_id, current_evidence_id)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;

  INSERT INTO research.aliases (entity_id, position, alias, data)
  SELECT entity.id, entry.ordinality - 1,
    CASE jsonb_typeof(entry.item)
      WHEN 'string' THEN entry.item #>> '{}'
      ELSE entry.item->>'tekst'
    END,
    entry.item
  FROM research.entities entity
  CROSS JOIN LATERAL jsonb_array_elements(entity.data->'aliasy')
    WITH ORDINALITY AS entry(item, ordinality)
  WHERE entity.import_id = batch_id;

  INSERT INTO research.relationships (from_entity_id, relation, to_entity_id)
  SELECT entity.id, edge.relation, target.id
  FROM research.entities entity
  CROSS JOIN LATERAL (
    SELECT field, entity.data->>field
    FROM unnest(ARRAY['tworca_id', 'kanal_id', 'kanal_transmisji_id', 'seria_id',
      'material_id', 'wypowiedzial', 'obiekt_id']) AS fields(field)
    UNION ALL
    SELECT 'prowadzacy', value FROM jsonb_array_elements_text(entity.data->'prowadzacy')
    UNION ALL
    SELECT 'powiazane_id', value FROM jsonb_array_elements_text(entity.data->'powiazane_id')
    UNION ALL
    SELECT 'powiazane_materialy', value FROM jsonb_array_elements_text(entity.data->'powiazane_materialy')
    UNION ALL
    SELECT 'uczestnik', item->>'tworca_id' FROM jsonb_array_elements(entity.data->'uczestnicy') AS entries(item)
    UNION ALL
    SELECT 'autor', item->>'tworca_id' FROM jsonb_array_elements(entity.data->'autorzy') AS entries(item)
  ) AS edge(relation, external_id)
  LEFT JOIN research.entities target
    ON target.import_id = batch_id AND target.external_id = edge.external_id
  WHERE entity.import_id = batch_id AND edge.external_id IS NOT NULL
  ON CONFLICT DO NOTHING;

  INSERT INTO research.verification_candidates
    (entity_id, target_entity_id, statement, reason, status)
  SELECT candidate.id, target.id, candidate.data->>'twierdzenie',
    candidate.data->>'powod', candidate.data->>'status'
  FROM research.entities candidate
  LEFT JOIN research.entities target
    ON target.import_id = batch_id AND target.external_id = candidate.data->>'obiekt_id'
  WHERE candidate.import_id = batch_id AND candidate.section = 'kandydaci_do_weryfikacji';

  RETURN batch_id;
END;
$function$;

CREATE TABLE IF NOT EXISTS research.video_imports (
  video_id text PRIMARY KEY CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  import_id bigint NOT NULL UNIQUE REFERENCES research.import_batches
);

CREATE OR REPLACE FUNCTION research.find_video_import(identifier text)
RETURNS bigint
LANGUAGE sql STABLE
AS $function$
  SELECT coalesce(
    (SELECT item.import_id FROM research.video_imports AS item WHERE item.video_id = identifier),
    (
      SELECT min(batch.id)
      FROM research.import_batches batch
      JOIN research.sources source ON source.import_id = batch.id
      WHERE batch.status = 'pelny'
        AND source.url IN (
          'https://www.youtube.com/watch?v=' || identifier,
          'https://youtube.com/watch?v=' || identifier,
          'https://youtu.be/' || identifier
        )
        AND CASE WHEN jsonb_typeof(batch.payload#>'{analiza,pliki}') = 'array'
          THEN jsonb_array_length(batch.payload#>'{analiza,pliki}') = 1 ELSE false END
    )
  );
$function$;

CREATE OR REPLACE FUNCTION research.import_video(document jsonb, input_filename text, identifier text)
RETURNS bigint
LANGUAGE plpgsql
AS $function$
DECLARE
  batch_id bigint;
BEGIN
  IF identifier !~ '^[A-Za-z0-9_-]{11}$' OR identifier IS NULL
    OR document#>>'{analiza,status}' IS DISTINCT FROM 'pelny'
    OR jsonb_array_length(document#>'{analiza,pliki}') IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'Import filmu wymaga ID YouTube i pełnej paczki z jednym plikiem';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('research:video:' || identifier, 0));
  batch_id := research.find_video_import(identifier);
  IF batch_id IS NOT NULL THEN
    RETURN batch_id;
  END IF;

  batch_id := research.import_json(document, input_filename);
  INSERT INTO research.video_imports (video_id, import_id) VALUES (identifier, batch_id);
  RETURN batch_id;
END;
$function$;

COMMIT;
