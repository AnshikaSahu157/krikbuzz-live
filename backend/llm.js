
let rateLimitedUntil = 0;

export async function askLLM(system, text) {
  const { LLM_KEY, LLM_MODEL } = process.env;

  if (!LLM_KEY || !LLM_MODEL) return null;

  // Avoid repeated requests while Groq is rate-limiting us.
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
        signal: AbortSignal.timeout(4000)
      }
    );

    if (res.status === 429) {
      rateLimitedUntil = Date.now() + 60_000;
      console.warn('Groq rate limit reached. AI paused for 60 seconds.');
      return null;
    }

    if (!res.ok) {
      throw new Error(`LLM error ${res.status}`);
    }

    return (await res.json()).choices[0].message.content.trim();

  } catch (error) {
    console.error('LLM error:', error.message);
    return null;
  }
}
