module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 20.0"

  cluster_name    = var.cluster_name
  cluster_version = "1.31"

  cluster_endpoint_public_access = true

  vpc_id                   = module.vpc.vpc_id
  subnet_ids               = module.vpc.private_subnets
  control_plane_subnet_ids = module.vpc.private_subnets

  # EKS Managed Node Group(s)
  eks_managed_node_groups = {
    smartretailx_nodes = {
      min_size     = 4
      max_size     = 4
      desired_size = 4

      instance_types = ["t3.micro"]
      capacity_type  = "ON_DEMAND"
      ami_type       = "AL2023_x86_64_STANDARD" # Saves budget
      update_config = {
        max_unavailable = 1
      }
      
      tags = {
        Environment = "Dev"
        Project     = "SmartRetailX"
      }
    }
  }

  enable_cluster_creator_admin_permissions = true
}
