# MinIO n'est plus publié sur Docker Hub/Quay : build depuis les sources (version figée).
FROM golang:1.24-alpine AS build
ARG MINIO_VERSION=RELEASE.2024-12-18T13-15-44Z
ENV CGO_ENABLED=0 GOTOOLCHAIN=auto
RUN apk add --no-cache git && go install -trimpath github.com/minio/minio@${MINIO_VERSION}

FROM alpine:3.20
RUN apk add --no-cache ca-certificates curl
COPY --from=build /go/bin/minio /usr/local/bin/minio
EXPOSE 9000 9001
ENTRYPOINT ["minio"]
