# Deploying MediaRecomm (free tier)

```
Browser ──► Vercel (React build)  ──/api/* rewrite──►  Render (Express API) ──► MongoDB Atlas (M0)
```

Vercel proxies `/api/*` to Render, so the browser only ever talks to `https://<app>.vercel.app`:
the auth cookie is first-party (no third-party-cookie blocking) and no CORS is involved.

| Piece | Service | Free-tier caveat |
|---|---|---|
| Frontend | Vercel Hobby | none that matter |
| Backend | Render free web service | sleeps after 15 min idle; first request then takes ~30–60 s. The 5-min profile cron only runs while awake. |
| Classifier | **not deployed** | see below — posts are saved without topics |
| Database | MongoDB Atlas M0 | 512 MB storage |

Do the steps in order — each produces a URL the next one needs.

## 1. MongoDB Atlas

1. https://cloud.mongodb.com → create a free **M0** cluster.
2. **Database Access** → add a user (password auth). Avoid `@ : / ?` in the password or URL-encode them.
3. **Network Access** → add `0.0.0.0/0` (Render free instances have no fixed IP).
4. **Connect → Drivers** → copy the URI and add the database name before the `?`:
   `mongodb+srv://USER:PASS@cluster0.xxxxx.mongodb.net/Reddit?retryWrites=true&w=majority`
5. Copy your local data across:
   ```bash
   cd backend
   node scripts/migrateToAtlas.js "mongodb://127.0.0.1:27017/Reddit" "<atlas-uri>"
   ```
   (Re-run with `--drop` at the end to overwrite.)

## 2. Topic classifier (not deployed on the free plan)

Hugging Face now requires PRO ($9/mo) for Docker Spaces, its Inference API needs pre-paid
credits, and Render's free 512 MB can't hold bart-large-mnli. So the free deployment leaves
`CLS_SVC_URL` unset and the backend skips tagging (posts save normally, just without `topics`).

To turn it on later: with HF PRO, push `fastApi/` (it already has the Space `Dockerfile` and
`README.md` header) to a Docker Space, then set `CLS_SVC_URL=https://<hf-user>-<space>.hf.space`
(and `CLS_TIMEOUT_MS=120000`) on Render.

## 3. Push this repo to GitHub

Render and Vercel deploy from GitHub. Commit and push the current work (`backend/.env` is git-ignored — keep it that way).

## 4. Render (backend)

1. https://dashboard.render.com → **New → Blueprint** → select this repo. It reads `render.yaml`.
2. Fill in the prompted variables (copy values from `backend/.env`, except):
   - `DATABASE_URL` = the Atlas URI from step 1
   - `CLIENT_URL` = `https://<app>.vercel.app` — pick the Vercel project name now, you'll use it in step 5
   - `GOOGLE_REDIRECT_URI` = `https://<app>.vercel.app/api/v1/auth/google/callback`
   - `JWT_SECRET` is generated automatically.
3. After deploy, `https://mediarecomm-api.onrender.com/api/v1/health` → `{"ok":true}`
   (your hostname may differ — use the one Render shows).

## 5. Vercel (frontend)

1. In `frontend/vercel.json`, replace `REPLACE-WITH-RENDER-SERVICE.onrender.com` with your Render hostname. Commit and push.
2. https://vercel.com/new → import the repo → **Root Directory: `frontend`** → framework **Vite** → Project name = the `<app>` you chose → Deploy.
   No env vars needed: `frontend/.env.production` sets `VITE_API_BASE_URL=/api/v1`.
3. If Vercel gave you a different domain than you put in `CLIENT_URL` / `GOOGLE_REDIRECT_URI`, update those on Render.

## 6. Google Cloud Console

APIs & Services → Credentials → your OAuth client → **add** (keep the localhost entries for local dev):

- Authorised JavaScript origins: `https://<app>.vercel.app`
- Authorised redirect URIs: `https://<app>.vercel.app/api/v1/auth/google/callback`

If the consent screen is in **Testing** mode, only listed test users can sign in — add them or publish the app.

## Optional: keep the backend awake

A free monitor at https://uptimerobot.com pinging `https://<app>.vercel.app/api/v1/health` every 5 min keeps
the Render instance warm (and the recommendation cron running). One service running 24/7 fits in Render's 750 free hours/month.

## Troubleshooting

- **Login works but you're logged out on refresh** → you're calling the Render URL directly instead of going through `/api` on Vercel; check `vercel.json`.
- **`redirect_uri_mismatch`** → `GOOGLE_REDIRECT_URI` on Render and the Console entry must match character-for-character.
- **OTP e-mails never arrive** → Render's free tier may block outbound SMTP. Google sign-in still works; for e-mail OTP use an HTTP e-mail API (Resend, Brevo) or a paid instance.
- **Posts have no topics** → expected while `CLS_SVC_URL` is unset (see step 2).
