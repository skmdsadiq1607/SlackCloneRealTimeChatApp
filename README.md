# Real-Time Chat Application (Slack Clone)

MERN + Socket.IO project based on the PRD.

## Open in VS Code
```bash
cd realtime-chat-app
code .
```

## Setup
```bash
npm run install:all
```

Create environment files:
```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Start MongoDB and Redis locally, then run:
```bash
npm run dev
```

Client: http://localhost:5173  
Server: http://localhost:5000

## Password reset email setup

The manual email/password login flow sends a verification code when a user enters a wrong password or clicks "Forgot password?". Google-authenticated users are excluded from this reset flow.

For deployment on Render, use an HTTPS email provider such as Resend. This avoids SMTP port timeouts that can happen with Gmail SMTP on hosted platforms.

```bash
RESEND_API_KEY=
RESEND_FROM=ChatRoom <onboarding@resend.dev>
```

The backend still supports SMTP as a fallback:

```bash
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
```

In production, password reset emails require either `RESEND_API_KEY` or SMTP to be configured. Local development still logs the code to the server console when no email sender is configured.

If the backend is deployed on Render using `render.yaml`, the email variables are already listed as secret environment variables. Set their values in the Render dashboard before deploying. If the frontend is deployed separately, set `VITE_API_URL` to your deployed backend API URL ending in `/api/v1`, for example:

```bash
VITE_API_URL=https://your-backend.onrender.com/api/v1
VITE_SOCKET_URL=https://your-backend.onrender.com
```

## Included features
- JWT register/login/current-user
- Channels CRUD basics
- Channel messages
- Message edit/delete
- Emoji reactions
- Thread replies
- Direct messages
- Socket.IO rooms
- Typing indicator
- Online/offline presence
- Basic React workspace UI

## Not production-ready yet
File upload signed URLs, full Redis adapter scaling, refresh-token rotation, admin panel polish, and full audit logging still need hardening before deployment.
