# Krikbuzz Live – System Architecture

## 1. Overview

Krikbuzz Live is a real-time cricket match centre built using React, Node.js, PostgreSQL, and WebSockets.

The application provides live match updates, ball-by-ball replay, user authentication, predictions, leaderboards, fan chat, and AI-assisted features.

The system uses PostgreSQL as its persistent data store, Node.js for backend processing, and WebSockets for delivering real-time updates to connected clients.

## 2. Architecture Diagram

```mermaid
flowchart TB
    U[Fans and Admin Users]

    subgraph Frontend
        R[React Application]
        UI[Scoreboard, Feed, Predictions, Chat, Ask Match]
        R --> UI
    end

    subgraph Backend
        API[Node.js HTTP API]
        AUTH[Authentication and Authorization]
        SIM[Match Simulator]
        WS[WebSocket Server]
        PRED[Prediction Engine]
        CHAT[Chat and Moderation]
        ASK[Ask Match]
        COMMENT[AI Commentary]
        LLM[Groq Integration]
    end

    subgraph Database
        DB[(PostgreSQL - Neon)]
        USERS[Users]
        MATCHES[Matches]
        BALLS[Ball History]
        PREDDB[Predictions]
        CHATDB[Chat Messages]
        USAGE[AI Usage]
        DB --- USERS
        DB --- MATCHES
        DB --- BALLS
        DB --- PREDDB
        DB --- CHATDB
        DB --- USAGE
    end

    U --> R
    R -->|HTTP Requests| API
    R <-->|WebSocket /ws| WS

    API --> AUTH
    API --> PRED
    API --> CHAT
    API --> ASK

    SIM -->|Save sequenced balls| DB
    SIM -->|Broadcast ball events| WS
    SIM --> COMMENT

    AUTH --> DB
    API --> DB
    PRED --> DB
    CHAT --> DB
    ASK --> DB
    COMMENT --> LLM
    CHAT --> LLM
    LLM --> DB
```

## 3. Main Components

### Frontend – React and Vite

The frontend provides the user interface for fans and administrators.

Main responsibilities:

- Display live scoreboards and match information.
- Render the ball-by-ball feed.
- Connect to the backend using HTTP APIs.
- Establish WebSocket connections for live updates.
- Support reconnecting clients and missed-ball replay.
- Provide prediction, leaderboard, chat, and Ask Match interfaces.
- Provide administrator controls for match management.

### Backend – Node.js

The backend handles application logic and exposes HTTP API endpoints.

Important modules:

| Module | Responsibility |
|---|---|
| `server.js` | HTTP server, API routing, and startup initialization |
| `auth.js` | Registration, login, password hashing, and role authorization |
| `db.js` | PostgreSQL connection and database initialization |
| `match.js` | Match and ball data operations |
| `simulator.js` | Generates simulated match events |
| `websocket.js` | Real-time broadcasting and missed-ball replay |
| `predictions.js` | Prediction submission and scoring |
| `chat.js` | Chat handling, rate limiting, and moderation |
| `commentary.js` | AI-assisted match commentary |
| `ask.js` | Answers questions using stored match data |
| `llm.js` | Groq API integration and usage controls |

### Database – PostgreSQL

Neon PostgreSQL stores persistent application and match information.

The database is the source of truth for match history, user information, predictions, and chat messages.

### Real-time Communication – WebSockets

The backend uses WebSockets to distribute live match events.

Connection path:

```text
/ws?matchId=demo&since=0
```

The `matchId` parameter identifies the match, while `since` specifies the last sequence number received by the client.

## 4. Data Model

The application uses PostgreSQL to persist the following main entities.

### Users

Stores registered users and their roles.

Important data:

- User identifier
- Email
- Password hash
- Display name
- Role (fan or admin)

Passwords are hashed using Node.js crypto and scrypt.

### Matches

Stores match information.

Important data:

- Match identifier
- Team names
- Venue
- Match type
- Match status
- Match creation information

### Balls

Stores individual ball events for each match.

Important data:

- Match identifier
- Sequence number
- Ball event data stored as JSONB

The sequence number provides an ordered history of match events and supports reconnect replay.

### Predictions

Stores fan predictions for match overs.

Important data:

- User identifier
- Match identifier
- Over information
- Selected prediction bucket
- Scoring information

Prediction buckets:

- 0–5 runs
- 6–10 runs
- 11+ runs

A user can submit one prediction per over. Predictions lock when the over begins.

Scoring:

- Exact bucket: 10 points
- Adjacent bucket: 3 points
- Other bucket: 0 points

### Chat Messages

Stores match-related fan discussions.

Important data:

- Match identifier
- User information
- Message content
- Message timestamp

Messages are moderated before publication and subject to rate limiting.

### AI Usage

The `ai_usage` table tracks daily AI usage.

Important data:

- Usage date
- Total requests
- Commentary requests
- Last commentary timestamp

This helps enforce application-level usage limits and commentary cooldowns.

## 5. Live Match Data Flow

The match simulator generates ball events for the demo match.

The processing flow is:

1. The simulator generates a ball event.
2. The backend saves the event in PostgreSQL.
3. PostgreSQL assigns a sequence number.
4. The simulator triggers prediction settlement where applicable.
5. The backend broadcasts the saved ball event to connected WebSocket clients.
6. The frontend updates the scoreboard and ball-by-ball feed.
7. Commentary processing runs asynchronously.

Persisting the event before broadcasting ensures that the database contains the event before clients receive it.

## 6. WebSocket Reconnection and Replay

Krikbuzz Live supports reconnecting clients without intentionally duplicating previously received ball events.

The reconnection flow is:

1. The frontend remembers the latest received ball sequence number.
2. If the connection closes, the frontend attempts to reconnect.
3. The client sends its match identifier and last received sequence number.
4. The backend temporarily buffers incoming live messages for that connection.
5. The backend retrieves stored balls with sequence numbers greater than the client's last received sequence.
6. Missed balls are replayed in ascending sequence order.
7. Buffered live messages already included in the replay are filtered out.
8. Remaining buffered messages are delivered.
9. Normal live broadcasting continues.

This design allows clients to recover missed events while reducing duplicate delivery during reconnection.

## 7. Predictions and Leaderboard

Fans can predict the total runs scored in an over.

The prediction engine:

- Accepts one prediction per fan per over.
- Uses three prediction buckets: 0–5, 6–10, and 11+.
- Locks predictions when an over starts.
- Settles predictions using the completed over.
- Awards points based on prediction accuracy.
- Updates leaderboard information.

## 8. Fan Chat and Moderation

Fans can communicate through match-specific chat rooms.

The chat flow:

1. A logged-in user submits a message.
2. The backend checks the message rate limit.
3. The message is sent for AI-assisted moderation.
4. Approved messages are stored in PostgreSQL.
5. Approved messages are broadcast to connected clients.
6. Rejected abusive messages receive an HTTP 422 response and are not published.

The application enforces a limit of five messages per user within ten seconds.

## 9. AI Integration

Krikbuzz Live uses the Groq API with the configured model `openai/gpt-oss-20b`.

### AI Commentary

- Generates AI-assisted commentary using match events and ball information.
- Runs asynchronously so commentary generation does not block the live ball broadcast.
- Uses fallback behavior when AI generation is unavailable or limited.

### Chat Moderation

- Uses AI-assisted moderation to evaluate submitted messages.
- Prevents rejected abusive messages from being published.

### Ask Match

- Uses stored match information to answer supported questions.
- Avoids relying on unsupported assumptions.
- Declines questions when the required information is unavailable.

### AI Usage Controls

- Application-level daily request limits.
- Separate commentary request limits.
- Commentary cooldown.
- Timeout and error handling.
- Fallback behavior when the AI service is unavailable.

AI-generated responses are not treated as the source of truth for match scores or stored match events.

## 10. Security and Authorization

The application includes the following security measures:

- Password hashing using scrypt.
- Signed session tokens.
- Server-side authentication checks.
- Role-based authorization for administrator operations.
- Environment variables for sensitive configuration.
- Chat rate limiting.
- AI moderation before publishing messages.
- Request payload limits for WebSocket connections.

Administrator credentials and API keys are not committed to the repository.

## 11. Engineering Trade-offs

### PostgreSQL as the source of truth

**Decision:** Store match events and application data in PostgreSQL.

**Reason:** Persistent storage allows match history, predictions, chat, and replay information to survive application restarts.

**Trade-off:** Database queries and connection capacity can become bottlenecks under heavy traffic.

### WebSocket broadcasting

**Decision:** Use WebSockets for live match updates.

**Reason:** WebSockets provide low-latency communication without requiring clients to repeatedly poll for new balls.

**Trade-off:** Maintaining many simultaneous connections requires connection management and additional infrastructure as traffic grows.

### Database-backed replay

**Decision:** Retrieve missed balls using sequence numbers stored in PostgreSQL.

**Reason:** This provides an ordered source of events when clients reconnect.

**Trade-off:** Replaying a large event history can increase database load.

### Asynchronous AI processing

**Decision:** Run commentary generation asynchronously.

**Reason:** Live match delivery should not wait for an external AI API response.

**Trade-off:** Commentary may arrive after the corresponding ball event or use fallback text when the AI service is unavailable.

### Application-level rate limiting

**Decision:** Enforce request limits in the backend.

**Reason:** This provides straightforward protection against excessive requests in the current deployment.

**Trade-off:** In-memory rate limiting is process-local and does not provide shared enforcement across multiple backend instances.

## 12. Scalability Considerations

At higher traffic levels, the following improvements would help scale the application:

- Introduce Redis or a distributed messaging layer for broadcasting across multiple backend instances.
- Use distributed rate limiting.
- Add horizontal backend scaling.
- Optimize PostgreSQL indexes and connection pooling.
- Use pagination and bounded replay windows for large match histories.
- Introduce a dedicated background job queue for AI processing.
- Perform load testing with increasing numbers of concurrent WebSocket clients.

The current implementation is designed for the assignment's live demonstration and can be extended with these improvements as traffic grows.

## 13. Testing

The backend includes automated tests in:

```text
backend/tests/api.test.js
backend/tests/scoring.test.js
```

The application has been tested for:

- Authentication and authorization.
- Match data and ball-feed behavior.
- WebSocket reconnection and missed-ball replay.
- Prediction functionality and scoring.
- Chat moderation and rate limiting.
- Ask Match responses and unsupported-question handling.

Incognito deployment checks and manual WebSocket reconnection checks have also been performed.

A dedicated 50-client concurrent load test has not been verified.

## 14. Deployment Architecture

| Component | Platform |
|---|---|
| Frontend | Vercel |
| Backend | Render |
| Database | Neon PostgreSQL |
| AI provider | Groq API |

The frontend communicates with the backend using HTTP and WebSocket connections. The backend connects to Neon PostgreSQL and the Groq API using environment-based configuration.

---

**Project:** Krikbuzz Live  
**Author:** Anshika Sahu  
**Technology:** React, Node.js, PostgreSQL, WebSockets, Groq API