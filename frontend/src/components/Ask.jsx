
import { useState } from 'react';
import { api, formData } from '../api.js';

const QUESTIONS = [
  { icon: '🏆', text: 'Who is the top scorer?' },
  { icon: '📈', text: 'What is the run rate?' },
  { icon: '💥', text: 'How many sixes?' },
  { icon: '🏏', text: 'How is the match progressing?' }
];

export default function Ask({ run }) {
  const [answer, setAnswer] = useState('');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);

  const Speech =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

  const ask = q => {
    if (!q.trim() || loading) return;

    setQuestion(q);
    setAnswer('');
    setLoading(true);

    run(async () => {
      try {
        const data = await api('/matches/demo/ask', {
          question: q
        });
        setAnswer(data.answer || 'No answer received.');
      } finally {
        setLoading(false);
      }
    });
  };

  const listen = () => {
    if (!Speech) return;

    const mic = new Speech();
    mic.lang = 'en-IN';

    mic.onresult = e => {
      const transcript = e.results[0][0].transcript;
      setQuestion(transcript);
      ask(transcript);
    };

    mic.onerror = () => {
      setAnswer('I could not hear that. Please try typing.');
    };

    mic.start();
  };

  const submit = e => {
    e.preventDefault();
    const data = formData(e);
    ask(data.question);
  };

  return (
    <section className="box ask-section">

      <div className="ask-heading">
        <div>
          <span className="ask-eyebrow">AI MATCH ASSISTANT</span>
          <h2>Ask the Match</h2>
          <p>Your intelligent cricket companion.</p>
        </div>

        <div className="ask-avatar">🤖</div>
      </div>

      <div className="ask-welcome">
        <div className="assistant-icon">AI</div>
        <div>
          <strong>Krikbuzz AI</strong>
          <span className="ai-status">
            <i /> Ready to answer
          </span>
          <p>
            Ask me about scores, run rates, wickets and match statistics.
          </p>
        </div>
      </div>

      <div className="suggestion-heading">
        <span>TRY ASKING</span>
      </div>

      <div className="ask-suggestions">
        {QUESTIONS.map(q => (
          <button
            key={q.text}
            disabled={loading}
            onClick={() => ask(q.text)}
          >
            <span>{q.icon}</span>
            {q.text}
          </button>
        ))}
      </div>

      <form className="ask-form" onSubmit={submit}>
        <input
          name="question"
          aria-label="Your question"
          placeholder="Ask anything about the match..."
          maxLength={200}
          required
          value={question}
          onChange={e => setQuestion(e.target.value)}
          disabled={loading}
        />

        {Speech && (
          <button
            type="button"
            className="ask-mic"
            onClick={listen}
            disabled={loading}
            aria-label="Ask using voice"
            title="Speak your question"
          >
            🎤
          </button>
        )}

        <button
          type="submit"
          className="ask-submit"
          disabled={loading || !question.trim()}
        >
          {loading ? 'Thinking...' : 'Ask →'}
        </button>
      </form>

      {(loading || answer) && (
        <div className="ask-answer" aria-live="polite">
          <div className="answer-header">
            <span className="assistant-icon">AI</span>
            <div>
              <strong>Krikbuzz AI</strong>
              <span>Match response</span>
            </div>
          </div>

          {loading ? (
            <p className="thinking-text">Analyzing match data...</p>
          ) : (
            <p className="answer-text">{answer}</p>
          )}
        </div>
      )}

      <p className="ask-disclaimer">
        AI answers are based on available match information.
      </p>

    </section>
  );
}
