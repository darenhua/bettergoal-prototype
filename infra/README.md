# Production deployment

Generated from `release.toml` by the `release-local-project` skill; edit
`release.toml` and re-render instead of hand-editing generated files.

coding-agent runs on the **shared pdev apps host**, one EC2 instance that serves
every pdev project behind Caddy. The platform stack
(`~/code/pdev/infrastructure/platform`, `apps_host.tf`) owns the host. This
stack only registers coding-agent on it.

```
client ──https──▶ Caddy :443 (Let's Encrypt)
    https://web.coding-agent.<domain>/* -> web 127.0.0.1:3010/*
    https://web.coding-agent.<domain>/health -> web 127.0.0.1:3010/health
```

`<domain>` is `/pdev/platform/apps_host_domain` (`52-8-99-85.sslip.io`).


## What this stack owns

| Path                 | What                                                                 |
| -------------------- | -------------------------------------------------------------------- |
| `versions.tf`        | backend (`pdev-tfstate-277362198926`, `projects/coding-agent/`)           |
| `platform.tf`        | reads `/pdev/platform/*`, including `apps_host_*`                    |
| `deploy.tf`          | SSM document `pdev-deploy-coding-agent`: runs only `deploy-app coding-agent <ref>` |
| `ssm.tf`             | `/pdev/projects/coding-agent/{servers,database,s3,host}`; `host` carries the port block (3010-3019) and repo URL the host registers from |
| `app_access.tf`      | only with `[s3] app_access`: role `pdev-app-coding-agent` (S3 on the project prefix, assumable by the host role only) and `/pdev/projects/coding-agent/app_access`, which the host's pdev-creds uses to serve the app 1-hour credentials |
| `github.tf`          | OIDC roles: plan (PRs) and apply (main)                              |
| `../pdev-app.json`   | build command, servers, ports, public routes and Origin allowlist; read by `deploy-app` on every deploy |

## Releasing

Actions → **Release** → Run workflow on `main` (optionally a SHA or branch):

```sh
gh workflow run release.yaml --ref main
gh workflow run release.yaml --ref main -f ref=<sha>
```

The workflow first applies this stack if the plan has changes. It then sends
`pdev-deploy-coding-agent` to the apps host, and the host runs
`deploy-app coding-agent <sha>`. That builds into `/opt/apps/coding-agent/releases/<sha>`,
regenerates `app-coding-agent-<server>.service` from `pdev-app.json`, switches `current`,
restarts and health-checks. If the health check fails it switches back to the
previous release. Only when the release is healthy does it rewrite
`/etc/caddy/sites/coding-agent.caddy` and reload Caddy. Last, the workflow checks
`/health` and an MCP `tools/list` through the public URL.

Pull requests that touch `infra/` get a plan comment.

## What CI can and cannot do

- **Apply role** (main only): this project's state and SSM parameters, and
  `ssm:SendCommand` for exactly `pdev-deploy-coding-agent` on exactly the apps host.
  It cannot change IAM, EC2 or the SSM document, so it cannot run anything else
  as root on a host other projects share.
- **Both roles** have ReadOnlyAccess for convenience, with explicit Denies on
  object reads and writes outside `projects/coding-agent/` (no platform state, no
  other projects' state, no bucket data) and on every secret value except
  `pdev/coding-agent/*`.
- IAM, the deploy document and anything else outside that list are applied
  locally: `infra/scripts/tf.sh apply`.
- The OIDC trust matches both subject forms. For example `repo:darenhua@59425042/bettergoal-prototype@1487854271:...`.

## Running Terraform locally

```sh
aws sso login --profile pdev-admin
infra/scripts/tf.sh init
infra/scripts/tf.sh plan
infra/scripts/tf.sh apply
```

## On the host (SSM Session Manager, no SSH)

```sh
ID=$(aws ssm get-parameter --profile pdev-admin --region us-west-1 \
  --name /pdev/platform/apps_host_instance_id --query Parameter.Value --output text)
aws ssm start-session --profile pdev-admin --region us-west-1 --target "$ID"
```

- `sudo deploy-app coding-agent <sha|branch>` deploys by hand
- `sudo pdev-app list` lists projects, port blocks and current releases
- `journalctl -u 'app-coding-agent-*' -f` is the app log; `journalctl -u caddy` covers TLS
- `/var/log/caddy/coding-agent.access.log` is the access log (no auth headers, no bodies)
- `/etc/apps/coding-agent/env` (root 600) is rewritten on every deploy. It holds
  `NODE_ENV=production`, `DATABASE_URL=file:/var/lib/apps/coding-agent/coding-agent.db`
  (the local libsql file) and `POSTGRES_URL`, which comes from the
  `DATABASE_URL` key of the secret `pdev/coding-agent/database`. `PORT` and `HOST`
  come from the systemd unit.
- App users cannot reach the instance metadata service, so coding-agent's code has
  no AWS credentials. Only root uses the host role, for secrets and deploys.
