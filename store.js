const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const MESSAGES_FILE = path.join(DATA_DIR, 'messages.json');
const TASKS_FILE = path.join(DATA_DIR, 'tasks.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, '[]');
if (!fs.existsSync(MESSAGES_FILE)) fs.writeFileSync(MESSAGES_FILE, '[]');
if (!fs.existsSync(TASKS_FILE)) fs.writeFileSync(TASKS_FILE, '[]');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

function getUsers() {
  return readJson(USERS_FILE);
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

module.exports = {
  findUser,
  addUser,
  getMessages,
  addMessage,
  getTasks,
  addTask,
  updateTask,
  deleteTask,
};
