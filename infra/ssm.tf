# Discovery records read by the pdev status dashboard, and (host) by the
# apps host itself: `pdev-app sync-registry` registers every project that
# publishes port_base here. Keep these names and shapes stable.

resource "aws_ssm_parameter" "servers" {
  name = "/pdev/projects/${local.name}/servers"
  type = "String"
  value = jsonencode([
    {
      name   = "web"
      url    = local.base_urls["web"]
      health = "${local.base_urls["web"]}/health"
    },
  ])
}



resource "aws_ssm_parameter" "host" {
  name = "/pdev/projects/${local.name}/host"
  type = "String"
  value = jsonencode({
    instance_id     = local.host_id
    public_ip       = local.host_ip
    hostname        = local.hostname
    hostnames       = local.hostnames
    port_base       = var.port_base
    ports           = "${var.port_base}-${var.port_base + 9}"
    repo_url        = "https://github.com/${var.github_repository}.git"
    deploy_document = aws_ssm_document.deploy.name
  })
}
