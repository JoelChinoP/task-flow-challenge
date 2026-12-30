output "vpc_id" {
  description = "VPC identifier."
  value       = aws_vpc.main.id
}

output "subnet_ids" {
  description = "Subnet identifiers by tier: public, app and data."
  value = {
    for tier in keys(local.tiers) : tier => [
      for key, subnet in local.subnets : aws_subnet.main[key].id if subnet.tier == tier
    ]
  }
}

output "security_group_ids" {
  description = "Security group identifiers by component."
  value       = { for name, group in aws_security_group.main : name => group.id }
}
