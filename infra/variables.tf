variable "region" {
  description = "AWS region of the pdev platform."
  type        = string
  default     = "us-west-1"
}

variable "github_repository" {
  description = "GitHub repository that plans, applies and deploys this project."
  type        = string
  default     = "darenhua/bettergoal-prototype"
}

variable "github_subject_prefixes" {
  description = "OIDC sub prefixes of the repository. GitHub may issue the immutable subject format (owner@id/repo@id) or the name form; both are trusted."
  type        = list(string)
  default     = ["repo:darenhua@59425042/bettergoal-prototype@1487854271", "repo:darenhua/bettergoal-prototype"]
}

variable "port_base" {
  description = "First of this project's ten loopback ports on the shared apps host (coding-agent: 3010-3019). Must not overlap another project's block."
  type        = number
  default     = 3010
}
