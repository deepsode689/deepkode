# DEEPKODE Full Deployment Guide

This folder is ready for deployment with:

- Frontend: `deployable/frontend/index.html`
- Backend: `deployable/backend/server.js`
- Database: MongoDB Atlas
- Realtime: Socket.io
- Video call signaling: Socket.io + WebRTC
- Code execution: Docker mode or fallback mode

## 1. Create MongoDB Atlas Database

1. Go to `https://cloud.mongodb.com`
2. Create a free cluster.
3. Create database user and password.
4. Network Access: allow `0.0.0.0/0` for demo.
5. Copy connection string:

```txt
mongodb+srv://USER:PASSWORD@cluster.mongodb.net/deepkode
```

## 2. Upload Project To GitHub

Upload the whole project folder to GitHub.

## 3. Deploy On Render

1. Go to `https://render.com`
2. New -> Web Service
3. Connect GitHub repo
4. Use:

```txt
Root Directory: deployable/backend
Runtime: Node
Build Command: npm install
Start Command: npm start
```

5. Add env vars:

```txt
MONGODB_URI=your_mongodb_atlas_url
JWT_SECRET=any_long_random_secret
FRONTEND_ORIGIN=*
EXECUTION_MODE=fallback
```

6. Deploy.

Open:

```txt
https://your-render-app.onrender.com
```

## 4. For Real Docker Execution

Render free Node services usually do not provide Docker-in-Docker.

For full Replit-style Docker execution, deploy on:

- Railway with Docker-capable setup
- VPS
- AWS EC2
- DigitalOcean Droplet
- Render Docker service with Docker socket support

Set:

```txt
EXECUTION_MODE=docker
```

The backend already contains Docker profiles for:

- JavaScript
- TypeScript
- Python
- Java
- C
- C++
- PHP
- Ruby
- Go
- Rust

## 5. TURN Server For Reliable Video Calls

WebRTC works with STUN on many networks. For strict networks, add TURN:

```txt
TURN_URL=turn:your-turn-server:3478
TURN_USERNAME=username
TURN_CREDENTIAL=password
```

Easy TURN providers:

- Metered.ca
- Twilio Network Traversal
- Self-host Coturn

## APIs

- `GET /api/health`
- `POST /api/login`
- `GET /api/projects`
- `POST /api/projects`
- `GET /api/rooms`
- `POST /api/rooms/create`
- `POST /api/rooms/join`
- `POST /api/rooms/chat`
- `POST /api/run`
- `POST /api/ask`
- `POST /api/collab/update`
- `GET /api/collab/state?room=ROOM_CODE`
- `POST /api/signal/join`
- `POST /api/signal/send`
- `POST /api/signal/poll`
- `GET /api/events`
- `GET /api/ice`

## Teacher Demo Flow

1. Open deployed HTTPS URL on two devices.
2. Login.
3. Create or join the same room.
4. Open IDE on both devices.
5. Edit code on one device, the other receives updates.
6. Open Video tab.
7. Start camera + mic on both.
8. Join room call on both.
9. Use screen share.
