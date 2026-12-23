# Life Quest — Deployment

How the backend gets from a laptop to a Kubernetes cluster. The manifests are in
[`infra/`](../infra), the variables in [`backend/.env.example`](../backend/.env.example).

## 1. Environments

| Environment | Where | How |
|---|---|---|
| Demo | one machine | `infra/docker-compose.demo.yml`, see [DEMO.md](DEMO.md) |
| Development | one machine | `infra/docker-compose.yml` with the override file |
| Staging | Kubernetes namespace `lifequest-staging` | every push to `main` |
| Production | Kubernetes namespace `lifequest` | a tag `v*`, after approval in the GitHub environment `production` |

One image serves the API, the worker and the migrations. All configuration comes
from environment variables; the API refuses to start in production with a short or
example `JWT_ACCESS_SECRET` or with `CORS_ORIGINS=*`.

## 2. Release checklist

**Cluster**

- [ ] ingress-nginx, cert-manager with the ClusterIssuer `letsencrypt-prod`, metrics-server, a CNI that enforces NetworkPolicy
- [ ] DNS for the API host points at the ingress; the host in both overlays is yours
- [ ] Secret `lifequest-secrets` with the keys from `infra/k8s/base/secret.example.yaml`
- [ ] A managed PostgreSQL with backups, or a backup job for the built-in one; a restore has been tried

**GitHub**

- [ ] Environments `staging` and `production`, the latter with required reviewers
- [ ] Secrets `KUBE_CONFIG_STAGING` and `KUBE_CONFIG_PROD` (base64 kubeconfig). Without them the image is built, and the rollout is skipped

**Accounts, each optional**

| Feature | Variables | Also needed |
|---|---|---|
| Password reset by mail | `SMTP_URL`, `MAIL_FROM` | a sender domain with SPF and DKIM |
| Google sign-in | `GOOGLE_CLIENT_ID` | OAuth clients for web, Android, iOS |
| Apple sign-in | `APPLE_CLIENT_ID` | the capability in the App ID |
| Web subscription | `STRIPE_*` | a webhook to `/api/v1/subscription/webhook` |
| App Store purchases | `APPLE_SHARED_SECRET`, `APPLE_CLIENT_ID` | a subscription in App Store Connect |
| Google Play purchases | `GOOGLE_PLAY_*` | a service account with access to orders |
| Push | `FIREBASE_*` | a Firebase project |
| Coach texts | `AI_API_KEY` | |

**Stores and law**

- [ ] Privacy policy and terms are published; the client is built with `PRIVACY_POLICY_URL` and `TERMS_URL`
- [ ] Signing keys for Android and iOS exist and are backed up
- [ ] Purchases, push and sign-in were tried on real devices

## 3. Secrets

Never commit a filled-in Secret. Use Sealed Secrets, SOPS or External Secrets
Operator. Minimum set: `DATABASE_URL`, `POSTGRES_*` for the built-in database,
`REDIS_PASSWORD`, `JWT_ACCESS_SECRET`.

```bash
openssl rand -hex 32
```

Changing `JWT_ACCESS_SECRET` invalidates access tokens; clients get new ones with
their refresh token, users stay signed in.

## 4. What a rollout does

`.github/workflows/deploy.yml`:

1. builds the image, tags it with the commit or the version and pushes it to GHCR;
2. writes that tag into the overlay and renders it;
3. applies everything except the API and the worker, and waits for the Job `migrate`;
4. applies the API and the worker, and waits for both rollouts.

If the migration fails, the old version keeps running. By hand:

```bash
cd infra/k8s/overlays/prod
kustomize edit set image ghcr.io/lifequest/api=ghcr.io/<owner>/api:<tag>
kustomize build . > /tmp/release.yaml

kubectl -n lifequest delete job/migrate --ignore-not-found
kubectl apply -f /tmp/release.yaml --selector 'app.kubernetes.io/name notin (api, worker)'
kubectl -n lifequest wait --for=condition=complete job/migrate --timeout=300s
kubectl apply -f /tmp/release.yaml
kubectl -n lifequest rollout status deployment/api
kubectl -n lifequest rollout status deployment/worker
```

The first apply creates the namespace; the Secret has to exist before the Job can run,
so on a new cluster create both first.

**Rollback:** `kubectl -n lifequest rollout undo deployment/api` and the same for
`worker`. The schema is not rolled back, so migrations must work with the previous
version too: add first, move the data, remove in a later release.

**Before the migration `release_hardening`** back up the database: besides new
columns it cleans up existing rows. See `backend/prisma/migrations/README.md`.

## 5. Web client

`mobile/web.Dockerfile` builds the web client into an nginx image. The manifests cover
the backend only: publish the client on any static hosting or run that image, and put
its origin into `CORS_ORIGINS`.

## 6. Operations

| What | Where |
|---|---|
| Liveness, readiness | `/api/v1/health`, `/api/v1/health/ready`; the worker answers on port 9464 |
| Metrics | `/metrics` on both; the NetworkPolicy admits the namespace of Prometheus |
| Logs | JSON on stdout, without tokens and cookies |
| Scaling | HPA for the API; replicas by hand for the worker |
| Scheduled jobs | run inside the API; a Redis lock keeps them to one replica |

Redis holds the job queue and rate limits. Losing it does not lose progress: work that
follows a completed quest is recorded in PostgreSQL and retried from there.

Not included: dashboards and alerts, tracing, backups of the built-in PostgreSQL,
image signing.
