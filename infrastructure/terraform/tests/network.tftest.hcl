# The mocked provider needs no credentials and creates nothing.
mock_provider "aws" {
  mock_data "aws_ec2_managed_prefix_list" {
    defaults = { id = "pl-cloudfront" }
  }
}

variables {
  aws_region         = "eu-west-1"
  availability_zones = ["eu-west-1a", "eu-west-1b"]
}

run "isolation" {
  command = apply

  assert {
    condition     = length(distinct([for subnet in aws_subnet.main : subnet.cidr_block])) == 6
    error_message = "Expected six subnets with different ranges."
  }

  assert {
    condition = alltrue([
      for tier in ["public", "app", "data"] :
      length(distinct([for zone in [0, 1] : aws_subnet.main["${tier}-${zone}"].availability_zone])) == 2
    ])
    error_message = "Each tier must span two availability zones."
  }

  assert {
    condition = (
      aws_route.public_internet.route_table_id == aws_route_table.main["public"].id &&
      alltrue([
        for key, association in aws_route_table_association.main :
        (association.route_table_id == aws_route_table.main["public"].id) == startswith(key, "public-")
      ])
    )
    error_message = "Only the public subnets may use the table with the Internet route."
  }

  assert {
    condition = toset([
      for rule in aws_vpc_security_group_ingress_rule.flow : rule.referenced_security_group_id
      if rule.security_group_id == aws_security_group.main["rds-tasks"].id
    ]) == toset([aws_security_group.main["api"].id])
    error_message = "Only the API may reach the tasks database."
  }

  assert {
    condition = toset([
      for rule in aws_vpc_security_group_ingress_rule.flow : rule.referenced_security_group_id
      if rule.security_group_id == aws_security_group.main["rds-analytics"].id
    ]) == toset([aws_security_group.main["worker"].id])
    error_message = "Only the worker may reach the analytics database."
  }

  assert {
    condition = (
      aws_vpc_security_group_ingress_rule.alb_cloudfront.prefix_list_id == "pl-cloudfront" &&
      aws_vpc_security_group_ingress_rule.alb_cloudfront.cidr_ipv4 == null &&
      alltrue([
        for rule in aws_vpc_security_group_ingress_rule.flow :
        rule.security_group_id != aws_security_group.main["alb"].id && rule.cidr_ipv4 == null
      ])
    )
    error_message = "Only CloudFront may enter from outside, and only to the load balancer."
  }
}

run "rejects_small_vpc" {
  command = plan

  variables {
    vpc_cidr = "10.20.0.0/24"
  }

  expect_failures = [var.vpc_cidr]
}
