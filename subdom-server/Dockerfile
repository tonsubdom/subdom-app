FROM node:20-bullseye

WORKDIR /app

# ====== Инструменты для очистки метаданных перед публикацией в TON
# Storage (см. src/utils/fileSanitize.ts) — собираются из исходников с
# проверкой SHA256, не берутся из apt. Апгрейд версии = замена URL/хэша,
# осознанное действие.
RUN apt-get update && apt-get install -y --no-install-recommends \
      perl make gcc libperl-dev xz-utils ca-certificates curl qpdf \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL -o /tmp/exiftool.tar.gz \
      "https://sourceforge.net/projects/exiftool/files/Image-ExifTool-13.64.tar.gz/download" \
    && echo "dcb9f6be1f6705ee826a92d1522e3fec1d0b3749cdc061b03c46873d5fe204fc  /tmp/exiftool.tar.gz" | sha256sum -c - \
    && tar -xzf /tmp/exiftool.tar.gz -C /tmp \
    && cd /tmp/Image-ExifTool-13.64 && perl Makefile.PL && make install \
    && cd / && rm -rf /tmp/exiftool.tar.gz /tmp/Image-ExifTool-13.64

RUN curl -fsSL -o /tmp/ffmpeg.tar.xz \
      "https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/latest/ffmpeg-n9.1-latest-linux64-gpl-9.1.tar.xz" \
    && echo "756f21505777d765c8debd32f8a5104a5b46537e0da002928c0dbc2d9675920a  /tmp/ffmpeg.tar.xz" | sha256sum -c - \
    && tar -xJf /tmp/ffmpeg.tar.xz -C /tmp \
    && cp /tmp/ffmpeg-n9.1-latest-linux64-gpl-9.1/bin/ffmpeg /usr/local/bin/ffmpeg \
    && chmod +x /usr/local/bin/ffmpeg \
    && rm -rf /tmp/ffmpeg.tar.xz /tmp/ffmpeg-n9.1-latest-linux64-gpl-9.1

COPY package*.json ./

RUN npm ci

COPY . .

RUN mkdir -p dist

# CMD ниже запускает собранный dist/server-sqlite.js напрямую (не ts-node) —
# сборка обязана падать вместе с образом, если tsc не прошёл, иначе получим
# контейнер без dist/ и падение уже на старте.
RUN npm run build

RUN mkdir -p /app/db

EXPOSE 3000

# ВАЖНО: node напрямую, не "npx ts-node" — npx как PID 1 в контейнере не
# форвардит SIGTERM дочернему процессу (проверено локально: обёрнутый в npx
# process.on('SIGTERM') не срабатывает вообще), из-за чего graceful-shutdown
# чекпоинт WAL (см. server-sqlite.ts) никогда не выполнялся при `docker stop`
# на деплое — все записи со времени последнего автоматического чекпоинта
# SQLite (новые подписки на уведомления и т.п.) терялись при каждом передеплое.
# Голый node сигналы ловит корректно; dist/ здесь уже собран шагом выше.
CMD ["node", "dist/server-sqlite.js"]
