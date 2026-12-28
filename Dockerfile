# Stage 1: Build React + Vite frontend
FROM node:22-alpine AS frontend-builder
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Build Go backend binary
FROM golang:1.23-alpine AS backend-builder
WORKDIR /src/backend
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/freegrim .

# Stage 3: Minimal distroless runtime image (static Go binary, CA certs, tzdata, non-root)
FROM gcr.io/distroless/static-debian12:nonroot
WORKDIR /app
COPY --from=backend-builder /out/freegrim /app/freegrim
COPY --from=frontend-builder /src/frontend/dist /app/static

ENV PORT=8080 \
    STATIC_DIR=/app/static \
    GIN_MODE=release

USER nonroot:nonroot
EXPOSE 8080
ENTRYPOINT ["/app/freegrim"]
