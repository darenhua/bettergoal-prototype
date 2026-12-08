output "web_url" {
  value = local.base_urls["web"]
}

output "web_health_url" {
  value = "${local.base_urls["web"]}/health"
}

output "deploy_document" {
  value = aws_ssm_document.deploy.name
}

output "github_plan_role_arn" {
  value = aws_iam_role.github_plan.arn
}

output "github_apply_role_arn" {
  value = aws_iam_role.github_apply.arn
}
