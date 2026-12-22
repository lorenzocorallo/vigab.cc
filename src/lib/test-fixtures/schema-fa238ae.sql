-- DATABASE_BOOTSTRAP_SQL as it was at commit fa238ae, before the analytics tables lost
-- their id and created_at columns. Used by schema-upgrade.test.ts; do not update it.

  CREATE TABLE IF NOT EXISTS urls (
    id SERIAL PRIMARY KEY,
    is_custom BOOLEAN NOT NULL DEFAULT FALSE,
    original_url TEXT NOT NULL,
    short_code VARCHAR(25) UNIQUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    click_count INTEGER DEFAULT 0,
    is_starred BOOLEAN NOT NULL DEFAULT FALSE,
    tag VARCHAR(50) DEFAULT NULL,
    last_clicked_at TIMESTAMP WITH TIME ZONE DEFAULT NULL
  );

  
CREATE TABLE IF NOT EXISTS bio_pages (
  id            SERIAL PRIMARY KEY,
  is_root       BOOLEAN NOT NULL DEFAULT FALSE,
  is_published  BOOLEAN NOT NULL DEFAULT FALSE,
  layout_mode   VARCHAR(8)  NOT NULL DEFAULT 'bento'
    CONSTRAINT bio_pages_layout_chk CHECK (layout_mode IN ('bento', 'list')),
  theme_preset  VARCHAR(24) NOT NULL DEFAULT 'minimal-dark'
    CONSTRAINT bio_pages_theme_chk CHECK (theme_preset IN
      ('minimal-dark', 'clean-light', 'warm-editorial', 'frosted-glass', 'neo-brutal', 'terminal', 'synthwave', 'forest', 'ember', 'liquid', 'horizon', 'headline', 'pearl', 'ambient')),
  accent_color  CHAR(7)
    CONSTRAINT bio_pages_accent_chk CHECK (accent_color ~ '^#[0-9a-fA-F]{6}$'),
  lang          VARCHAR(8)   NOT NULL DEFAULT 'it',
  display_name  VARCHAR(100) NOT NULL,
  badge_text    VARCHAR(80),
  bio           TEXT NOT NULL DEFAULT ''
    CONSTRAINT bio_pages_bio_len_chk CHECK (char_length(bio) <= 500),
  avatar_url    TEXT,
  avatar_alt    VARCHAR(140) NOT NULL DEFAULT '',
  style         JSONB NOT NULL DEFAULT '{}'::jsonb,
  vcard         JSONB,
  -- NULL for the main page, which lives at /
  slug          VARCHAR(25),
  -- The texts in a second language
  translation   JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Al massimo una pagina radice
CREATE UNIQUE INDEX IF NOT EXISTS idx_bio_pages_single_root
  ON bio_pages (is_root) WHERE is_root;

CREATE TABLE IF NOT EXISTS bio_blocks (
  id          SERIAL PRIMARY KEY,
  page_id     INTEGER NOT NULL REFERENCES bio_pages(id) ON DELETE CASCADE,
  block_type  VARCHAR(16) NOT NULL
    CONSTRAINT bio_blocks_type_chk CHECK (block_type IN
      ('link', 'section', 'text', 'social', 'copy', 'image',
       'embed', 'countdown', 'feed', 'experience')),
  bento_size  VARCHAR(4) NOT NULL DEFAULT '2x1'
    CONSTRAINT bio_blocks_size_chk CHECK (bento_size IN ('1x1', '2x1', '1x2', '2x2', '4x1')),
  position    INTEGER NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  starts_at   TIMESTAMPTZ,
  ends_at     TIMESTAMPTZ,
  url_id      INTEGER CONSTRAINT bio_blocks_url_fk REFERENCES urls(id) ON DELETE RESTRICT,
  direct_url  TEXT,
  title       VARCHAR(80)  NOT NULL DEFAULT '',
  subtitle    VARCHAR(140),
  content     TEXT
    CONSTRAINT bio_blocks_content_len_chk CHECK (content IS NULL OR char_length(content) <= 1000),
  icon_key    VARCHAR(40),
  image_url   TEXT,
  image_alt   VARCHAR(140),
  color       CHAR(7)
    CONSTRAINT bio_blocks_color_chk CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  event_at    TIMESTAMPTZ,
  -- When an experience took place, in free words
  period      VARCHAR(60),
  translation JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT bio_blocks_schedule_chk
    CHECK (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at),
  -- Un blocco non può avere due destinazioni
  CONSTRAINT bio_blocks_single_target_chk
    CHECK (url_id IS NULL OR direct_url IS NULL),
  -- link e social devono avere una destinazione
  CONSTRAINT bio_blocks_target_required_chk
    CHECK (block_type NOT IN ('link', 'social') OR url_id IS NOT NULL OR direct_url IS NOT NULL),
  -- section, text e copy non hanno destinazione
  CONSTRAINT bio_blocks_target_forbidden_chk
    CHECK (block_type NOT IN ('section', 'text', 'copy') OR (url_id IS NULL AND direct_url IS NULL)),
  -- Riordino in un'unica transazione senza collisioni intermedie
  CONSTRAINT bio_blocks_position_uq
    UNIQUE (page_id, position) DEFERRABLE INITIALLY DEFERRED
);

-- Serve anche al controllo ON DELETE RESTRICT quando si cancella un URL
CREATE INDEX IF NOT EXISTS idx_bio_blocks_url_id ON bio_blocks (url_id);

-- Uploaded avatars and card images, served from /bio-assets/<name>
CREATE TABLE IF NOT EXISTS bio_assets (
  name        VARCHAR(40) PRIMARY KEY,
  data        BYTEA NOT NULL
    CONSTRAINT bio_assets_size_chk CHECK (octet_length(data) <= 1048576),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Aggregated page views; the dedup table holds rotating daily hashes only
CREATE TABLE IF NOT EXISTS bio_page_views (
  page_id      INTEGER NOT NULL REFERENCES bio_pages(id) ON DELETE CASCADE,
  bucket_date  DATE NOT NULL,
  views_count  INTEGER NOT NULL DEFAULT 0,
  unique_estimated_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (page_id, bucket_date)
);
-- The same views by where they came from, kind of device and country
CREATE TABLE IF NOT EXISTS bio_view_dimensions (
  page_id      INTEGER NOT NULL REFERENCES bio_pages(id) ON DELETE CASCADE,
  bucket_date  DATE NOT NULL,
  dimension    VARCHAR(10) NOT NULL
    CONSTRAINT bio_view_dimensions_chk CHECK (dimension IN ('source', 'device', 'country')),
  value        VARCHAR(100) NOT NULL,
  views_count  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (page_id, bucket_date, dimension, value)
);
CREATE TABLE IF NOT EXISTS bio_page_view_dedup (
  page_id      INTEGER NOT NULL REFERENCES bio_pages(id) ON DELETE CASCADE,
  bucket_date  DATE NOT NULL,
  daily_visitor_hash CHAR(64) NOT NULL,
  PRIMARY KEY (page_id, bucket_date, daily_visitor_hash)
);

-- Daily clicks per block, sent by the public page. block_id has no foreign key
-- so the page total survives a deleted block. is_direct marks clicks that did
-- not go through a short link, which counts its own clicks.
CREATE TABLE IF NOT EXISTS bio_block_clicks (
  page_id      INTEGER NOT NULL REFERENCES bio_pages(id) ON DELETE CASCADE,
  block_id     INTEGER NOT NULL,
  bucket_date  DATE NOT NULL,
  is_direct    BOOLEAN NOT NULL,
  clicks_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (block_id, bucket_date, is_direct)
);

-- Compatibility changes for databases created before these options existed
ALTER TABLE bio_pages ADD COLUMN IF NOT EXISTS style JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE bio_pages ADD COLUMN IF NOT EXISTS vcard JSONB;
ALTER TABLE bio_blocks ADD COLUMN IF NOT EXISTS color CHAR(7)
  CONSTRAINT bio_blocks_color_chk CHECK (color ~ '^#[0-9a-fA-F]{6}$');
ALTER TABLE bio_pages DROP CONSTRAINT IF EXISTS bio_pages_theme_chk;
ALTER TABLE bio_pages ADD CONSTRAINT bio_pages_theme_chk CHECK (theme_preset IN
  ('minimal-dark', 'clean-light', 'warm-editorial', 'frosted-glass', 'neo-brutal', 'terminal', 'synthwave', 'forest', 'ember', 'liquid', 'horizon', 'headline', 'pearl', 'ambient'));
ALTER TABLE bio_blocks DROP CONSTRAINT IF EXISTS bio_blocks_size_chk;
ALTER TABLE bio_blocks ADD CONSTRAINT bio_blocks_size_chk
  CHECK (bento_size IN ('1x1', '2x1', '1x2', '2x2', '4x1'));
ALTER TABLE bio_pages ADD COLUMN IF NOT EXISTS slug VARCHAR(25);
ALTER TABLE bio_pages ADD COLUMN IF NOT EXISTS translation JSONB;
ALTER TABLE bio_blocks ADD COLUMN IF NOT EXISTS event_at TIMESTAMPTZ;
ALTER TABLE bio_blocks ADD COLUMN IF NOT EXISTS translation JSONB;
ALTER TABLE bio_blocks ADD COLUMN IF NOT EXISTS period VARCHAR(60);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bio_pages_slug ON bio_pages (slug);
ALTER TABLE bio_pages DROP CONSTRAINT IF EXISTS bio_pages_slug_chk;
ALTER TABLE bio_pages ADD CONSTRAINT bio_pages_slug_chk
  CHECK (is_root = (slug IS NULL));
ALTER TABLE bio_blocks DROP CONSTRAINT IF EXISTS bio_blocks_type_chk;
ALTER TABLE bio_blocks ADD CONSTRAINT bio_blocks_type_chk
  CHECK (block_type IN ('link', 'section', 'text', 'social', 'copy', 'image',
       'embed', 'countdown', 'feed', 'experience'));
ALTER TABLE bio_blocks DROP CONSTRAINT IF EXISTS bio_blocks_extra_types_chk;
ALTER TABLE bio_blocks ADD CONSTRAINT bio_blocks_extra_types_chk CHECK (
  (block_type NOT IN ('embed', 'feed') OR (direct_url IS NOT NULL AND url_id IS NULL))
  AND (block_type = 'countdown') = (event_at IS NOT NULL));


  -- Compatibility additions for databases created before these columns existed
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS is_starred BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS tag VARCHAR(50) DEFAULT NULL;
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS last_clicked_at TIMESTAMP WITH TIME ZONE DEFAULT NULL;

  -- Online window, click limit and password. NULL means "no restriction".
  -- limited_clicks counts only the clicks taken since the limit was set.
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS active_from TIMESTAMPTZ;
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS fallback_url TEXT;
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS max_clicks INTEGER
    CONSTRAINT urls_max_clicks_chk CHECK (max_clicks > 0);
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS limited_clicks INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS password_hash TEXT;

  -- Last check of the destination by the daily job. check_error is NULL when it
  -- answered; check_failures counts the failed checks in a row.
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS checked_at TIMESTAMPTZ;
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS check_status INTEGER;
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS check_error TEXT;
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS check_failures INTEGER NOT NULL DEFAULT 0;

  -- Card shown to link preview crawlers, and other destinations by country and
  -- device: [{"countries": ["IT"], "devices": ["Mobile"], "url": "..."}].
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS og_title VARCHAR(200);
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS og_description VARCHAR(300);
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS og_image TEXT;
  ALTER TABLE urls ADD COLUMN IF NOT EXISTS targets JSONB NOT NULL DEFAULT '[]'::jsonb;

  -- API tokens. Only the SHA-256 of a token is stored; revoking deletes the row.
  CREATE TABLE IF NOT EXISTS api_tokens (
    id SERIAL PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    hint CHAR(4) NOT NULL,
    scopes TEXT[] NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMPTZ,
    last_used_at TIMESTAMPTZ
  );

  -- Password rate limit, in 15-minute windows. visitor is a rotating daily
  -- HMAC of the IP, or 'all' for the total of the link. Purged after a day.
  CREATE TABLE IF NOT EXISTS url_password_attempts (
    url_id INTEGER NOT NULL REFERENCES urls(id) ON DELETE CASCADE,
    visitor VARCHAR(64) NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (url_id, visitor, window_start)
  );

  CREATE INDEX IF NOT EXISTS idx_created_at ON urls(created_at);
  CREATE INDEX IF NOT EXISTS idx_updated_at ON urls(updated_at);
  CREATE INDEX IF NOT EXISTS idx_click_count ON urls(click_count);
  CREATE INDEX IF NOT EXISTS idx_is_starred ON urls(is_starred);

  CREATE TABLE IF NOT EXISTS url_aliases (
    id SERIAL PRIMARY KEY,
    url_id INTEGER NOT NULL REFERENCES urls(id) ON DELETE CASCADE,
    alias_code VARCHAR(25) UNIQUE NOT NULL,
    click_count INTEGER DEFAULT 0 NOT NULL,
    last_clicked_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  );

  ALTER TABLE url_aliases ADD COLUMN IF NOT EXISTS click_count INTEGER DEFAULT 0 NOT NULL;
  ALTER TABLE url_aliases ADD COLUMN IF NOT EXISTS last_clicked_at TIMESTAMP WITH TIME ZONE DEFAULT NULL;

  CREATE INDEX IF NOT EXISTS idx_alias_url_id_created_at ON url_aliases(url_id, created_at);

  CREATE TABLE IF NOT EXISTS url_tags (
    url_id INTEGER NOT NULL REFERENCES urls(id) ON DELETE CASCADE,
    tag_name VARCHAR(50) NOT NULL,
    PRIMARY KEY (url_id, tag_name)
  );
  CREATE INDEX IF NOT EXISTS idx_url_tags_tag_name ON url_tags(tag_name);

  -- Migrate any legacy single-tag values into url_tags (idempotent)
  INSERT INTO url_tags (url_id, tag_name)
  SELECT id, tag FROM urls WHERE tag IS NOT NULL
  ON CONFLICT DO NOTHING;

  
  CREATE TABLE IF NOT EXISTS click_analytics_buckets (
    id SERIAL PRIMARY KEY,
    url_id INTEGER NOT NULL REFERENCES urls(id) ON DELETE CASCADE,
    alias_id INTEGER NOT NULL DEFAULT 0,
    bucket_type VARCHAR(5) NOT NULL,
    bucket_start TIMESTAMP WITH TIME ZONE NOT NULL,
    clicks_count INTEGER NOT NULL DEFAULT 0,
    unique_estimated_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (url_id, alias_id, bucket_type, bucket_start)
  );
  CREATE INDEX IF NOT EXISTS idx_click_buckets_url ON click_analytics_buckets(url_id);

  CREATE TABLE IF NOT EXISTS click_country_analytics (
    id SERIAL PRIMARY KEY,
    url_id INTEGER NOT NULL REFERENCES urls(id) ON DELETE CASCADE,
    alias_id INTEGER NOT NULL DEFAULT 0,
    bucket_date DATE NOT NULL,
    country_code VARCHAR(16) NOT NULL,
    clicks_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (url_id, alias_id, bucket_date, country_code)
  );
  CREATE INDEX IF NOT EXISTS idx_click_country_url ON click_country_analytics(url_id);

  -- Daily clicks per referring host name and per kind of device. The two are
  -- counted apart, so they cannot be combined into a description of a visitor.
  CREATE TABLE IF NOT EXISTS click_dimension_analytics (
    url_id INTEGER NOT NULL REFERENCES urls(id) ON DELETE CASCADE,
    alias_id INTEGER NOT NULL DEFAULT 0,
    bucket_date DATE NOT NULL,
    dimension VARCHAR(8) NOT NULL
      CONSTRAINT click_dimension_chk CHECK (dimension IN ('referrer', 'device')),
    value VARCHAR(100) NOT NULL,
    clicks_count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (url_id, alias_id, bucket_date, dimension, value)
  );

  -- Short-lived dedup table: the ONLY place a (hashed) visitor identifier lives.
  -- daily_visitor_hash = HMAC-SHA256(secret, scope + UTC-date + IP + UA); it
  -- rotates every day and is purged after ~24-48h. No raw IP/UA is stored.
  CREATE TABLE IF NOT EXISTS daily_unique_click_dedup (
    id SERIAL PRIMARY KEY,
    url_id INTEGER NOT NULL REFERENCES urls(id) ON DELETE CASCADE,
    alias_id INTEGER NOT NULL DEFAULT 0,
    bucket_date DATE NOT NULL,
    daily_visitor_hash CHAR(64) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (url_id, alias_id, bucket_date, daily_visitor_hash)
  );
  CREATE INDEX IF NOT EXISTS idx_dedup_bucket_date ON daily_unique_click_dedup(bucket_date);

