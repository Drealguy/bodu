let me = null;
let socket = null;
let serverToday = null; // today's date key according to the server
let lastQualified = false;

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
  document.getElementById('me-avatar').replaceWith(makeAvatarWithId(username));
  authScreen.classList.add('hidden');
  appScreen.classList.remove('hidden');

  const [messagesRes, tasksRes, usersRes, streakRes] = await Promise.all([
    fetch('/api/messages'),
    fetch('/api/tasks'),
    fetch('/api/users'),
    fetch('/api/streak'),
  ]);
  const history = await messagesRes.json();
  document.getElementById('messages').innerHTML = '';
  history.forEach(renderMessage);
  scrollToBottom();

  const usernames = await usersRes.json();
  populateOwnerSelect(usernames);

  const streak = await streakRes.json();
  lastQualified = streak.qualifiedToday;
  renderStreak(streak);

  const tasks = await tasksRes.json();
  renderTasks(tasks);

  socket = io();
  socket.on('chat message', (msg) => {
    renderMessage(msg);
    scrollToBottom();
  });
  socket.on('tasks', renderTasks);
  socket.on('streak', renderStreak);
  socket.on('presence', renderPresence);
}

function populateOwnerSelect(usernames) {
  const select = document.getElementById('task-owner');
  select.innerHTML = '';
  const sorted = [me, ...usernames.filter((u) => u !== me)];
  sorted.forEach((u) => {
    const opt = document.createElement('option');
    opt.value = u;
    opt.textContent = u === me ? 'For me' : `For ${u}`;
    select.appendChild(opt);
  });

  // Chat header shows the other person
  const friend = usernames.find((u) => u !== me);
  if (friend) {
    document.getElementById('friend-name').textContent = friend;
    const avatar = document.getElementById('friend-avatar');
    avatar.textContent = friend.charAt(0).toUpperCase();
    avatar.style.background = colorFor(friend);
    avatar.classList.remove('hidden');
  }
}

// --- Streak ---
function renderStreak(data) {
  serverToday = data.date;

  document.getElementById('streak-count').textContent = data.streak;
  document.getElementById('today-date').textContent = new Date().toLocaleDateString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric',
  });

  const progress = document.getElementById('streak-progress');
  progress.innerHTML = '';
  data.today.forEach((p) => {
    const row = document.createElement('div');
    row.className = 'progress-row';

    const name = document.createElement('span');
    name.className = 'progress-name';
    name.textContent = p.username === me ? 'You' : p.username;
    row.appendChild(name);

    const track = document.createElement('div');
    track.className = 'progress-track';
    const fill = document.createElement('div');
    fill.className = 'progress-fill';
    const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
    fill.style.width = `${pct}%`;
    if (p.total && p.done === p.total) fill.classList.add('full');
    track.appendChild(fill);
    row.appendChild(track);

    const count = document.createElement('span');
    count.className = 'progress-count';
    count.textContent = p.total ? `${p.done}/${p.total}` : '—';
    row.appendChild(count);

    progress.appendChild(row);
  });

  const status = document.getElementById('streak-status');
  const card = document.getElementById('streak-card');
  if (data.qualifiedToday) {
    status.textContent = 'Streak secured for today — see you tomorrow! 🎉';
    card.classList.add('secured');
  } else {
    card.classList.remove('secured');
    const noTasks = data.today.filter((p) => p.total === 0).map((p) => (p.username === me ? 'you' : p.username));
    const pending = data.today.filter((p) => p.total > 0 && p.done < p.total).map((p) => (p.username === me ? 'you' : p.username));
    if (noTasks.length === data.today.length) {
      status.textContent = 'Add a task each to start today’s streak.';
    } else if (noTasks.length) {
      status.textContent = `Waiting on ${noTasks.join(' and ')} to add a task for today.`;
    } else {
      status.textContent = `Waiting on ${pending.join(' and ')} to finish up…`;
    }
  }

  // Celebrate the moment the day flips to secured
  if (data.qualifiedToday && !lastQualified) {
    card.classList.add('celebrate');
    setTimeout(() => card.classList.remove('celebrate'), 1200);
  }
  lastQualified = data.qualifiedToday;
}

function renderPresence(onlineUsernames) {
  const el = document.getElementById('presence');
  const others = onlineUsernames.filter((u) => u !== me);
  if (others.length) {
    el.textContent = 'Online';
    el.classList.add('online');
  } else {
    el.textContent = 'Offline';
    el.classList.remove('online');
  }
}

function makeAvatarWithId(name) {
  const el = makeAvatar(name);
  el.id = 'me-avatar';
  el.classList.add('rail-avatar');
  el.title = name;
  return el;
}

// --- Chat ---
function fmtWhen(ts) {
  const d = new Date(ts);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase().replace(' ', '');
  const now = new Date();
  const dayKey = (x) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(d) === dayKey(now)) return `Today, ${time}`;
  if (dayKey(d) === dayKey(yesterday)) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
}

function renderMessage(msg) {
  const row = document.createElement('div');
  row.className = 'msg' + (msg.username === me ? ' me' : '');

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
  row.appendChild(bubble);

  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.textContent = msg.username === me
    ? `✓ ${fmtWhen(msg.timestamp)} · You`
    : fmtWhen(msg.timestamp);
  row.appendChild(meta);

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
function taskRow(task) {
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
    ? `Done · ${new Date(task.completedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
    : `Added by ${task.createdBy}`;
  main.appendChild(meta);

  row.appendChild(main);

  const owner = task.owner || task.createdBy;
  const chip = document.createElement('span');
  chip.className = 'owner-chip';
  chip.style.background = colorFor(owner);
  chip.textContent = owner === me ? 'You' : owner;
  row.appendChild(chip);

  const del = document.createElement('button');
  del.className = 'task-delete';
  del.textContent = '✕';
  del.title = 'Delete task';
  del.addEventListener('click', () => deleteTask(task.id));
  row.appendChild(del);

  return row;
}

function renderTasks(tasks) {
  const todayBox = document.getElementById('tasks-today');
  const earlierBox = document.getElementById('tasks-earlier');
  const earlierSection = document.getElementById('earlier-section');
  todayBox.innerHTML = '';
  earlierBox.innerHTML = '';

  const sorted = [...tasks].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    return b.createdAt - a.createdAt;
  });

  const todayTasks = sorted.filter((t) => !serverToday || t.date === serverToday);
  const earlierTasks = sorted.filter((t) => serverToday && t.date !== serverToday);

  if (!todayTasks.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Nothing for today yet — add a task to keep the streak alive.';
    todayBox.appendChild(empty);
  } else {
    todayTasks.forEach((t) => todayBox.appendChild(taskRow(t)));
  }

  earlierSection.classList.toggle('hidden', !earlierTasks.length);
  earlierTasks.forEach((t) => earlierBox.appendChild(taskRow(t)));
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
  const owner = document.getElementById('task-owner').value;
  await fetch('/api/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, owner }),
  });
  input.value = '';
});

// --- Invite friend modal ---
const inviteModal = document.getElementById('invite-modal');
const inviteLinkInput = document.getElementById('invite-link');
const inviteCodeText = document.getElementById('invite-code-text');

function showInvite(code) {
  inviteLinkInput.value = `${location.origin}/?invite=${encodeURIComponent(code)}`;
  inviteCodeText.textContent = code;
  inviteModal.classList.remove('hidden');
}

document.getElementById('invite-btn').addEventListener('click', async () => {
  const res = await fetch('/api/invite');
  const data = await res.json();
  showInvite(data.code);
});

document.getElementById('copy-invite').addEventListener('click', async () => {
  const btn = document.getElementById('copy-invite');
  try {
    await navigator.clipboard.writeText(inviteLinkInput.value);
  } catch {
    inviteLinkInput.select();
    document.execCommand('copy');
  }
  btn.textContent = 'Copied!';
  setTimeout(() => { btn.textContent = 'Copy'; }, 1500);
});

document.getElementById('regen-invite').addEventListener('click', async () => {
  const res = await fetch('/api/invite/regenerate', { method: 'POST' });
  const data = await res.json();
  showInvite(data.code);
});

document.getElementById('close-invite').addEventListener('click', () => {
  inviteModal.classList.add('hidden');
});

inviteModal.addEventListener('click', (e) => {
  if (e.target === inviteModal) inviteModal.classList.add('hidden');
});

// If opened through an invite link, jump to sign-up with the code filled in
(() => {
  const invite = new URLSearchParams(location.search).get('invite');
  if (invite) {
    document.getElementById('register-invite').value = invite;
    registerPanel.classList.remove('hidden');
    loginPanel.classList.add('hidden');
  }
})();

// --- Narrow screens: toggle between tasks and chat ---
const tasksToggle = document.getElementById('tasks-toggle');
const chatToggle = document.getElementById('chat-toggle');

chatToggle.addEventListener('click', () => {
  document.body.classList.add('chat-open');
  chatToggle.classList.add('active');
  tasksToggle.classList.remove('active');
});

tasksToggle.addEventListener('click', () => {
  document.body.classList.remove('chat-open');
  tasksToggle.classList.add('active');
  chatToggle.classList.remove('active');
});

// --- Check existing session on load ---
(async () => {
  const res = await fetch('/api/me');
  if (res.ok) {
    const data = await res.json();
    onLoggedIn(data.username);
  }
})();
