# Shared pdev platform outputs, published by the platform stack
# (~/code/pdev/infrastructure/platform). The apps host is shared by every
# project; this stack only registers coding-agent on it.
data "aws_caller_identity" "current" {}

data "aws_ssm_parameter" "platform" {
  for_each = toset([
    "apps_bucket",
    "github_oidc_provider_arn",
    "apps_host_instance_id",
    "apps_host_ip",
    "apps_host_domain",
  ])
  name = "/pdev/platform/${each.key}"
}

locals {
  name        = "coding-agent"
  account_id  = data.aws_caller_identity.current.account_id
  apps_bucket = nonsensitive(data.aws_ssm_parameter.platform["apps_bucket"].value)
  oidc_arn    = nonsensitive(data.aws_ssm_parameter.platform["github_oidc_provider_arn"].value)
  host_id     = nonsensitive(data.aws_ssm_parameter.platform["apps_host_instance_id"].value)
  host_ip     = nonsensitive(data.aws_ssm_parameter.platform["apps_host_ip"].value)
  host_domain = nonsensitive(data.aws_ssm_parameter.platform["apps_host_domain"].value)

  # deploy-app publishes server <s> of project <p> at <s>.<p>.<domain>.
  servers   = ["web"]
  hostnames = { for s in local.servers : s => "${s}.${local.name}.${local.host_domain}" }
  base_urls = { for s, h in local.hostnames : s => "https://${h}" }
  hostname  = local.hostnames[local.servers[0]]
}
