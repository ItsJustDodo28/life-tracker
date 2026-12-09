FROM golang:1.27.4-alpine3.24 AS gosu-build
RUN CGO_ENABLED=0 GOTOOLCHAIN=local GOBIN=/out \
    go install -trimpath github.com/tianon/gosu@v0.0.0-20261025094355-29b939aa5bd4

FROM mysql:8.4@sha256:dda33f32f0a2dce4cdbf3ffc3ea4db2a99d8f3fa4f22ad41986995f5b9fa46e5
RUN rpm -e mysql-shell
COPY --from=gosu-build /out/gosu /usr/local/bin/gosu
COPY 01-schema.sql 02-demo-data.sql /docker-entrypoint-initdb.d/
