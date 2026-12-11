# Deployment Guide

This guide covers Google Cloud OAuth setup and deploying CH Classroom Hub to Vercel.

## 1. Google Cloud Console Setup

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a project.
2. Go to **APIs & Services > Library** and enable:
   - Google Classroom API
   - Google Drive API
   - Google Calendar API (needed for calendar sync)
3. Go to **APIs & Services > OAuth consent screen**:
   - Choose **External** (or Internal if deploying only for a single Workspace domain).
   - Fill in the app name, support email, and developer contact email.
   - Add the scopes requested by `src/config/google.js`:
     - `https://www.googleapis.com/auth/classroom.courses.readonly`
     - `https://www.googleapis.com/auth/classroom.coursework.me.readonly`
     - `https://www.googleapis.com/auth/classroom.announcements.readonly`
     - `https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly`
     - `https://www.googleapis.com/auth/classroom.topics.readonly`
     - `https://www.googleapis.com/auth/drive.appdata`
     - `https://www.googleapis.com/auth/calendar.events`
     - `openid`, `email`, and `profile`
   - While the consent screen is in **Testing** mode, add every tester's email under **Test users**; otherwise sign-in will be blocked for other users.
4. Go to **APIs & Services > Credentials**:
   - Click **Create Credentials > OAuth client ID** and select **Web application**.
   - Add **Authorized JavaScript origins**: `http://localhost:5173` for local development and your production URL (for example `https://classrooms-hub.vercel.app`).
   - Add matching **Authorized redirect URIs** if prompted, then save and copy the **Client ID**.

## 2. Environment Variables

Only the public Google OAuth Client ID is needed at build time:

```env
VITE_GOOGLE_CLIENT_ID=your-client-id-here.apps.googleusercontent.com
```

Do not put private credentials into `VITE_*` environment variables, as `VITE_*` values are embedded into the public client bundle.

## 3. Deploying to Vercel

### Vercel CLI

```bash
npm i -g vercel
vercel
```

Add `VITE_GOOGLE_CLIENT_ID` in **Project Settings > Environment Variables** on Vercel, then deploy to production:

```bash
vercel --prod
```

### GitHub Integration

1. Push the repository to GitHub.
2. Import the project in Vercel.
3. Add `VITE_GOOGLE_CLIENT_ID` in Environment Variables.
4. Vercel runs `npm run build` and serves `dist/` using the headers and rewrites in `vercel.json`.

## 4. Exam Seating Proxy Configuration

- Development (`vite.config.js`) proxies `/api/exam-room` to `http://www.scibase.kmutnb.ac.th/examroom/datatrain.php`.
- Production runs the Vercel Serverless Function `api/exam-room.js` (while `vercel.json` excludes `/api/` from the SPA catch-all rewrite). Keep `UPSTREAM_EXAM_URL` in `api/exam-room.js` and the target in `vite.config.js` aligned if the university moves endpoints (and switch to HTTPS once supported).
- Make sure `VITE_GOOGLE_CLIENT_ID` is available to Serverless Runtime in Vercel **Project Settings > Environment Variables** (or set `GOOGLE_CLIENT_ID`) so `/api/exam-room` binds token checks strictly to your OAuth Client ID.
- Optional distributed rate limiting: add `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in Vercel Environment Variables to enforce rate limits across all serverless instances (without them, `api/exam-room.js` uses an in-memory per-instance fallback).

## 5. Existing Google Apps Script Installations

The web app no longer sends Gmail or Discord notifications. This does not disable Google Apps Script projects that users previously installed: those run independently in the user's Google account. Remove the project's time-driven trigger in [Google Apps Script](https://script.google.com/) (or disable/delete the project) to stop any existing scheduled messages.
