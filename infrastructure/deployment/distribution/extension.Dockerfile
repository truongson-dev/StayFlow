FROM node:24.15.0-bookworm-slim@sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d
RUN apt-get update \
    && apt-get install -y --no-install-recommends git python3 openssl ca-certificates bash curl xz-utils tar \
    && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@11.25.0 \
    && test "$(node --version)" = v24.15.0 \
    && test "$(pnpm --version)" = 11.25.0
ENV CI=true
