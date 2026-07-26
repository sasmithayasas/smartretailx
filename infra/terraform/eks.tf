module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 20.0"

  cluster_name    = var.cluster_name
  cluster_version = "1.30"

  vpc_id                   = module.vpc.vpc_id
  subnet_ids               = module.vpc.private_subnets
  control_plane_subnet_ids = module.vpc.private_subnets

  # EKS Managed Node Group(s)
  eks_managed_node_groups = {
    smartretailx_nodes = {
      min_size     = 3
      max_size     = 6
      desired_size = 3

      instance_types = ["t3.medium"]
      capacity_type  = "SPOT" # Saves budget
      
      tags = {
        Environment = "Dev"
        Project     = "SmartRetailX"
      }
    }
  }

  enable_cluster_creator_admin_permissions = true
}
