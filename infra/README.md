# ⚙️ Life Quest — Infrastructure

Deployment assets for the Life Quest platform: local Docker Compose stack,
production Kubernetes manifests (Kustomize base + overlays), Nginx reverse
proxy, and CI/CD workflows.

```
infra/
├── docker-compose.yml            # base stack: postgres, redis, api, worker, nginx
├── docker-compose.demo.yml       # the whole product with sample data (docs/DEMO.md)
├── docker-compose.override.yml   # dev conveniences (hot reload, exposed ports)
├── nginx/nginx.conf              # reverse proxy (local/dev)
├── k8s/
│   ├── base/                     # env-agnostic manifests + kustomization.yaml
│   └── overlays/
│       ├── staging/              # staging patches (replicas, host, tag)
│       └── prod/                 # prod patches (replicas, host, tag)
└── README.md                     # you are here
```

CI/CD lives at repo root under `.github/workflows/` (`ci.yml`, `deploy.yml`).

---

## 🐳 Run locally with Docker Compose

```bash
cd infra
cp ../backend/.env.example ../backend/.env      # fill in JWT secrets etc.
docker compose up --build
```

This starts Postgres 16, Redis 7, the NestJS **api** (runs `prisma migrate
deploy` then boots), the BullMQ **worker**, and **nginx**.

| Service   | URL                                  |
|-----------|--------------------------------------|
| API       | http://localhost:3000/api/v1         |
| Swagger   | http://localhost:3000/docs           |
| Health    | http://localhost:3000/api/v1/health  |
| Via Nginx | http://localhost/api/v1/health       |

The dev override (auto-merged) enables **hot reload** (`npm run start:dev`),
bind-mounts `../backend`, and exposes Postgres `5432` / Redis `6379` to the host.

Production-like run (base file only, no bind mounts / hot reload):

```bash
docker compose -f docker-compose.yml up --build
```

Common commands:

```bash
docker compose logs -f api worker      # tail logs
docker compose exec api sh             # shell into the API container
docker compose down -v                 # stop and wipe volumes
```

---

## ☸️ Deploy to Kubernetes

Manifests use **Kustomize** (`base` + `overlays/staging` + `overlays/prod`).

### Prerequisites
- A cluster with **ingress-nginx**, **cert-manager** (ClusterIssuer
  `letsencrypt-prod`), **metrics-server** (for the HPA), and a
  NetworkPolicy-capable CNI (Calico/Cilium).
- The backend image pushed to `ghcr.io/<owner>/api`.
- The **Secret** provisioned out-of-band (see below) — it is *not* in the
  kustomization on purpose.

The steps, the release checklist and rollback are in
[docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md).

### Database in production
The in-cluster `postgres` StatefulSet is fine for staging/self-hosted, but for
production a **managed database (RDS / Cloud SQL)** is strongly recommended
(backups, HA, PITR). To switch: point `DATABASE_URL` at the managed endpoint and
drop the StatefulSet from the prod overlay.

---

## 🔐 Environment variables

Every variable is described in `backend/.env.example`. In the cluster, plain values live
in `k8s/base/configmap.yaml` and secret ones in the Secret documented by
`k8s/base/secret.example.yaml`. For local work Compose reads `backend/.env`.

---

## 📈 Scaling notes

- **API** scales horizontally behind the Service via the **HPA**
  (`hpa.yaml`): CPU 70% / memory 80%, staging 1–3 replicas, prod 3–20.
  Requires metrics-server.
- **Worker** scales by replica count (BullMQ distributes jobs across
  consumers on the same Redis). Prod defaults to 2; raise for heavier queues.
- **Rolling updates** with `maxUnavailable: 0` keep the API available during
  deploys; readiness/startup probes gate traffic until `/api/v1/health` is OK.
- **Redis** is single-writer (`strategy: Recreate`); for durable/HA queues use
  managed Redis and point `REDIS_HOST`, `REDIS_PORT` and `REDIS_PASSWORD` at it.
- **Postgres**: vertical-scale the managed instance and add read replicas as
  needed; the app writes to the primary via `DATABASE_URL`.
- **NetworkPolicies** enforce default-deny ingress; only ingress-nginx reaches
  the API, and only api/worker/migrate reach Postgres/Redis.

---

## 🔁 CI/CD

| Workflow | Trigger | What it does |
|----------|---------|--------------|
| `.github/workflows/ci.yml` | PR / push to `main`,`develop` | Install, lint, prisma generate, unit + e2e (pg+redis services), build, Docker smoke build; Flutter analyze, tests and web build |
| `.github/workflows/deploy.yml` | push to `main` / `v*` tag | Build & push image to GHCR, run migrate Job, `kubectl apply -k` staging (main) or prod (tag) |

`deploy.yml` uses GitHub **Environments** (`staging` / `production`) for
required reviewers and per-env secrets (`KUBE_CONFIG_STAGING`,
`KUBE_CONFIG_PROD`). GHCR auth uses the built-in `GITHUB_TOKEN`.
