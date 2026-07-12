let me = null;
let socket = null;

const authScreen = document.getElementById('auth-screen');
const appScreen = document.getElementById('app-screen');

// --- Avatar colors ---
const AVATAR_COLORS = ['#5b5fef', '#22c1a3', '#f0a83a', '#ef5b8a', '#3aa0f0'];

function colorFor(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function makeAvatar(name) {
  const el = document.createElement('span');
  el.className = 'avatar';
  el.style.background = colorFor(name);
  el.textContent = name.charAt(0).toUpperCase();
  return el;
}

// --- Switch between login / register panels ---
const tabLogin = document.getElementById('tab-login');
const tabRegister = document.getElementById('tab-register');
const loginPanel = document.getElementById('login-panel');
const registerPanel = document.getElementById('register-panel');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');

tabLogin.addEventListener('click', (e) => {
  e.preventDefault();
  loginPanel.classList.remove('hidden');
  registerPanel.classList.add('hidden');
});

tabRegister.addEventListener('click', (e) => {
  e.preventDefault();
  registerPanel.classList.remove('hidden');
  loginPanel.classList.add('hidden');
});

// --- Show/hide password ---
document.querySelectorAll('.toggle-pw').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = document.getElementById(btn.dataset.target);
    input.type = input.type === 'password' ? 'text' : 'password';
  });
});

// --- Auth ---
loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('login-username').value;
  const password = document.getElementById('login-password').value;
  const errEl = document.getElementById('login-error');
  errEl.textContent = '';

  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json();
  if (!res.ok) { errEl.textContent = data.error; return; }
  onLoggedIn(data.username);
});

registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('register-username').value;
  const password = document.getElementById('register-password').value;
  const inviteCode = document.getElementById('register-invite').value;
  const errEl = document.getElementById('register-error');
  errEl.textContent = '';

  const res = await fetch('/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, inviteCode }),
  });
  const data = await res.json();
  if (!res.ok) { errEl.textContent = data.error; return; }
  onLoggedIn(data.username);
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await fetch('/api/logout', { method: 'POST' });
  if (socket) socket.disconnect();
  me = null;
  appScreen.classList.add('hidden');
  authScreen.classList.remove('hidden');
});

// --- Bootstrapping after login ---
async function onLoggedIn(username) {
  me = username;
  document.getElementById('me').textContent = username;
  document.getElementById('me-avatar').replaceWith(makeAvatarWithId(username));
  authScreen.classList.add('hidden');
  appScreen.classList.remove('hidden');

  const [messagesRes, tasksRes] = await Promise.all([
    fetch('/api/messages'),
    fetch('/api/tasks'),
  ]);
  const history = await messagesRes.json();
  document.getElementById('messages').innerHTML = '';
  history.forEach(renderMessage);
  scrollToBottom();

  const tasks = await tasksRes.json();
  renderTasks(tasks);

  socket = io();
  socket.on('chat message', (msg) => {
    renderMessage(msg);
    scrollToBottom();
  });
  socket.on('tasks', renderTasks);
  socket.on('presence', renderPresence);
}

function renderPresence(onlineUsernames) {
  const el = document.getElementById('presence');
  const others = onlineUsernames.filter((u) => u !== me);
  if (others.length) {
    el.textContent = `${others.join(', ')} online`;
    el.classList.add('online');
  } else {
    el.textContent = 'Only you online';
    el.classList.remove('online');
  }
}

function makeAvatarWithId(name) {
  const el = makeAvatar(name);
  el.id = 'me-avatar';
  return el;
}

// --- Chat ---
function renderMessage(msg) {
  const row = document.createElement('div');
  row.className = 'msg' + (msg.username === me ? ' me' : '');
  row.appendChild(makeAvatar(msg.username));

  const bubbleWrap = document.createElement('div');

  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.textContent = `${msg.username} · ${new Date(msg.timestamp).toLocaleString()}`;
  bubbleWrap.appendChild(meta);

  const bubble = document.createElement('div');
  bubble.className = 'bubble';

  if (msg.type === 'file') {
    const link = document.createElement('a');
    link.className = 'file-link';
    link.href = msg.fileUrl;
    link.textContent = `📎 ${msg.fileName}`;
    link.target = '_blank';
    link.rel = 'noopener';
    bubble.appendChild(link);
  } else {
    bubble.textContent = msg.text;
  }

  bubbleWrap.appendChild(bubble);
  row.appendChild(bubbleWrap);
  document.getElementById('messages').appendChild(row);
}

function scrollToBottom() {
  const box = document.getElementById('messages');
  box.scrollTop = box.scrollHeight;
}

document.getElementById('message-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('message-input');
  const text = input.value.trim();
  if (!text || !socket) return;
  socket.emit('chat message', text);
  input.value = '';
});

const fileBtn = document.getElementById('file-btn');
const fileInput = document.getElementById('file-input');

fileBtn.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file) return;
  const formData = new FormData();
  formData.append('file', file);
  await fetch('/api/upload', { method: 'POST', body: formData });
  fileInput.value = '';
});

// --- Tasks ---
function renderTasks(tasks) {
  const box = document.getElementById('tasks');
  box.innerHTML = '';

  if (!tasks.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No tasks yet — add one above.';
    box.appendChild(empty);
    return;
  }

  // Incomplete first, then completed, newest first within each group
  const sorted = [...tasks].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    return b.createdAt - a.createdAt;
  });

  sorted.forEach((task) => {
    const row = document.createElement('div');
    row.className = 'task-row' + (task.completed ? ' completed' : '');

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = task.completed;
    checkbox.addEventListener('change', () => toggleTask(task.id, checkbox.checked));
    row.appendChild(checkbox);

    const main = document.createElement('div');
    main.className = 'task-main';

    const text = document.createElement('div');
    text.className = 'task-text';
    text.textContent = task.text;
    main.appendChild(text);

    const meta = document.createElement('div');
    meta.className = 'task-meta';
    meta.textContent = task.completed
      ? `Done by ${task.completedBy} · ${new Date(task.completedAt).toLocaleString()}`
      : `Added by ${task.createdBy} · ${new Date(task.createdAt).toLocaleString()}`;
    main.appendChild(meta);

    row.appendChild(main);

    const del = document.createElement('button');
    del.className = 'task-delete';
    del.textContent = '✕';
    del.title = 'Delete task';
    del.addEventListener('click', () => deleteTask(task.id));
    row.appendChild(del);

    box.appendChild(row);
  });
}

async function toggleTask(id, completed) {
  await fetch(`/api/tasks/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ completed }),
  });
}

async function deleteTask(id) {
  await fetch(`/api/tasks/${id}`, { method: 'DELETE' });
}

document.getElementById('task-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = document.getElementById('task-input');
  const text = input.value.trim();
  if (!text) return;
  await fetch('/api/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  input.value = '';
});

// --- Check existing session on load ---
(async () => {
  const res = await fetch('/api/me');
  if (res.ok) {
    const data = await res.json();
    onLoggedIn(data.username);
  }
})();
