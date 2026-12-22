// SQL text of the release at commit fa238ae. That release keeps running while the
// bootstrap upgrades the database, and may be restored after it, so its statements
// must work on the current schema. Do not update them.

/** `recordClick()` */
export const OLD_RECORD_CLICK = `
       WITH scopes(alias_id, visitor_hash) AS (
         SELECT * FROM unnest($2::integer[], $3::text[])
       ), fresh AS (
         INSERT INTO daily_unique_click_dedup
           (url_id, alias_id, bucket_date, daily_visitor_hash)
         SELECT $1, alias_id, $4, visitor_hash FROM scopes
         ON CONFLICT DO NOTHING RETURNING alias_id
       ), countries AS (
         INSERT INTO click_country_analytics
           (url_id, alias_id, bucket_date, country_code, clicks_count)
         SELECT $1, alias_id, $4, $5, 1 FROM scopes
         ON CONFLICT (url_id, alias_id, bucket_date, country_code)
         DO UPDATE SET clicks_count = click_country_analytics.clicks_count + 1,
                       updated_at = CURRENT_TIMESTAMP
       ), dimensions AS (
         INSERT INTO click_dimension_analytics
           (url_id, alias_id, bucket_date, dimension, value, clicks_count)
         SELECT $1, alias_id, $4, 'device', $12::text, 1 FROM scopes
         UNION ALL
         SELECT $1, s.alias_id, $4, 'referrer',
                CASE WHEN $13::text = 'Direct' OR seen.total < 50 OR seen.known
                     THEN $13::text ELSE 'Other' END, 1
         FROM scopes s CROSS JOIN LATERAL (
           SELECT COUNT(*) AS total, COALESCE(bool_or(value = $13::text), FALSE) AS known
           FROM click_dimension_analytics
           WHERE url_id = $1 AND alias_id = s.alias_id AND bucket_date = $4
             AND dimension = 'referrer'
         ) seen
         ON CONFLICT (url_id, alias_id, bucket_date, dimension, value)
         DO UPDATE SET clicks_count = click_dimension_analytics.clicks_count + 1
       )
       INSERT INTO click_analytics_buckets
         (url_id, alias_id, bucket_type, bucket_start, clicks_count, unique_estimated_count)
       SELECT $1, s.alias_id, b.kind, b.start_at, 1,
              CASE WHEN f.alias_id IS NULL THEN 0 ELSE 1 END
       FROM scopes s LEFT JOIN fresh f USING (alias_id)
       CROSS JOIN (VALUES ($6::text,$7::timestamptz), ($8::text,$9::timestamptz),
                          ($10::text,$11::timestamptz)) b(kind,start_at)
       ON CONFLICT (url_id, alias_id, bucket_type, bucket_start)
       DO UPDATE SET clicks_count = click_analytics_buckets.clicks_count + 1,
         unique_estimated_count = click_analytics_buckets.unique_estimated_count
           + EXCLUDED.unique_estimated_count, updated_at = CURRENT_TIMESTAMP`

/** `moveAnalytics()`, in order. Parameters: from, to, alias of the old primary code. */
export const OLD_MOVE_ANALYTICS = [
  `INSERT INTO click_analytics_buckets
         (url_id, alias_id, bucket_type, bucket_start, clicks_count, unique_estimated_count)
       SELECT $2, CASE WHEN alias_id = 0 THEN $3 ELSE alias_id END,
              bucket_type, bucket_start, clicks_count, unique_estimated_count
       FROM click_analytics_buckets WHERE url_id = $1
       ON CONFLICT (url_id, alias_id, bucket_type, bucket_start) DO UPDATE SET
         clicks_count = click_analytics_buckets.clicks_count + EXCLUDED.clicks_count,
         unique_estimated_count = click_analytics_buckets.unique_estimated_count
           + EXCLUDED.unique_estimated_count,
         updated_at = CURRENT_TIMESTAMP`,
  `INSERT INTO click_country_analytics
         (url_id, alias_id, bucket_date, country_code, clicks_count)
       SELECT $2, CASE WHEN alias_id = 0 THEN $3 ELSE alias_id END,
              bucket_date, country_code, clicks_count
       FROM click_country_analytics WHERE url_id = $1
       ON CONFLICT (url_id, alias_id, bucket_date, country_code) DO UPDATE SET
         clicks_count = click_country_analytics.clicks_count + EXCLUDED.clicks_count,
         updated_at = CURRENT_TIMESTAMP`,
  `INSERT INTO click_dimension_analytics
         (url_id, alias_id, bucket_date, dimension, value, clicks_count)
       SELECT $2, CASE WHEN alias_id = 0 THEN $3 ELSE alias_id END,
              bucket_date, dimension, value, clicks_count
       FROM click_dimension_analytics WHERE url_id = $1
       ON CONFLICT (url_id, alias_id, bucket_date, dimension, value) DO UPDATE SET
         clicks_count = click_dimension_analytics.clicks_count + EXCLUDED.clicks_count`,
]
