terraform {
  required_version = "~> 1.17"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }

  # Bucket and region are passed to `terraform init -backend-config`.
  backend "s3" {
    key          = "taskflow/network.tfstate"
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project   = "taskflow"
      ManagedBy = "terraform"
    }
  }
}
