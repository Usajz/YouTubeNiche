BEGIN;

CREATE SCHEMA IF NOT EXISTS catalog;

-- A partial date is stored as supplied. Its lower and upper bounds are
-- used only for chronological checks and overlap queries.
CREATE OR REPLACE FUNCTION catalog.date_bound(value text, upper_bound boolean DEFAULT false)
RETURNS date
LANGUAGE plpgsql IMMUTABLE STRICT
AS $function$
DECLARE
  boundary date;
BEGIN
  IF value !~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$' THEN
    RAISE EXCEPTION 'Data musi mieć format YYYY, YYYY-MM albo YYYY-MM-DD: %', value;
  END IF;
  boundary := make_date(
    left(value, 4)::integer,
    CASE WHEN length(value) >= 7 THEN substring(value FROM 6 FOR 2)::integer ELSE 1 END,
    CASE WHEN length(value) = 10 THEN right(value, 2)::integer ELSE 1 END
  );
  IF upper_bound THEN
    RETURN (boundary + CASE length(value)
      WHEN 4 THEN interval '1 year'
      WHEN 7 THEN interval '1 month'
      ELSE interval '1 day'
    END)::date;
  END IF;
  RETURN boundary;
END;
$function$;

CREATE OR REPLACE FUNCTION catalog.active_window(started_on text, ended_on text)
RETURNS daterange
LANGUAGE sql IMMUTABLE
AS $function$
  SELECT daterange(catalog.date_bound(started_on), catalog.date_bound(ended_on, true), '[)');
$function$;

CREATE TABLE IF NOT EXISTS catalog.objects (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN (
    'game', 'creator', 'series', 'channel', 'group', 'work', 'event', 'quote', 'other'
  )),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  description text,
  UNIQUE (kind, slug),
  UNIQUE (id, kind)
);

CREATE TABLE IF NOT EXISTS catalog.games (
  id bigint PRIMARY KEY,
  kind text GENERATED ALWAYS AS ('game'::text) STORED,
  release_on text,
  CHECK (release_on IS NULL OR catalog.date_bound(release_on) IS NOT NULL),
  FOREIGN KEY (id, kind) REFERENCES catalog.objects (id, kind)
);

CREATE TABLE IF NOT EXISTS catalog.creators (
  id bigint PRIMARY KEY,
  kind text GENERATED ALWAYS AS ('creator'::text) STORED,
  public_full_name text,
  FOREIGN KEY (id, kind) REFERENCES catalog.objects (id, kind)
);

CREATE TABLE IF NOT EXISTS catalog.channels (
  id bigint PRIMARY KEY,
  kind text GENERATED ALWAYS AS ('channel'::text) STORED,
  platform text,
  platform_channel_id text,
  url text,
  FOREIGN KEY (id, kind) REFERENCES catalog.objects (id, kind),
  CHECK (platform_channel_id IS NULL OR platform IS NOT NULL),
  UNIQUE (platform, platform_channel_id)
);

CREATE TABLE IF NOT EXISTS catalog.series (
  id bigint PRIMARY KEY,
  kind text GENERATED ALWAYS AS ('series'::text) STORED,
  started_on text,
  ended_on text,
  active_during daterange GENERATED ALWAYS AS (catalog.active_window(started_on, ended_on)) STORED,
  status text NOT NULL DEFAULT 'unknown' CHECK (status IN ('unknown', 'planned', 'active', 'ended', 'paused')),
  format text,
  FOREIGN KEY (id, kind) REFERENCES catalog.objects (id, kind),
  CHECK (NOT isempty(active_during))
);

CREATE TABLE IF NOT EXISTS catalog.aliases (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  object_id bigint NOT NULL REFERENCES catalog.objects,
  alias text NOT NULL CHECK (length(btrim(alias)) > 0),
  active_from text,
  active_to text,
  active_during daterange GENERATED ALWAYS AS (catalog.active_window(active_from, active_to)) STORED,
  accepted_for_game boolean NOT NULL DEFAULT false,
  CHECK (NOT isempty(active_during)),
  UNIQUE NULLS NOT DISTINCT (object_id, alias, active_from, active_to)
);

CREATE TABLE IF NOT EXISTS catalog.roles (
  code text PRIMARY KEY CHECK (code ~ '^[a-z]+(_[a-z]+)*$'),
  label text NOT NULL
);

INSERT INTO catalog.roles (code, label) VALUES
  ('host', 'prowadzący'), ('participant', 'uczestnik'), ('guest', 'gość'),
  ('player', 'gracz'), ('streamer', 'streamer'), ('creator', 'autor'),
  ('producer', 'producent'), ('editor', 'montażysta'),
  ('concept', 'pomysłodawca'), ('organizer', 'organizator'), ('owner', 'właściciel')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS catalog.series_games (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  series_id bigint NOT NULL REFERENCES catalog.series,
  game_id bigint NOT NULL REFERENCES catalog.games,
  started_on text,
  ended_on text,
  active_during daterange GENERATED ALWAYS AS (catalog.active_window(started_on, ended_on)) STORED,
  relationship text NOT NULL DEFAULT 'featured' CHECK (relationship IN ('main', 'featured', 'mentioned')),
  CHECK (NOT isempty(active_during)),
  UNIQUE NULLS NOT DISTINCT (series_id, game_id, relationship, started_on, ended_on)
);

CREATE TABLE IF NOT EXISTS catalog.series_creators (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  series_id bigint NOT NULL REFERENCES catalog.series,
  creator_id bigint NOT NULL REFERENCES catalog.creators,
  role_code text NOT NULL REFERENCES catalog.roles,
  started_on text,
  ended_on text,
  active_during daterange GENERATED ALWAYS AS (catalog.active_window(started_on, ended_on)) STORED,
  CHECK (NOT isempty(active_during)),
  UNIQUE NULLS NOT DISTINCT (series_id, creator_id, role_code, started_on, ended_on)
);

CREATE TABLE IF NOT EXISTS catalog.series_channels (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  series_id bigint NOT NULL REFERENCES catalog.series,
  channel_id bigint NOT NULL REFERENCES catalog.channels,
  usage text NOT NULL DEFAULT 'published' CHECK (usage IN ('published', 'streamed', 'archived')),
  UNIQUE (series_id, channel_id, usage)
);

CREATE TABLE IF NOT EXISTS catalog.creator_channels (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  creator_id bigint NOT NULL REFERENCES catalog.creators,
  channel_id bigint NOT NULL REFERENCES catalog.channels,
  role_code text NOT NULL REFERENCES catalog.roles,
  started_on text,
  ended_on text,
  active_during daterange GENERATED ALWAYS AS (catalog.active_window(started_on, ended_on)) STORED,
  CHECK (NOT isempty(active_during)),
  UNIQUE NULLS NOT DISTINCT (creator_id, channel_id, role_code, started_on, ended_on)
);

-- An independently sourced activity. A series credit does not imply
-- that the credited person played or streamed every game in that series.
CREATE TABLE IF NOT EXISTS catalog.creator_game_activities (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  creator_id bigint NOT NULL REFERENCES catalog.creators,
  game_id bigint NOT NULL REFERENCES catalog.games,
  channel_id bigint REFERENCES catalog.channels,
  activity text NOT NULL CHECK (activity IN ('played', 'streamed', 'published', 'covered', 'organized')),
  started_on text,
  ended_on text,
  active_during daterange GENERATED ALWAYS AS (catalog.active_window(started_on, ended_on)) STORED,
  CHECK (NOT isempty(active_during)),
  UNIQUE NULLS NOT DISTINCT (creator_id, game_id, channel_id, activity, started_on, ended_on)
);

-- An editorially verified match, many occurrences to one catalog object.
CREATE TABLE IF NOT EXISTS catalog.source_matches (
  research_entity_id bigint PRIMARY KEY REFERENCES research.entities,
  object_id bigint NOT NULL REFERENCES catalog.objects,
  matched_by text NOT NULL DEFAULT current_user,
  matched_at timestamptz NOT NULL DEFAULT now()
);

-- Evidence for a property such as started_on or for an individual relation.
CREATE TABLE IF NOT EXISTS catalog.support (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  claim_id bigint NOT NULL REFERENCES research.claims,
  field text NOT NULL DEFAULT 'record' CHECK (length(btrim(field)) > 0),
  object_id bigint REFERENCES catalog.objects,
  alias_id bigint REFERENCES catalog.aliases,
  series_game_id bigint REFERENCES catalog.series_games,
  series_creator_id bigint REFERENCES catalog.series_creators,
  series_channel_id bigint REFERENCES catalog.series_channels,
  creator_channel_id bigint REFERENCES catalog.creator_channels,
  creator_game_activity_id bigint REFERENCES catalog.creator_game_activities,
  CHECK (num_nonnulls(object_id, alias_id, series_game_id, series_creator_id,
    series_channel_id, creator_channel_id, creator_game_activity_id) = 1),
  UNIQUE NULLS NOT DISTINCT (claim_id, field, object_id, alias_id, series_game_id,
    series_creator_id, series_channel_id, creator_channel_id, creator_game_activity_id)
);

CREATE INDEX IF NOT EXISTS catalog_source_matches_object ON catalog.source_matches (object_id);
CREATE INDEX IF NOT EXISTS catalog_series_games_game ON catalog.series_games (game_id, series_id);
CREATE INDEX IF NOT EXISTS catalog_series_creators_creator ON catalog.series_creators (creator_id, series_id);
CREATE INDEX IF NOT EXISTS catalog_creator_game_activities_game ON catalog.creator_game_activities (game_id, creator_id);

CREATE OR REPLACE VIEW catalog.game_series_creators AS
SELECT
  game.id AS game_id, game.name AS game, game.slug AS game_slug,
  show.id AS series_id, show.name AS series, show.slug AS series_slug,
  series.started_on AS series_started_on, series.ended_on AS series_ended_on,
  series.status AS series_status, game_link.relationship,
  creator.id AS creator_id, creator.name AS creator,
  credit.role_code, roles.label AS role,
  credit.started_on AS participation_started_on, credit.ended_on AS participation_ended_on,
  game_link.started_on AS game_started_on, game_link.ended_on AS game_ended_on
FROM catalog.series_games game_link
JOIN catalog.objects game ON game.id = game_link.game_id
JOIN catalog.series series ON series.id = game_link.series_id
JOIN catalog.objects show ON show.id = series.id
LEFT JOIN catalog.series_creators credit ON credit.series_id = series.id
  AND credit.active_during && (game_link.active_during * series.active_during)
LEFT JOIN catalog.objects creator ON creator.id = credit.creator_id
LEFT JOIN catalog.roles roles ON roles.code = credit.role_code
WHERE game_link.relationship IN ('main', 'featured')
  AND game_link.active_during && series.active_during;

CREATE OR REPLACE VIEW catalog.evidence AS
SELECT support.*, claim.statement, claim.field_path AS source_field,
  evidence.fragment, source.filename, source.url
FROM catalog.support support
JOIN research.claims claim ON claim.id = support.claim_id
JOIN research.claim_evidence link ON link.claim_id = claim.id
JOIN research.evidence evidence ON evidence.id = link.evidence_id
JOIN research.sources source ON source.id = evidence.source_id;

COMMIT;
