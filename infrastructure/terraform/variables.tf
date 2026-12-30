variable "aws_region" {
  description = "AWS region for the network."
  type        = string
}

# Explicit, because moving a subnet to another zone replaces it with everything inside.
variable "availability_zones" {
  description = "The two zones of the subnets, such as eu-west-1a and eu-west-1b."
  type        = list(string)

  validation {
    condition     = length(var.availability_zones) == 2 && length(distinct(var.availability_zones)) == 2
    error_message = "availability_zones must contain two different zones."
  }
}

variable "vpc_cidr" {
  description = "VPC IPv4 range. Each subnet takes 8 more bits, so /16 yields /24 subnets."
  type        = string
  default     = "10.20.0.0/16"

  validation {
    condition     = can(cidrnetmask(var.vpc_cidr)) && try(tonumber(split("/", var.vpc_cidr)[1]) >= 16 && tonumber(split("/", var.vpc_cidr)[1]) <= 18, false)
    error_message = "vpc_cidr must be an IPv4 range between /16 and /18."
  }
}
