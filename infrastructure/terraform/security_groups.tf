locals {
  security_groups = {
    alb           = "Load balancer, reachable only from CloudFront"
    api           = "API tasks"
    worker        = "Worker tasks"
    mq            = "RabbitMQ broker"
    rds-tasks     = "Tasks database"
    rds-analytics = "Analytics database"
    endpoints     = "VPC interface endpoints"
  }

  # Each flow opens the egress of the source and the ingress of the target.
  flows = {
    alb-api              = { from = "alb", to = "api", port = 3000 }
    api-worker           = { from = "api", to = "worker", port = 50051 }
    api-mq               = { from = "api", to = "mq", port = 5671 }
    worker-mq            = { from = "worker", to = "mq", port = 5671 }
    api-rds-tasks        = { from = "api", to = "rds-tasks", port = 5432 }
    worker-rds-analytics = { from = "worker", to = "rds-analytics", port = 5432 }
    api-endpoints        = { from = "api", to = "endpoints", port = 443 }
    worker-endpoints     = { from = "worker", to = "endpoints", port = 443 }
  }
}

data "aws_ec2_managed_prefix_list" "cloudfront" {
  name = "com.amazonaws.global.cloudfront.origin-facing"
}

# Declared without rules so the VPC default group allows nothing.
resource "aws_default_security_group" "main" {
  vpc_id = aws_vpc.main.id
}

resource "aws_security_group" "main" {
  for_each = local.security_groups

  name        = "taskflow-${each.key}"
  description = each.value
  vpc_id      = aws_vpc.main.id

  tags = { Name = "taskflow-${each.key}" }
}

resource "aws_vpc_security_group_ingress_rule" "alb_cloudfront" {
  security_group_id = aws_security_group.main["alb"].id
  description       = "HTTPS from CloudFront"
  prefix_list_id    = data.aws_ec2_managed_prefix_list.cloudfront.id
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
}

resource "aws_vpc_security_group_ingress_rule" "flow" {
  for_each = local.flows

  security_group_id            = aws_security_group.main[each.value.to].id
  description                  = "From ${each.value.from}"
  referenced_security_group_id = aws_security_group.main[each.value.from].id
  ip_protocol                  = "tcp"
  from_port                    = each.value.port
  to_port                      = each.value.port
}

resource "aws_vpc_security_group_egress_rule" "flow" {
  for_each = local.flows

  security_group_id            = aws_security_group.main[each.value.from].id
  description                  = "To ${each.value.to}"
  referenced_security_group_id = aws_security_group.main[each.value.to].id
  ip_protocol                  = "tcp"
  from_port                    = each.value.port
  to_port                      = each.value.port
}

# ECR serves image layers from S3, through the gateway endpoint.
resource "aws_vpc_security_group_egress_rule" "s3" {
  for_each = toset(["api", "worker"])

  security_group_id = aws_security_group.main[each.key].id
  description       = "ECR image layers in S3"
  prefix_list_id    = aws_vpc_endpoint.s3.prefix_list_id
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
}
