require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const { createServer } = require('http');
const { Server } = require('socket.io');

const store = require('./store');

const PORT = process.env.PORT || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || 'dev-secret-change-me';
const SIGNUP_CODE = process.env.SIGNUP_CODE || 'change-me';
const UPLOAD_DIR = path.join(__dirname, 'uploads');
const MAX_UPLOAD_MB = 50;

if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

app.set('trust proxy', 1);
app.use(express.json());

const sessionMiddleware = session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  },
});
app.use(sessionMiddleware);
io.engine.use(sessionMiddleware);

function requireAuth(req, res, next) {
  if (req.session.userId) return next();
  res.status(401).json({ error: 'Not logged in' });
}

// --- Auth routes ---

app.post('/api/register', (req, res) => {
  const { username, password, inviteCode } = req.body || {};
  if (inviteCode !== SIGNUP_CODE) {
    return res.status(403).json({ error: 'Invalid invite code' });
  }
  if (!username || !password || username.length < 2 || password.length < 6) {
    return res.status(400).json({ error: 'Username (2+ chars) and password (6+ chars) required' });
  }
  if (store.findUser(username)) {
    return res.status(409).json({ error: 'Username already taken' });
  }
  const user = {
    id: crypto.randomUUID(),
    username,
    passwordHash: bcrypt.hashSync(password, 10),
  };
  store.addUser(user);
  req.session.userId = user.id;
  req.session.username = user.username;
  res.json({ username: user.username });
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  const user = store.findUser(username || '');
  if (!user || !bcrypt.compareSync(password || '', user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  req.session.userId = user.id;
  req.session.username = user.username;
  res.json({ username: user.username });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/me', (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Not logged in' });
  res.json({ username: req.session.username });
});

// --- Chat history ---

app.get('/api/messages', requireAuth, (req, res) => {
  res.json(store.getMessages());
});

// --- File upload ---

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => {
      const safeExt = path.extname(file.originalname).slice(0, 20).replace(/[^a-zA-Z0-9.]/g, '');
      cb(null, `${crypto.randomUUID()}${safeExt}`);
    },
  }),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024 },
});

app.post('/api/upload', requireAuth, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

  const message = store.addMessage({
    id: crypto.randomUUID(),
    username: req.session.username,
    type: 'file',
    fileUrl: `/uploads/${req.file.filename}`,
    fileName: req.file.originalname,
    fileSize: req.file.size,
    timestamp: Date.now(),
  });

  io.emit('chat message', message);
  res.json(message);
});

// --- Task list ---

app.get('/api/tasks', requireAuth, (req, res) => {
  res.json(store.getTasks());
});

app.post('/api/tasks', requireAuth, (req, res) => {
  const { text } = req.body || {};
  const trimmed = (text || '').trim().slice(0, 500);
  if (!trimmed) return res.status(400).json({ error: 'Task text required' });

  const task = {
    id: crypto.randomUUID(),
    text: trimmed,
    completed: false,
    createdBy: req.session.username,
    createdAt: Date.now(),
    completedBy: null,
    completedAt: null,
  };
  const tasks = store.addTask(task);
  io.emit('tasks', tasks);
  res.json(task);
});

app.patch('/api/tasks/:id', requireAuth, (req, res) => {
  const { completed } = req.body || {};
  const tasks = store.updateTask(req.params.id, {
    completed: !!completed,
    completedBy: completed ? req.session.username : null,
    completedAt: completed ? Date.now() : null,
  });
  if (!tasks) return res.status(404).json({ error: 'Task not found' });
  io.emit('tasks', tasks);
  res.json({ ok: true });
});

app.delete('/api/tasks/:id', requireAuth, (req, res) => {
  const tasks = store.deleteTask(req.params.id);
  io.emit('tasks', tasks);
  res.json({ ok: true });
});

// Serve uploaded files only to logged-in users
app.use('/uploads', requireAuth, express.static(UPLOAD_DIR));

// --- Static frontend ---
app.use(express.static(path.join(__dirname, 'public')));

// --- Socket.io chat + presence ---

const onlineCounts = new Map(); // username -> number of open sockets

function broadcastPresence() {
  io.emit('presence', Array.from(onlineCounts.keys()));
}

io.on('connection', (socket) => {
  const session = socket.request.session;
  if (!session || !session.userId) {
    socket.disconnect();
    return;
  }

  onlineCounts.set(session.username, (onlineCounts.get(session.username) || 0) + 1);
  broadcastPresence();

  socket.on('chat message', (text) => {
    if (typeof text !== 'string') return;
    const trimmed = text.trim().slice(0, 4000);
    if (!trimmed) return;

    const message = store.addMessage({
      id: crypto.randomUUID(),
      username: session.username,
      type: 'text',
      text: trimmed,
      timestamp: Date.now(),
    });

    io.emit('chat message', message);
  });

  socket.on('disconnect', () => {
    const remaining = (onlineCounts.get(session.username) || 1) - 1;
    if (remaining <= 0) onlineCounts.delete(session.username);
    else onlineCounts.set(session.username, remaining);
    broadcastPresence();
  });
});

httpServer.listen(PORT, () => {
  console.log(`bodu listening on port ${PORT}`);
});
