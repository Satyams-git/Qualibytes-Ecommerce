module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 20.37"

  cluster_name    = local.name
  cluster_version = var.kubernetes_version

  # The API endpoint is public so you can run kubectl from your laptop.
  # Access still requires valid AWS credentials for this cluster.
  cluster_endpoint_public_access = true

  # Gives the IAM identity that runs "terraform apply" admin access to the
  # cluster (through an EKS access entry).
  enable_cluster_creator_admin_permissions = true

  cluster_addons = {
    coredns = {
      most_recent = true
    }
    kube-proxy = {
      most_recent = true
    }
    vpc-cni = {
      most_recent = true
    }
    # Lets Kubernetes create EBS volumes for PersistentVolumeClaims
    # (MongoDB's data volume). Without it, MongoDB stays "Pending".
    aws-ebs-csi-driver = {
      most_recent              = true
      service_account_role_arn = module.ebs_csi_irsa.iam_role_arn
    }
  }

  vpc_id = module.vpc.vpc_id
  # Worker nodes go in PRIVATE subnets: they get no public IP and cannot be
  # reached from the internet. Users reach the app through the load balancer.
  subnet_ids               = module.vpc.private_subnets
  control_plane_subnet_ids = module.vpc.intra_subnets

  eks_managed_node_groups = {
    qualibytes-demo-ng = {
      # Amazon Linux 2023. EKS has no Amazon Linux 2 images for 1.34 and later.
      ami_type       = "AL2023_x86_64_STANDARD"
      instance_types = var.node_instance_types
      # Spot instances are much cheaper, but AWS can reclaim them at short notice
      capacity_type = "SPOT"

      # 3 nodes: dev + prod + monitoring + logging need about 3.5 vCPU of
      # requests, more than 2 x t3.large can give once the HPA adds pods.
      # Note: the EKS module ignores desired_size after the first apply. On
      # an existing cluster, change it with:
      #   aws eks update-nodegroup-config --cluster-name <name> \
      #     --nodegroup-name <nodegroup> --scaling-config minSize=2,maxSize=4,desiredSize=3
      min_size     = 2
      max_size     = 4
      desired_size = 3

      disk_size                  = 35
      use_custom_launch_template = false # needed for disk_size to apply

      labels = {
        workload = "qbshop"
      }
    }
  }
}

# IAM role for the EBS CSI driver, assumed by its Kubernetes service
# account through the cluster's OIDC provider ("IRSA"). The driver gets
# only the EBS permissions it needs, instead of the node's whole role.
module "ebs_csi_irsa" {
  source  = "terraform-aws-modules/iam/aws//modules/iam-role-for-service-accounts-eks"
  version = "~> 5.60"

  role_name             = "${local.name}-ebs-csi"
  attach_ebs_csi_policy = true

  oidc_providers = {
    main = {
      provider_arn               = module.eks.oidc_provider_arn
      namespace_service_accounts = ["kube-system:ebs-csi-controller-sa"]
    }
  }
}
