locals {
  # Offset of each tier inside the VPC range; the gaps leave room for more zones.
  tiers = { public = 0, app = 10, data = 20 }

  subnets = merge([
    for tier, offset in local.tiers : {
      for zone in [0, 1] : "${tier}-${zone}" => {
        tier = tier
        zone = zone
        cidr = cidrsubnet(var.vpc_cidr, 8, offset + zone)
      }
    }
  ]...)
}

resource "aws_vpc" "main" {
  cidr_block           = var.vpc_cidr
  enable_dns_support   = true
  enable_dns_hostnames = true # required by private DNS on the interface endpoints

  tags = { Name = "taskflow" }
}

resource "aws_subnet" "main" {
  for_each = local.subnets

  vpc_id            = aws_vpc.main.id
  cidr_block        = each.value.cidr
  availability_zone = var.availability_zones[each.value.zone]

  tags = { Name = "taskflow-${each.key}" }
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id

  tags = { Name = "taskflow" }
}

resource "aws_route_table" "main" {
  for_each = local.tiers

  vpc_id = aws_vpc.main.id

  tags = { Name = "taskflow-${each.key}" }
}

resource "aws_route_table_association" "main" {
  for_each = local.subnets

  subnet_id      = aws_subnet.main[each.key].id
  route_table_id = aws_route_table.main[each.value.tier].id
}

# The only route to the Internet: app and data stay without one.
resource "aws_route" "public_internet" {
  route_table_id         = aws_route_table.main["public"].id
  destination_cidr_block = "0.0.0.0/0"
  gateway_id             = aws_internet_gateway.main.id
}
