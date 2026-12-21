module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "~> 5.21"

  name = local.name
  cidr = local.vpc_cidr
  azs  = local.azs

  # public  -> load balancer and the Jenkins server
  # private -> EKS worker nodes (no public IP, internet access through NAT)
  # intra   -> EKS control plane network interfaces (no internet at all)
  public_subnets  = local.public_subnets
  private_subnets = local.private_subnets
  intra_subnets   = local.intra_subnets

  enable_nat_gateway = true
  # One NAT gateway instead of one per AZ: fine for a lab, and it halves the
  # NAT cost. Production would use one per AZ for high availability.
  single_nat_gateway = true

  # Instances started in the public subnets (Jenkins) get a public IP
  map_public_ip_on_launch = true

  # These tags tell Kubernetes where to create load balancers
  public_subnet_tags = {
    "kubernetes.io/role/elb" = 1
  }
  private_subnet_tags = {
    "kubernetes.io/role/internal-elb" = 1
  }
}
