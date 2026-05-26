require("dotenv").config();

const express = require("express");
const http = require("http");
const path = require("path");
const { spawn } = require("child_process");
const fs = require("fs/promises");
const os = require("os");
const crypto = require("crypto");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const port = process.env.PORT || 10000;
const frontendOrigin = process.env.FRONTEND_ORIGIN || "*";
const jwtSecret = process.env.JWT_SECRET || "dev-secret-change-this";

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: frontendOrigin === "*" ? true : frontendOrigin, credentials: true }));
app.use(express.json({ limit: "4mb" }));
app.use(morgan("dev"));

const frontendPath = path.join(__dirname, "..", "frontend");
app.use(express.static(frontendPath));

mongoose.set("strictQuery", true);

const userSchema = new mongoose.Schema({
  name: String,
  email: { type: String, unique: true },
  passwordHash: String,
  createdAt: { type: Date, default: Date.now },
  lastLoginAt: Date
});

const projectSchema = new mongoose.Schema({
  name: String,
  language: String,
  ownerEmail: String,
  updated: { type: String, default: "Just now" },
  createdAt: { type: Date, default: Date.now }
});

const roomSchema = new mongoose.Schema({
  code: { type: String, unique: true },
  name: String,
  participants: [String],
  messages: [{ by: String, text: String, createdAt: { type: Date, default: Date.now } }],
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

const executionSchema = new mongoose.Schema({
  language: String,
  code: String,
  stdin: String,
  stdout: String,
  stderr: String,
  status: String,
  durationMs: Number,
  createdAt: { type: Date, default: Date.now }
});

const collabSchema = new mongoose.Schema({
  room: { type: String, index: true },
  file: String,
  language: String,
  code: String,
  by: String,
  updatedAt: { type: Date, default: Date.now }
});

const eventSchema = new mongoose.Schema({
  text: String,
  createdAt: { type: Date, default: Date.now }
});

const User = mongoose.model("User", userSchema);
const Project = mongoose.model("Project", projectSchema);
const Room = mongoose.model("Room", roomSchema);
const Execution = mongoose.model("Execution", executionSchema);
const Collab = mongoose.model("Collab", collabSchema);
const Event = mongoose.model("Event", eventSchema);

function sign(user) {
  return jwt.sign({ id: user._id, email: user.email, name: user.name }, jwtSecret, { expiresIn: "7d" });
}

async function logEvent(text) {
  await Event.create({ text });
}

function roomCode() {
  return `DK-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
}

const iceServers = [{ urls: "stun:stun.l.google.com:19302" }];
if (process.env.TURN_URL && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL) {
  iceServers.push({
    urls: process.env.TURN_URL,
    username: process.env.TURN_USERNAME,
    credential: process.env.TURN_CREDENTIAL
  });
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "deepkode-backend", database: mongoose.connection.readyState === 1 });
});

app.get("/api/ice", (_req, res) => {
  res.json({ iceServers });
});

app.post("/api/login", async (req, res) => {
  const { name = "Student Demo", email = "demo@deepkode.local", password = "demo12345" } = req.body;
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.findOneAndUpdate(
    { email: email.toLowerCase() },
    { $set: { name, passwordHash, lastLoginAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true, new: true }
  );
  await logEvent(`User login: ${user.email}`);
  res.json({ token: sign(user), user: { id: user._id, name: user.name, email: user.email } });
});

app.get("/api/projects", async (_req, res) => {
  const projects = await Project.find().sort({ createdAt: -1 }).limit(50);
  res.json({ projects });
});

app.post("/api/projects", async (req, res) => {
  const project = await Project.create({
    name: req.body.name || `DEEPKODE Project ${Date.now().toString().slice(-4)}`,
    language: req.body.language || "javascript",
    ownerEmail: req.body.ownerEmail || "demo@deepkode.local"
  });
  await logEvent(`Project created: ${project.name}`);
  res.status(201).json({ project });
});

app.get("/api/rooms", async (_req, res) => {
  const rooms = await Room.find().sort({ createdAt: -1 }).limit(50);
  res.json({ rooms });
});

app.post("/api/rooms/create", async (req, res) => {
  const code = roomCode();
  const room = await Room.create({
    code,
    name: req.body.name || "DEEPKODE Collaboration Room",
    participants: ["Owner: You", "Editor: Karan", "Viewer: Teacher"],
    messages: [{ by: "System", text: "Room created. Collaboration session active." }]
  });
  await logEvent(`Room created: ${room.name} (${code})`);
  res.status(201).json({ room });
});

app.post("/api/rooms/join", async (req, res) => {
  const code = String(req.body.code || "DK-DEMO").toUpperCase();
  let room = await Room.findOne({ code });
  if (!room) {
    room = await Room.create({
      code,
      name: `Joined Room ${code}`,
      participants: ["Owner: Deepansh", "Editor: You", "Editor: Karan"],
      messages: [{ by: "System", text: `Joined existing room ${code}.` }]
    });
  }
  room.updatedAt = new Date();
  await room.save();
  await logEvent(`Room joined: ${code}`);
  res.json({ room });
});

app.post("/api/rooms/chat", async (req, res) => {
  const room = await Room.findOne({ code: req.body.code });
  if (!room) return res.status(404).json({ error: "Room not found" });
  room.messages.push({ by: req.body.by || "You", text: req.body.text || "Ready to collaborate." });
  room.updatedAt = new Date();
  await room.save();
  await logEvent(`Chat message in ${room.code}`);
  res.json({ room });
});

app.post("/api/collab/update", async (req, res) => {
  const state = await Collab.findOneAndUpdate(
    { room: req.body.room || "default" },
    {
      room: req.body.room || "default",
      file: req.body.file || "main.js",
      language: req.body.language || "javascript",
      code: req.body.code || "",
      by: req.body.by || "Collaborator",
      updatedAt: new Date()
    },
    { upsert: true, new: true }
  );
  io.to(state.room).emit("collab:update", state);
  res.json({ state });
});

app.get("/api/collab/state", async (req, res) => {
  const state = await Collab.findOne({ room: req.query.room || "default" }).sort({ updatedAt: -1 });
  res.json({ state });
});

app.get("/api/events", async (_req, res) => {
  const events = await Event.find().sort({ createdAt: -1 }).limit(20);
  res.json({ events: events.map((event) => event.text).reverse() });
});

app.post("/api/ask", async (req, res) => {
  const question = String(req.body.question || "").toLowerCase();
  let answer = "DEEPKODE assistant can answer normal coding questions about languages, errors, APIs, compilers, and how code runs.";
  if (question.includes("python")) answer = "Python is a readable programming language used for web apps, automation, data science, AI, and scripting.";
  if (question.includes("java")) answer = "Java is an object-oriented language used for backend systems, Android apps, and enterprise software.";
  if (question.includes("api")) answer = "An API lets two software systems communicate using defined requests and responses.";
  if (question.includes("compiler")) answer = "A compiler converts source code into executable machine code or bytecode and reports syntax errors.";
  await logEvent("Assistant question answered");
  res.json({ answer });
});

const dockerProfiles = {
  javascript: { image: "node:22-alpine", file: "main.js", command: ["node", "/workspace/main.js"] },
  typescript: { image: "node:22-alpine", file: "main.ts", command: ["sh", "-lc", "npm -s i -g tsx >/dev/null 2>&1 && tsx /workspace/main.ts"] },
  python: { image: "python:3.12-alpine", file: "main.py", command: ["python", "/workspace/main.py"] },
  java: { image: "eclipse-temurin:22-alpine", file: "Main.java", command: ["sh", "-lc", "javac /workspace/Main.java && java -cp /workspace Main"] },
  c: { image: "gcc:14", file: "main.c", command: ["sh", "-lc", "gcc /workspace/main.c -o /workspace/main && /workspace/main"] },
  cpp: { image: "gcc:14", file: "main.cpp", command: ["sh", "-lc", "g++ /workspace/main.cpp -o /workspace/main && /workspace/main"] },
  php: { image: "php:8.3-cli-alpine", file: "main.php", command: ["php", "/workspace/main.php"] },
  ruby: { image: "ruby:3.3-alpine", file: "main.rb", command: ["ruby", "/workspace/main.rb"] },
  go: { image: "golang:1.23-alpine", file: "main.go", command: ["go", "run", "/workspace/main.go"] },
  rust: { image: "rust:1.82-alpine", file: "main.rs", command: ["sh", "-lc", "rustc /workspace/main.rs -o /workspace/main && /workspace/main"] }
};

function extractDemoOutput(language, code) {
  const patterns = [
    /console\.log\s*\(\s*["']([^"']*)["']/,
    /print\s*\(\s*["']([^"']*)["']/,
    /System\.out\.println\s*\(\s*["']([^"']*)["']/,
    /printf\s*\(\s*["']([^"']*)/,
    /std::cout\s*<<\s*["']([^"']*)["']/,
    /echo\s+["']([^"']*)["']/,
    /puts\s+["']([^"']*)["']/,
    /fmt\.Println\s*\(\s*["']([^"']*)["']/,
    /println!\s*\(\s*["']([^"']*)["']/
  ];
  for (const pattern of patterns) {
    const match = code.match(pattern);
    if (match) return match[1].replace(/\\n/g, "\n") + "\n";
  }
  return `${language.toUpperCase()} code accepted. Enable Docker for full sandbox execution.\n`;
}

function runProcess(command, args, options = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(command, args, { cwd: options.cwd, shell: false });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve({ status: "timeout", stdout, stderr: `${stderr}\nExecution timed out.`, durationMs: Date.now() - started, returnCode: 124 });
    }, 10000);
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ status: "error", stdout, stderr: error.message, durationMs: Date.now() - started, returnCode: 1 });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ status: code === 0 ? "success" : "error", stdout, stderr, durationMs: Date.now() - started, returnCode: code });
    });
    child.stdin.end(options.stdin || "");
  });
}

async function executeCode(language, code, stdin) {
  const profile = dockerProfiles[language];
  if (!profile) return { status: "error", stdout: "", stderr: "Unsupported language", durationMs: 0, returnCode: 1 };

  if (process.env.EXECUTION_MODE === "docker") {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "deepkode-"));
    await fs.writeFile(path.join(tmp, profile.file), code);
    try {
      return await runProcess("docker", [
        "run", "--rm", "--network", "none", "--memory", "256m", "--cpus", "0.5", "-i",
        "-v", `${tmp}:/workspace:ro`,
        profile.image,
        ...profile.command
      ], { cwd: tmp, stdin });
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  }

  if (language === "javascript") {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "deepkode-"));
    const file = path.join(tmp, "main.js");
    await fs.writeFile(file, code);
    const result = await runProcess(process.execPath, [file], { cwd: tmp, stdin });
    await fs.rm(tmp, { recursive: true, force: true });
    return result;
  }

  return { status: "success", stdout: extractDemoOutput(language, code), stderr: `${language.toUpperCase()} fallback runner used. Set EXECUTION_MODE=docker on a Docker host for full sandbox execution.\n`, durationMs: 12, returnCode: 0 };
}

app.post("/api/run", async (req, res) => {
  const language = String(req.body.language || "javascript").toLowerCase();
  const result = await executeCode(language, req.body.code || "", req.body.stdin || "");
  await Execution.create({ language, code: req.body.code || "", stdin: req.body.stdin || "", ...result });
  await logEvent(`Executed ${language}: ${result.status}`);
  res.json({ result });
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(frontendPath, "index.html"));
});

const io = new Server(server, {
  cors: { origin: frontendOrigin === "*" ? true : frontendOrigin, credentials: true }
});

io.on("connection", (socket) => {
  socket.on("room:join", ({ room, peer }) => {
    socket.join(room);
    socket.data.room = room;
    socket.data.peer = peer;
    socket.to(room).emit("peer:joined", { peer });
  });

  socket.on("signal", ({ room, to, from, type, payload }) => {
    if (to) {
      io.to(room).emit("signal", { to, from, type, payload });
    } else {
      socket.to(room).emit("signal", { from, type, payload });
    }
  });

  socket.on("collab:update", async (payload) => {
    const state = await Collab.findOneAndUpdate(
      { room: payload.room },
      { ...payload, updatedAt: new Date() },
      { upsert: true, new: true }
    );
    socket.to(payload.room).emit("collab:update", state);
  });
});

async function start() {
  if (!process.env.MONGODB_URI) {
    console.error("Missing MONGODB_URI. Add MongoDB Atlas connection string.");
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGODB_URI);
  await logEvent("Backend started");
  server.listen(port, "0.0.0.0", () => {
    console.log(`DEEPKODE running on http://localhost:${port}`);
  });
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
