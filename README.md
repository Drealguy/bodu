# bodu

A tiny private chat + file-sharing app for two people. Real-time messaging (Socket.io) with per-user login and file uploads, no accounts beyond the two of you.

## Run locally

```
npm install
copy .env.example .env    # then edit SESSION_SECRET and SIGNUP_CODE
npm start
```

Open http://localhost:3000, sign up using the invite code you set in `.env`, then have your friend do the same on their own device (once deployed) or a second browser locally.

## How auth works

- `SIGNUP_CODE` in your environment is a one-time invite code required to create an account. Share it only with your friend, in a different channel than the app itself.
- Once you've both signed up, no one else can register without that code, and logins are per-person (bcrypt-hashed passwords).

## Data storage

- `data/users.json` and `data/messages.json` — plain JSON files, created automatically.
- `uploads/` — uploaded files, served only to logged-in users.

Both are gitignored and **must live on a persistent disk** in production, or you'll lose history/files on every redeploy/restart.

## Deploying so you can both reach it anywhere

Any host that runs a long-lived Node process works. Two straightforward options:

### Option A: Railway / Render (Docker or Node buildpack)

1. Push this folder to a private GitHub repo.
2. Create a new Web Service from that repo (Render) or a new project (Railway).
3. Set environment variables: `SESSION_SECRET`, `SIGNUP_CODE`, `NODE_ENV=production`.
4. Attach a **persistent volume/disk** mounted at `/app/data` and `/app/uploads` (Render calls this "Disk"; Railway has "Volumes"). Without this, uploads and chat history disappear on redeploy.
5. Deploy. You'll get a public HTTPS URL to share with your friend.

### Option B: Any small VPS (e.g. a $5 droplet)

```
git clone <your repo>
cd bodu
npm install
cp .env.example .env   # edit values
npm start
```

Run it under a process manager like `pm2` or a systemd service so it survives reboots, and put it behind a reverse proxy (Caddy or nginx) for free HTTPS via Let's Encrypt.

## Notes / limitations

- Single shared chat room — fine for two people, not built for group channels.
- File upload limit is 50MB per file (change `MAX_UPLOAD_MB` in `server.js`).
- Sessions are stored in memory, so everyone gets logged out if the server restarts — just log back in.
