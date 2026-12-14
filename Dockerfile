# syntax=docker/dockerfile:1
FROM node@sha256:4660b1ca8b28d6d1906fd644abe34b2ed81d15434d26d845ef0aced307cf4b6f AS node
FROM eclipse-temurin@sha256:e1a6ad3d4280bd8c0e501c240b51c85534caf2322a2ae9156fc64ed263f3892f AS engines
RUN apt-get update && apt-get install -y --no-install-recommends git python3 ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY build-engines.py upstream-lock.json ./
COPY patches ./patches
ENV MAVEN_OPTS="-Xmx768m -XX:ActiveProcessorCount=1"
RUN python3 build-engines.py --destination /build/output
FROM node AS adapter
WORKDIR /build/adapter
COPY adapter/package.json adapter/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-fund && npm cache clean --force
COPY adapter ./
FROM eclipse-temurin@sha256:22979b66470fe2b26bfe2716793388ddcc131cc6965772f1d0383c8154138fdd
COPY --from=node /usr/local/bin/node /usr/local/bin/node
RUN node --version && java --version && node -e "require('node:sqlite')"
WORKDIR /app
COPY --from=engines /build/output/artifacts ./artifacts
COPY --from=engines /build/output/data ./data
COPY --from=engines /build/output/provenance.json ./provenance.json
COPY --from=adapter /build/adapter ./adapter
COPY runtime ./runtime
COPY notices ./notices
RUN mkdir -p /app/upstream/regular/calculadora/db /app/regular/calculadora/db /app/simples/calculadora/db \
 && ln -s /app/data/calculadora-pro.db /app/upstream/regular/calculadora/db/calculadora-pro.db \
 && ln -s /app/data/calculadora-pro.db /app/regular/calculadora/db/calculadora-pro.db \
 && ln -s /app/data/calculadora-pro.db /app/simples/calculadora/db/calculadora-pro.db \
 && chmod -R a-w /app && chmod 444 /app/data/calculadora-pro.db
USER 10001:10001
ENV PORT=3000 HOST=0.0.0.0 APP_ENV=production CALCULATRIBUTO_ROOT=/app INDEXABLE=false
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=6s --start-period=180s --retries=3 CMD ["node","/app/runtime/health.mjs"]
ENTRYPOINT ["node","--max-old-space-size=128","/app/runtime/supervisor.mjs"]
