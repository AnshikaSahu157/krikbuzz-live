
import { useRef, useState } from 'react';
import { api, formData } from '../api.js';

const QUESTIONS = [
  { icon: '🏆', text: 'Who is the top scorer?' },
  { icon: '📈', text: 'What is the run rate?' },
  { icon: '💥', text: 'How many sixes?' },
  { icon: '🏏', text: 'How is the match progressing?' }
];

export default function Ask({ run, matchId })  {
  const [answer, setAnswer] = useState('');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);

  const recognitionRef = useRef(null);

  const Speech =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

  const ask = q => {
    const cleanQuestion = q.trim();

    if (!cleanQuestion || loading) return;

    setQuestion(cleanQuestion);
    setAnswer('');
    setLoading(true);

    run(async () => {
      try {
        const data = await api(`/matches/${matchId}/ask`, {
  question: cleanQuestion
});


        setAnswer(data.answer || 'No answer received.');
      } catch (error) {
        setAnswer(error.message || 'Unable to get an answer. Please try again.');
      } finally {
        setLoading(false);
      }
    });
  };

  const listen = () => {
    if (!Speech || loading) return;

    if (listening) {
      recognitionRef.current?.stop();
      return;
    }

    try {
      const mic = new Speech();

      recognitionRef.current = mic;

      mic.lang = 'en-IN';
      mic.continuous = false;
      mic.interimResults = false;
      mic.maxAlternatives = 1;

      mic.onstart = () => {
        setListening(true);
        setAnswer('Listening... Speak your question.');
      };

      mic.onresult = event => {
        const transcript = event.results[0][0].transcript;

        setQuestion(transcript);
        setAnswer('');

        ask(transcript);
      };

      mic.onerror = event => {
        setListening(false);

        const messages = {
          'not-allowed': 'Microphone permission denied. Please allow microphone access.',
          'no-speech': 'No speech detected. Please try again.',
          'network': 'Speech recognition network error. Please try again.',
          'audio-capture': 'Microphone not available.'
        };

        setAnswer(
          messages[event.error] ||
          'Voice recognition failed. Please try typing.'
        );
      };

      mic.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };

      mic.start();
    } catch {
      setListening(false);
      setAnswer('Unable to start microphone. Please try again.');
    }
  };

  const submit = e => {
    e.preventDefault();

    if (listening) {
      recognitionRef.current?.stop();
    }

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
            <i />
            {listening
              ? 'Listening to your question...'
              : loading
                ? 'Thinking...'
                : 'Ready to answer'}
          </span>

          <p>
            Ask me about scores, run rates, wickets and match statistics.
            You can type or speak your question.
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
            disabled={loading || listening}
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
          disabled={loading || listening}
        />

        {Speech && (
          <button
            type="button"
            className="ask-mic"
            onClick={listen}
            disabled={loading}
            aria-label={listening ? 'Stop recording' : 'Ask using voice'}
            title={listening ? 'Stop recording' : 'Speak your question'}
          >
            {listening ? '⏹️' : '🎤'}
          </button>
        )}

        <button
          type="submit"
          className="ask-submit"
          disabled={loading || listening || !question.trim()}
        >
          {loading ? 'Thinking...' : 'Ask →'}
        </button>
      </form>

      {listening && (
        <p className="voice-status" aria-live="polite">
          🎙️ Listening... Speak clearly into your microphone.
        </p>
      )}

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
            <p className="thinking-text">
              Analyzing match data...
            </p>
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
