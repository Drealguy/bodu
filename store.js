const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const MESSAGES_FILE = path.join(DATA_DIR, 'messages.json');
const TASKS_FILE = path.join(DATA_DIR, 'tasks.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, '[]');
if (!fs.existsSync(MESSAGES_FILE)) fs.writeFileSync(MESSAGES_FILE, '[]');
if (!fs.existsSync(TASKS_FILE)) fs.writeFileSync(TASKS_FILE, '[]');
if (!fs.existsSync(SETTINGS_FILE)) fs.writeFileSync(SETTINGS_FILE, '{}');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

function getUsers() {
  return readJson(USERS_FILE);
}

function getUsernames() {
  return getUsers().map((u) => u.username);
}

function findUser(username) {
  return getUsers().find((u) => u.username.toLowerCase() === username.toLowerCase());
}

function addUser(user) {
  const users = getUsers();
  users.push(user);
  writeJson(USERS_FILE, users);
}

function getMessages(limit = 200) {
  const messages = readJson(MESSAGES_FILE);
  return messages.slice(-limit);
}

function addMessage(message) {
  const messages = readJson(MESSAGES_FILE);
  messages.push(message);
  writeJson(MESSAGES_FILE, messages);
  return message;
}

function getTasks() {
  return readJson(TASKS_FILE);
}

function addTask(task) {
  const tasks = getTasks();
  tasks.push(task);
  writeJson(TASKS_FILE, tasks);
  return tasks;
}

function updateTask(id, updates) {
  const tasks = getTasks();
  const task = tasks.find((t) => t.id === id);
  if (!task) return null;
  Object.assign(task, updates);
  writeJson(TASKS_FILE, tasks);
  return tasks;
}

function deleteTask(id) {
  const tasks = getTasks().filter((t) => t.id !== id);
  writeJson(TASKS_FILE, tasks);
  return tasks;
}

// --- Invite code ---

function generateInviteCode() {
  // no 0/O/1/l/i — easy to read out loud
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += alphabet[crypto.randomInt(alphabet.length)];
  return `bodu-${s}`;
}

function getInviteCode() {
  const settings = readJson(SETTINGS_FILE);
  if (!settings.inviteCode) {
    settings.inviteCode = generateInviteCode();
    writeJson(SETTINGS_FILE, settings);
  }
  return settings.inviteCode;
}

function regenerateInviteCode() {
  const settings = readJson(SETTINGS_FILE);
  settings.inviteCode = generateInviteCode();
  writeJson(SETTINGS_FILE, settings);
  return settings.inviteCode;
}

// --- Streak ---

function dateKey(ts) {
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function todayKey() {
  return dateKey(Date.now());
}

// A day is "secured" when every user has at least one task dated that day
// and all of their tasks for that day are completed.
function getStreakData() {
  const usernames = getUsernames();
  const tasks = getTasks();

  const byDate = {}; // date -> owner -> { total, done }
  for (const t of tasks) {
    const date = t.date || dateKey(t.createdAt);
    const owner = t.owner || t.createdBy;
    if (!byDate[date]) byDate[date] = {};
    if (!byDate[date][owner]) byDate[date][owner] = { total: 0, done: 0 };
    byDate[date][owner].total += 1;
    if (t.completed) byDate[date][owner].done += 1;
  }

  const qualifies = (date) =>
    usernames.length > 0 &&
    usernames.every((u) => {
      const s = byDate[date] && byDate[date][u];
      return s && s.total > 0 && s.done === s.total;
    });

  const today = todayKey();
  let streak = 0;
  const cursor = new Date();
  if (qualifies(today)) streak += 1;
  cursor.setDate(cursor.getDate() - 1);
  while (qualifies(dateKey(cursor.getTime()))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  const todayStats = usernames.map((u) => {
    const s = (byDate[today] && byDate[today][u]) || { total: 0, done: 0 };
    return { username: u, total: s.total, done: s.done };
  });

  return {
    streak,
    date: today,
    qualifiedToday: qualifies(today),
    today: todayStats,
  };
}

module.exports = {
  findUser,
  addUser,
  getUsernames,
  getStreakData,
  todayKey,
  getInviteCode,
  regenerateInviteCode,
  getMessages,
  addMessage,
  getTasks,
  addTask,
  updateTask,
  deleteTask,
};
