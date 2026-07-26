# SmartRetailX - Infrastructure Teardown Checklist

> [!WARNING]
> Due to your limited $140 student AWS budget, you MUST tear down all infrastructure between testing sessions. Even "idle" clusters cost money (especially EKS control planes, NAT Gateways, and Load Balancers).

### Step 1: Destroy AWS Infrastructure (Terraform)
If you deployed to AWS for the viva, you must destroy the infrastructure immediately to avoid ongoing costs.

```bash
cd infra/terraform
terraform destroy -auto-approve
```
Wait for the command to complete. This will automatically delete the API Gateway, CloudFront distribution, Route 53 zone, EKS cluster, and VPC.

### Manual Verification Checklist (AWS Console)
Even after running the `terraform destroy` command, manually log into the AWS Console and verify that the following resources are completely deleted to avoid hidden costs. Search by the tag `Project=SmartRetailX`.

- [ ] **EKS Clusters**: Go to EKS and ensure `smartretailx-cluster-*` is gone.
- [ ] **EC2 Instances**: Go to EC2 -> Instances. Ensure all worker nodes are Terminated.
- [ ] **NAT Gateways**: Go to VPC -> NAT Gateways. Ensure there are no active NAT Gateways (these charge ~$30/month just for existing).
- [ ] **Elastic IPs (EIPs)**: Go to EC2 -> Elastic IPs. Release any unassociated IPs.
- [ ] **Load Balancers**: Go to EC2 -> Load Balancers. Ensure the API Gateway load balancer is deleted.
- [ ] **EBS Volumes**: Go to EC2 -> Volumes. Ensure all attached node volumes and PVCs are deleted.
