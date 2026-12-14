FROM python:3.11-slim

# Install FFmpeg + font for text overlays
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    fonts-dejavu-core \
    curl \
    libpq-dev \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# Deno: JavaScript runtime yt-dlp needs to solve YouTube's challenges
COPY --from=denoland/deno:bin /deno /usr/local/bin/deno

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Default command — override in docker-compose for worker
CMD ["uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000"]
