<!-- release-local-project:begin — generated from release.toml; re-render, do not edit by hand -->
## Prod and dev resources

coding-agent runs in prod on the shared pdev apps host (AWS 277362198926, us-west-1), next to other
projects. AWS commands use profile `pdev-admin`; if it has expired, ask the user to run
`aws sso login --sso-session personal`. A slot worktree also has a `CLAUDE.local.md` with its own ports,
database and prefix: use those for dev work, never prod.

- **Prod URLs:**
  - web: https://web.coding-agent.52-8-99-85.sslip.io/ (health /health)
- **Release** (from `main` only): `gh workflow run release.yaml -R darenhua/bettergoal-prototype --ref main` (add `-f ref=<sha>` to pin).
  Status: `gh run list -R darenhua/bettergoal-prototype --workflow release.yaml -L 5`. Failures: `gh run view <id> -R darenhua/bettergoal-prototype --log-failed`.
- **Prod logs** (read only this project's units and log; the host is shared):
  ```sh
  ID=$(aws ssm get-parameter --profile pdev-admin --region us-west-1 --name /pdev/platform/apps_host_instance_id --query Parameter.Value --output text)
  CID=$(aws ssm send-command --profile pdev-admin --region us-west-1 --instance-ids "$ID" --document-name AWS-RunShellScript \
    --parameters '{"commands":["journalctl -u app-coding-agent-* -n 200 --no-pager","tail -n 50 /var/log/caddy/coding-agent.access.log"]}' \
    --query Command.CommandId --output text)
  sleep 5; aws ssm get-command-invocation --profile pdev-admin --region us-west-1 --instance-id "$ID" --command-id "$CID" --query StandardOutputContent --output text
  ```
  Units: `app-coding-agent-web`. Prod env: `/etc/apps/coding-agent/env` (do not print it).
- **Slots:** from the Mac, `pdev ga --project coding-agent create|start|stop|browser slot-<N>`; `pdev ga --project coding-agent status`.
- **Infra:** `infra/README.md`. Terraform: `infra/scripts/tf.sh plan` (IAM changes apply locally, never from CI).
<!-- release-local-project:end -->
