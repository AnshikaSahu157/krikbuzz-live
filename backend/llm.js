
import { pool } from './db.js';

let rateLimitedUntil = 0;
let usageTablePromise;

const DAILY_TOTAL_LIMIT = 60;
const DAILY_COMMENTARY_LIMIT = 10;
const COMMENTARY_COOLDOWN_MS = 60000;

async function ensureUsageTable() {
  if (!usageTablePromise) {
    usageTablePromise = pool.query(`
      CREATE TABLE IF NOT EXISTS ai_usage (
        usage_date DATE PRIMARY KEY DEFAULT CURRENT_DATE,
        total_requests INTEGER NOT NULL DEFAULT 0,
        commentary_requests INTEGER NOT NULL DEFAULT 0,
        last_commentary_at TIMESTAMPTZ
      )
    `);
  }

  return usageTablePromise;
}

async function reserveRequest(feature) {
  await ensureUsageTable();

  const result = await pool.query(`
    INSERT INTO ai_usage (
      usage_date,
      total_requests,
      commentary_requests,
      last_commentary_at
    )
    VALUES (
      CURRENT_DATE,
      1,
      CASE WHEN $1 = 'commentary' THEN 1 ELSE 0 END,
      CASE WHEN $1 = 'commentary' THEN NOW() ELSE NULL END
    )
    ON CONFLICT (usage_date)
    DO UPDATE SET
      total_requests = ai_usage.total_requests + 1,

      commentary_requests =
        ai_usage.commentary_requests +
        CASE WHEN $1 = 'commentary' THEN 1 ELSE 0 END,

      last_commentary_at =
        CASE
          WHEN $1 = 'commentary' THEN NOW()
          ELSE ai_usage.last_commentary_at
        END

    WHERE
      ai_usage.total_requests < $2
      AND (
        $1 <> 'commentary'
        OR (
          ai_usage.commentary_requests < $3
          AND (
            ai_usage.last_commentary_at IS NULL
            OR ai_usage.last_commentary_at <=
              NOW() - ($4 * INTERVAL '1 millisecond')
          )
        )
      )

    RETURNING total_requests, commentary_requests
  `, [
    feature,
    DAILY_TOTAL_LIMIT,
    DAILY_COMMENTARY_LIMIT,
    COMMENTARY_COOLDOWN_MS
  ]);

  return result.rows[0] || null;
}

function getRetryDelay(res, errorText = '') {
  const retryAfter = res.headers.get('retry-after');

  if (retryAfter) {
    const seconds = Number(retryAfter);

    if (Number.isFinite(seconds) && seconds > 0) {
      return seconds * 1000;
    }

    const date = Date.parse(retryAfter);

    if (!Number.isNaN(date)) {
      return Math.max(1000, date - Date.now());
    }
  }

  const resetHeaders = [
    res.headers.get('x-ratelimit-reset-tokens'),
    res.headers.get('x-ratelimit-reset-requests')
  ].filter(Boolean);

  if (resetHeaders.length) {
    const delays = resetHeaders.map(value => {
      const match = value.match(/(\d+(?:\.\d+)?)(ms|s|m|h)/);

      if (!match) return 0;

      const amount = Number(match[1]);

      return amount * (
        match[2] === 'ms' ? 1 :
        match[2] === 's' ? 1000 :
        match[2] === 'm' ? 60000 :
        3600000
      );
    }).filter(delay => delay > 0);

    if (delays.length) return Math.max(...delays);
  }

  const text = errorText.toLowerCase();

  if (
    text.includes('daily') ||
    text.includes('per day') ||
    text.includes('quota')
  ) {
    return 60 * 60 * 1000;
  }

  return 60 * 1000;
}

export async function askLLM(system, text, feature = 'general') {
  console.log('ASKLLM CALLED:', feature);

  const { LLM_KEY, LLM_MODEL } = process.env;

  console.log('LLM CONFIG:', {
    hasKey: Boolean(LLM_KEY),
    model: LLM_MODEL || 'MISSING'
  });

  if (!LLM_KEY || !LLM_MODEL) return null;

  if (Date.now() < rateLimitedUntil) return null;

  try {
    const usage = await reserveRequest(feature);

    if (!usage) {
      console.warn(`Groq daily budget reached or cooldown active: ${feature}`);
      return null;
    }

    const res = await fetch(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${LLM_KEY}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({
          model: LLM_MODEL,
          temperature: 0,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: text }
          ]
        }),
        signal: AbortSignal.timeout(15000)
      }
    );

    if (res.status === 429) {
      const errorText = await res.text();
      const delay = getRetryDelay(res, errorText);

      rateLimitedUntil = Date.now() + delay;

      console.warn(
        `Groq rate limit reached. AI paused for approximately ${Math.ceil(delay / 60000)} minute(s).`
      );

      return null;
    }

    if (!res.ok) {
      const errorText = await res.text();
      throw new Error(`Groq API ${res.status}: ${errorText}`);
    }

    const data = await res.json();

    return data.choices?.[0]?.message?.content?.trim() || null;

  } catch (error) {
    if (
      error.name === 'TimeoutError' ||
      error.name === 'AbortError'
    ) {
      console.warn('Groq request timed out.');
    } else {
      console.error('LLM error:', error.message);
    }

    return null;
  }
}
