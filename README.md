# 🏏 Krikbuzz Live

### Real-Time Cricket Updates | AI-Powered Insights | Interactive Fan Chat

**Krikbuzz Live** is a full-stack cricket web application that combines live match information, real-time score updates, AI-powered cricket insights, and interactive fan communication in one platform.

🌐 **Live Demo:** [Krikbuzz Live](https://krikbuzz-live-m525.vercel.app/)

---

## ✨ Key Features

- **Cricket Match Dashboard:** Browse cricket matches and view match information.
- **Live Score Updates:** Receive match updates through WebSocket communication.
- **Detailed Match Information:** View innings, scores, wickets, overs, and player performance.
- **AI-Powered Cricket Insights:** Generate cricket-related predictions and insights using Groq AI.
- **Interactive Live Chat:** Communicate with other cricket fans.
- **AI-Based Chat Moderation:** Hybrid moderation using rule-based word filtering and AI-based contextual moderation.
- **User Authentication:** Signup and login functionality with JWT-based authentication.
- **Rate Limiting:** Restricts excessive chat messages to maintain a better user experience.
- **Progressive Web App (PWA):** Supports an installable, app-like experience on compatible devices.

## 🛠️ Tech Stack

| Category | Technology |
|---|---|
| Frontend | React.js |
| Build Tool | Vite |
| Language | JavaScript |
| Backend | Node.js |
| Database | PostgreSQL (Neon) |
| Real-Time Communication | WebSockets |
| AI Integration | Groq API |
| Authentication | JWT |
| Deployment | Vercel and Render |
| PWA | Vite PWA Plugin |

## 🏗️ Project Architecture

```text
krikbuzz-live/
│
├── backend/
│   ├── server.js
│   ├── db.js
│   ├── auth.js
│   ├── chat.js
│   ├── llm.js
│   ├── websocket.js
│   ├── match.js
│   ├── simulator.js
│   └── package.json
│
├── frontend/
│   ├── public/
│   ├── src/
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
│
├── .gitignore
└── README.md
```

*This is a simplified overview of the main project files.*

## ⚙️ Application Architecture

Krikbuzz Live follows a frontend-backend architecture:

1. **Frontend:** React provides the user interface and communicates with the backend through API requests.
2. **Backend:** Node.js handles authentication, match operations, chat functionality, and AI integration.
3. **Database:** PostgreSQL stores application data.
4. **Real-Time Layer:** WebSockets deliver live updates and chat messages.
5. **AI Layer:** Groq AI powers cricket insights and contextual chat moderation.

## 🤖 AI-Powered Chat Moderation

The application implements a hybrid chat moderation system to maintain respectful conversations.

- Rule-based filtering identifies configured inappropriate words.
- AI moderation evaluates message context.
- Supports moderation of English, Hindi, and Hinglish messages.
- Blocks messages classified as abusive or harassing.
- Only approved messages are saved and broadcast.
- Rate limiting helps prevent excessive messaging.

## 🚀 Getting Started

Follow these steps to run Krikbuzz Live locally.

### Prerequisites

Make sure you have installed:

- [Node.js](https://nodejs.org/)
- npm
- Git
- A PostgreSQL database (Neon or a compatible PostgreSQL instance)
- A Groq API key

### 1. Clone the Repository

```bash
git clone https://github.com/AnshikaSahu157/krikbuzz-live.git

cd krikbuzz-live
```

### 2. Backend Setup

```bash
cd backend

npm install
```

Create a `.env` file inside the `backend` directory:

```env
DATABASE_URL=your_postgresql_connection_string
SECRET=your_jwt_secret
GROQ_API_KEY=your_groq_api_key
```

Start the backend:

```bash
node server.js
```

### 3. Frontend Setup

Open another terminal:

```bash
cd frontend

npm install
```

Create a `.env` file inside the `frontend` directory:

```env
VITE_API_URL=http://localhost:YOUR_BACKEND_PORT
VITE_WS_URL=ws://localhost:YOUR_BACKEND_PORT
```

Replace `YOUR_BACKEND_PORT` with the port configured in your backend.

Start the frontend:

```bash
npm run dev
```

Open the local URL displayed by Vite, usually:

```text
http://localhost:5173
```

## 🔐 Environment Variables

### Backend Configuration

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL database connection |
| `SECRET` | JWT authentication secret |
| `GROQ_API_KEY` | Groq API authentication |

### Frontend Configuration

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | Backend HTTP API URL |
| `VITE_WS_URL` | Backend WebSocket URL |

**Security:** Never commit `.env` files, API keys, database credentials, or authentication secrets to GitHub.

## 🌐 Deployment

Krikbuzz Live is deployed using the following services:

| Component | Platform |
|---|---|
| Frontend | Vercel |
| Backend | Render |
| Database | Neon PostgreSQL |
| AI Services | Groq |

**Production Application:** [https://krikbuzz-live-m525.vercel.app/](https://krikbuzz-live-m525.vercel.app/)

## 🔮 Future Enhancements

- More advanced cricket analytics.
- Improved AI-based match predictions.
- Enhanced multilingual chat moderation.
- Personalized match notifications.
- Additional player and team statistics.

## 👩‍💻 Developer

**Anshika Sahu**

- GitHub: [AnshikaSahu157](https://github.com/AnshikaSahu157)
- LinkedIn: [Anshika Sahu](https://www.linkedin.com/in/anshika-sahu-a20a56271/)

---

If you like this project, consider giving the repository a ⭐.

**Krikbuzz Live — Bringing Cricket Fans Closer to the Game! 🏏**