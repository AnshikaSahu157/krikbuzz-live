
let rateLimitedUntil = 0;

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
    // Groq reset values can look like 6s, 2m or 1h.
    const delays = resetHeaders.map(value => {
      const match = value.match(/(\d+(?:\.\d+)?)(ms|s|m|h)/);

      if (!match) return 0;

      const amount = Number(match[1]);
      const unit = match[2];

      return amount * (
        unit === 'ms' ? 1 :
        unit === 's' ? 1000 :
        unit === 'm' ? 60000 :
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

export async function askLLM(system, text) {
  const { LLM_KEY, LLM_MODEL } = process.env;

  if (!LLM_KEY || !LLM_MODEL) return null;

  if (Date.now() < rateLimitedUntil) return null;

  try {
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
