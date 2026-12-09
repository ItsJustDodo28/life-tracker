# Life Tracker

Life Tracker is a React, Node.js, and MySQL application for managing projects,
pinning priority tasks, and tracking deadlines. I used it as my Docker project
for Eng. Azza Khalil’s Containerization Diploma.

![Life Tracker deployment pipeline](docs/Life-Tracker-Deployment-Pipeline.gif)

[Read the diploma report](docs/Life-Tracker-Containerization-Diploma-Report.pdf)

## What the lab covered

| Stage | Implementation |
| --- | --- |
| Build | Separate Docker images for the React + Vite frontend, Node.js API, and MySQL database |
| Scan | Trivy vulnerability scans and CycloneDX SBOMs. The final frontend, API, and database scans reported zero High or Critical findings. |
| Publish and sign | Private zot registry and Cosign verification against the image digests |
| Deploy | Docker Compose on Rocky Linux 9 in VirtualBox, with separate web and data networks and a persistent MySQL volume |
| Verify and monitor | NGINX HTTPS reverse proxy, API and database health checks, and Portainer logs and resource metrics |
| Recover | Offen and `mysqldump` for backups. An encrypted copy was restored and verified on a separate Rocky Linux VM. |

## Run the local demo

Use a Linux shell with Docker Engine, Docker Compose, OpenSSL, and curl. The demo
builds from source and exposes HTTP on loopback. The next section describes the
signed HTTPS deployment from the diploma.

```sh
set -eu
umask 077
mkdir -p .local
test -s .local/root-password || openssl rand -hex 32 > .local/root-password
test -s .local/app-password || openssl rand -hex 32 > .local/app-password
chmod 700 .local
chmod 644 .local/root-password .local/app-password

docker compose -f compose.local.yaml up -d --build --wait db
docker compose -f compose.local.yaml exec -T -u 0 db \
  cat /var/lib/mysql/public_key.pem > .local/mysql-public.pem.tmp
test -s .local/mysql-public.pem.tmp
mv .local/mysql-public.pem.tmp .local/mysql-public.pem
chmod 644 .local/mysql-public.pem

docker compose -f compose.local.yaml up -d --build --wait
curl -fsS http://127.0.0.1:8080/api/health
```

Open http://127.0.0.1:8080. Compose keeps the database in a named volume, and MySQL
loads the schema and sample rows when that volume is initialized. Keep the
generated password files with the corresponding local volume.

## Reproduce the Rocky Linux lab

The [Compose file](compose.yaml) and [backup override](compose.backup.yaml)
record the lab deployment. They reference image digests from the local zot
registry and use bind mounts for secrets, trust, and TLS files.

1. Start zot at `localhost:5000` on the Docker host. Build and push the frontend
   from `frontend/` and the DB from `database/`. For the API, build and push
   `localhost:5000/life-tracker/api:v2` from `backend/`. Then build and push
   `api:v3` with `Dockerfile.api-v3`, and build and push `api:v5` with
   `Dockerfile.api-v5`. The final recipes use historical lab image tags and
   package pins, so their availability depends on the upstream registries.
2. Record the three pushed digests, sign those exact references with your own
   Cosign key, and update their references in `compose.yaml`. The
   [scan evidence](reports/trivy/) records the lab’s baseline and final results.
3. Create the external `life-tracker-mysql` volume and supply the host files
   listed in Compose. The database and API need the same application password.
   Start MySQL first and export its RSA public key for the API. Supply your lab
   TLS certificate and key, then adapt the bind IP, HTTPS redirect, and CA
   locations to your environment.
4. Verify the images against your public key before deployment.
   [verify-images.sh](verify-images.sh) records the lab verification and
   targeted rollout checks for its loopback registry. Then start the stack with
   `docker compose -f compose.yaml -f compose.backup.yaml up -d`.

The diploma report documents the full sequence, security scan history, backup
schedule, and recovery exercise. The backup override writes scheduled archives
to the lab host. The separate recovery copy was encrypted with GnuPG.
