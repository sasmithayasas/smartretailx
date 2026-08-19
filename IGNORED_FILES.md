# Ignored Files and Directories List

This document lists all files and directories currently excluded from Git tracking in the **SmartRetailX** repository via `.gitignore`.

---

## Summary of Ignored Categories

| Category | Description | Examples |
| :--- | :--- | :--- |
| **Secrets & Credentials** | Sensitive API keys, Firebase service account keys, and environment files | `serviceAccountKey.json`, `.env` |
| **Dependencies** | Third-party installed packages and modules | `node_modules/` across all services |
| **Terraform Artifacts** | Terraform state files, lock files, provider plugins, and cache | `.terraform/`, `terraform.tfstate` |
| **Temporary AWS CLI Payloads** | JSON request/response dumps used during manual deployment/configuration | `infra/assume-role.json`, `route53-*.json` |
| **Scratch & Patch Scripts** | Temporary scripts created for ad-hoc patches during development/testing | `patch.js`, `patch_yaml.js` |
| **Build Artifacts & Binaries** | Compiled binaries, zip archives, and executables | `eksctl.exe`, `notification-lambda.zip` |
| **Logs & Diagnostics** | Runtime log dumps and diagnostic text files | `lambda_logs.txt`, `*.log` |

---

## Detailed List of Ignored Paths

### 1. Secrets, Keys & Environment Files
- `serviceAccountKey.json` — *Firebase Admin SDK private key credentials*
- `services/catalogue-service/.env` — *Local environment configuration for Catalogue Service*
- `services/order-service/.env` — *Local environment configuration for Order Service*

### 2. Node.js Dependencies (`node_modules`)
- `node_modules/` — *Root project dependencies*
- `services/catalogue-service/node_modules/` — *Catalogue service dependencies*
- `services/inventory-service/node_modules/` — *Inventory service dependencies*
- `services/notification-lambda/node_modules/` — *Notification Lambda dependencies*
- `services/order-service/node_modules/` — *Order service dependencies*
- `services/payment-service/node_modules/` — *Payment service dependencies*
- `tests/node_modules/` — *Test runner & assertion library dependencies*

### 3. Terraform State, Cache & Binaries
- `infra/terraform/.terraform/` — *Terraform provider binaries and module cache directory*
- `infra/terraform/.terraform.lock.hcl` — *Terraform provider dependency lockfile*
- `infra/terraform/terraform.tfstate` — *Terraform state database*
- `infra/terraform/terraform.tfstate.backup` — *Terraform state backup*
- `infra/terraform/edge.tf.disabled` — *Disabled CloudFront/Edge Terraform resource definition*

### 4. Temporary AWS CLI Payloads & JSON Dumps
- `infra/apigw-dns-final.json` — *API Gateway DNS Route53 change batch payload*
- `infra/assume-role.json` — *AWS STS assume-role credentials/policy dump*
- `infra/attributes-catalogue.json` — *Catalogue service CloudWatch metric attributes*
- `infra/attributes-inventory.json` — *Inventory service CloudWatch metric attributes*
- `infra/attributes-order.json` — *Order service CloudWatch metric attributes*
- `infra/dashboard.json` — *CloudWatch dashboard definition payload*
- `infra/inventory_policy.json` — *Temporary IAM policy document*
- `infra/loadtest-dashboard.json` — *CloudWatch load test dashboard definition*
- `infra/route53-update.json` — *Route53 DNS record update batch file*
- `infra/ses-dns.json` — *Amazon SES DKIM & domain verification DNS records*
- `infra/trust.json` — *IAM role trust relationship policy document*
- `route53-subdomains.json` — *Route53 batch file for subdomains (`orders`, `products`, `health`)*
- `route53-update.json` — *Root Route53 batch file for catalogue DNS*

### 5. Scratch & Patch Scripts
- `patch.js` — *Ad-hoc patch script for catalogue routes*
- `patch_yaml.js` — *Ad-hoc YAML patch script for Kubernetes manifests*
- `infra/clear_orders.js` — *Temporary database cleanup script for order testing*

### 6. Executables & Build Archives
- `infra/eksctl.exe` — *Pre-downloaded Windows CLI binary for eksctl*
- `services/notification-lambda/notification-lambda.zip` — *Packaged AWS Lambda deployment zip*

### 7. Logs & Diagnostic Files
- `lambda_logs.txt` — *CloudWatch Lambda function execution log output*

---

## Active `.gitignore` Rules Reference

```gitignore
# ==========================================
# SmartRetailX - .gitignore
# ==========================================

# Dependencies
node_modules/
*/node_modules/
npm-debug.log*
yarn-debug.log*
yarn-error.log*
pnpm-debug.log*

# Environment & Sensitive Credentials / Keys
.env
.env.*
!.env.example
*.pem
*.key
serviceAccountKey.json
*serviceAccount*.json

# Temporary AWS CLI payload & JSON dumps
infra/assume-role.json
infra/trust.json
infra/inventory_policy.json
infra/attributes-*.json
infra/dashboard.json
infra/loadtest-dashboard.json
infra/ses-dns.json
infra/apigw-dns-final.json
infra/route53-update.json
route53-*.json

# Ad-hoc Scratch & Patch Scripts
patch.js
patch_yaml.js
infra/clear_orders.js

# Terraform Cache, State & Backups
.terraform/
**/.terraform/
.terraform.lock.hcl
*.tfstate
*.tfstate.*
*.tfstate.backup
*.tfvars
*.tfvars.json
infra/terraform/edge.tf.disabled
*.disabled

# Logs, Diagnostics & Temp Files
*.log
logs/
lambda_logs.txt
*.sqlite
*.db
tmp/
.localstack/
dist/
build/

# Executables & Binaries
*.exe
*.dll
*.so
*.dylib
*.bin
*.tar.gz
*.zip
*.7z
infra/eksctl.exe

# IDE & OS Generated Files
.vscode/
.idea/
*.swp
*.swo
.DS_Store
Thumbs.db
```