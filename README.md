# Veelora — Self-hosted AI Shorts Generator

Turn a topic, a blog post, or a long YouTube video into vertical (9:16) short-form videos for YouTube Shorts, Instagram Reels and TikTok. Runs on your own machine with your own API keys.

## Features

| Tool | What it does |
|---|---|
| **Topic → Video** | Give a topic; get an AI-written script, voiceover, AI-generated scene images and captions, composed into a Short. |
| **Article → Video** | Paste a blog/article URL; it's summarized into a script and turned into a Short. |
| **YouTube → Viral Shorts** | Paste a YouTube URL; AI picks the most engaging moments and cuts 3/5/10 captioned vertical clips. |
| **SEO Generator** | Titles, descriptions, tags and hashtags for a topic. |

Also included: user accounts, a job queue with live progress, a dashboard, and optional email notifications and YouTube upload.

## Requirements

- [Docker](https://docs.docker.com/get-docker/) with Docker Compose
- A **Gemini API key** (scripts, clip selection, SEO) — free tier available at [Google AI Studio](https://aistudio.google.com/app/apikey)
- An **OpenAI API key** for image generation (`gpt-image-1`), or an Azure OpenAI deployment. Only needed for Topic/Article → Video.

Voiceover uses Microsoft Edge TTS, which needs no key.

## Quick start

```bash
git clone https://github.com/garvit586/ai-shorts-generator.git
cd ai-shorts-generator

# 1. Create your config and add your API keys
cp backend/.env.example backend/.env
#    then edit backend/.env: set GEMINI_API_KEY and OPENAI_API_KEY

# 2. Build and start everything
docker compose up --build
```

Then open **http://localhost:3000**, sign up, and create your first video.

| URL | What |
|---|---|
| http://localhost:3000 | Web app |
| http://localhost:8000/docs | API docs (Swagger) |

Generated videos and the database are stored in Docker volumes, so they survive restarts. Stop with `docker compose down` (add `-v` to also delete all data).

## Configuration

All settings live in `backend/.env` — see [backend/.env.example](backend/.env.example) for the full list with comments. The important ones:

| Variable | Required | Notes |
|---|---|---|
| `GEMINI_API_KEY` | Yes | |
| `OPENAI_API_KEY` | For video jobs | Image generation. See `.env.example` for Azure settings. |
| `ALLOW_SIGNUP` | No | Set to `false` after creating your account so nobody else can sign up and spend your API credits. The first account can always be created. |
| `MAX_JOBS_PER_DAY` / `MAX_CONCURRENT_JOBS` | No | Per-user limits (defaults `100` and `2`). Lower them if you share your instance. |
| `SCENE_IMAGE_COUNT` / `OPENAI_IMAGE_QUALITY` | No | Images per video and their quality — the main cost knobs. |
| `SMTP_*` | No | Email for password resets and "your video is ready" notifications. Leave blank to disable — password-reset links are then printed in the API logs (`docker compose logs api`). |
| `DATABASE_URL` | No | Leave unset to use the built-in SQLite database. Set to a `postgresql://` URL to use Postgres. |
| `JWT_SECRET` | No | Auto-generated on first run and stored with the database. Set it only if you want to manage it yourself. |
| `DEFAULT_VOICE` | No | Any [Edge TTS voice](https://learn.microsoft.com/azure/ai-services/speech-service/language-support?tabs=tts), e.g. `en-US-GuyNeural`. |

You don't need to change `FFMPEG_PATH` or `FONT_PATH` — Docker sets them.

### Running on a domain

The frontend bakes in the API address at build time. By default it's `http://localhost:8000`. To serve on a domain behind the included nginx (which routes `/` to the frontend and `/api/` to the backend), create a `.env` file **next to `docker-compose.yml`**:

```env
NEXT_PUBLIC_API_URL=https://yourdomain.com/api
```

Also set `APP_BASE_URL`, `FRONTEND_URL` and `CORS_ORIGINS` (e.g. `https://yourdomain.com`) in `backend/.env`, and rebuild with `docker compose up --build`. nginx only listens on plain HTTP — put it behind a TLS terminator (e.g. Cloudflare, Caddy, or certbot).

## Notes and limitations

- **API costs are yours.** Image generation is the main cost (`OPENAI_IMAGE_QUALITY=low` is about $0.016 per image; 5 images per video by default — see `SCENE_IMAGE_COUNT`). Jobs that fail for a reason retrying can't fix (missing key, video too long, no transcript) fail immediately instead of retrying, and timed-out jobs are never re-run automatically.
- **Keep it private.** There's no billing or abuse protection — anyone who can sign up can spend your keys. Run it on your own machine, or set `ALLOW_SIGNUP=false` if it's reachable by others.
- **YouTube → Shorts needs a residential IP.** YouTube often blocks video downloads from cloud/datacenter servers ("Sign in to confirm you're not a bot"). It works best on a home machine.
- **YouTube upload is optional and single-account.** Put your Google OAuth `client_secrets.json` in [secrets/](secrets/) and set `YOUTUBE_UPLOAD_EMAIL` in `backend/.env` to the account allowed to upload. The first authorization opens a browser, so generate `youtube_token.json` on a machine with a browser and copy it into `secrets/` as well.
- **Content policy.** YouTube restricts monetization of mass-produced or templated content and of reused clips without meaningful commentary. Review [YouTube's monetization policies](https://support.google.com/youtube/answer/1311392) before publishing at scale, and only clip videos you have the rights to use.

## Development without Docker

Requires Python 3.11+, Node 20+, and FFmpeg installed locally (set `FFMPEG_PATH`, `FFPROBE_PATH` and `FONT_PATH` in `backend/.env`).

```bash
# Backend API
cd backend
pip install -r requirements.txt
uvicorn api.main:app --reload --port 8000

# Worker (separate terminal, in backend/)
python -m worker.pool

# Frontend (separate terminal)
cd frontend
npm install
npm run dev
```

## Project structure

```
backend/
  api/          FastAPI app — routers (auth, jobs, shorts, seo, article) and middleware
  worker/       Worker pool that polls the job queue and runs pipelines
  pipeline/     LLM, TTS, image generation, FFmpeg composition, shorts clipping, SEO
  db/           SQLAlchemy models and the DB-backed job queue
frontend/       Next.js app (pages, components, blog content)
nginx/          Reverse proxy for running on a single domain
secrets/        Optional YouTube OAuth files (git-ignored)
```

The API never runs pipelines itself — it adds jobs to the database, and the worker processes pick them up. That keeps the web app responsive while videos render.

## License

[MIT](LICENSE)
