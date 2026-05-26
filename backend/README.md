# DEEPKODE Backend

Node.js backend for the deployable DEEPKODE demo.

## Features

- MongoDB Atlas database
- Login API with JWT
- Project API
- Room create/join/chat API
- Code execution API
- Assistant question API
- Collaboration state API
- Socket.io realtime collaboration
- WebRTC signaling
- STUN/TURN config endpoint

## Local Setup

```bash
npm install
cp .env.example .env
npm run dev
```

Required `.env`:

```env
MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster.mongodb.net/deepkode
JWT_SECRET=long-secret
FRONTEND_ORIGIN=http://localhost:10000
EXECUTION_MODE=fallback
```

## Deployment

Deploy this backend folder as a Node web service. The backend also serves the frontend from `../frontend`.
