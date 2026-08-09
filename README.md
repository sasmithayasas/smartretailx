# SmartRetailX — Cloud-Native Distributed Microservices Platform

A cloud-native, microservices-based e-commerce platform built on **Amazon EKS (Kubernetes)** and **AWS Serverless Infrastructure** for the **COMP60010-ECDWA2** assignment.

---

## 🏛️ Architecture Overview

```text
Internet / Browser (HTTPS / Port 443)
       │
       ▼
Amazon Route 53 (Hosted Zone: yasasretail.cfd)
       │
       ├──► dashboard.yasasretail.cfd ──► AWS Load Balancer ──► Dashboard UI (Firebase Auth)
       ├──► catalogue.yasasretail.cfd ──► AWS Load Balancer ──► Catalogue Service (PostgreSQL)
       ├──► order.yasasretail.cfd     ──► AWS Load Balancer ──► Order Service (DynamoDB & SNS)
       ├──► inventory.yasasretail.cfd ──► AWS Load Balancer ──► Inventory Service (PostgreSQL & SQS)
       └──► payment.yasasretail.cfd   ──► AWS Load Balancer ──► Payment Service
                                              │
                                              ▼
                                    AWS API Gateway (HTTP API)
```

---

## 📦 Microservices Specification

| Service | Port | Database / Storage | Messaging / Events | Description |
|---|---|---|---|---|
| **Dashboard** | `80 / 443` | Firebase Auth | — | Admin UI with Firebase JWT Authentication |
| **Catalogue Service** | `3002 / 443` | PostgreSQL | SQS Consumer | Product CRUD, auto-updates stock on order events |
| **Order Service** | `3003 / 443` | Amazon DynamoDB | SNS Publisher | Order creation, state management, publishes `OrderPlaced` |
| **Inventory Service** | `3004 / 443` | PostgreSQL | SQS Consumer | Inventory tracking, processes `OrderPlaced` queue events |
| **Payment Service** | `3005 / 443` | — | — | Payment verification & transaction processing |

---

## 🔐 Security & Custom Domain (HTTPS / TLS)

- **Custom Domain:** `yasasretail.cfd` registered and managed via **Amazon Route 53**.
- **SSL / TLS Certificate:** Issued via **AWS Certificate Manager (ACM)** in `ap-south-1` and `us-east-1` for `*.yasasretail.cfd`.
- **Identity & Access:** **Firebase Authentication** on frontend issuing standard OAuth 2.0 / JWT ID Tokens; validated in Node.js microservices middleware.
- **Secrets Management:** Sensitive keys and credentials injected dynamically via **Kubernetes Secrets** and **ConfigMaps**.

---

## 🚀 Quick Start (Local Development)

### Prerequisites
- Node.js 20+
- Docker Desktop

### Run Locally with Docker Compose
```powershell
cd infra
docker compose up --build -d
```

Services will be accessible locally at:
- **Admin Dashboard:** `http://localhost:8888`
- **Catalogue API:** `http://localhost:3002/health`
- **Order API:** `http://localhost:3003/health`
- **Inventory API:** `http://localhost:3004/health`
- **Payment API:** `http://localhost:3005/health`

---

## ☁️ 1-Click AWS EKS Deployment

Automated PowerShell deployment scripts are located in `infra/`:

```powershell
# 1. Provision Amazon EKS Cluster (ap-south-1)
.\infra\eksctl.exe create cluster --name smartretailx-cluster --region ap-south-1 --nodegroup-name workers --node-type t3.small --nodes 2 --managed

# 2. Build & Push Docker Images to AWS ECR
.\infra\push_to_ecr.ps1

# 3. Deploy DynamoDB, SQS, SNS, and Kubernetes Pods/Services
.\infra\deploy_to_eks.ps1
```

---

## 🧪 Load Testing

Performance and spike testing are configured using **k6**:

```powershell
# Run product catalogue load test
k6 run tests/k6/load-test-products.js

# Run order placement spike test
k6 run tests/k6/spike-test-orders.js
```

---

## 📂 Project Structure

```text
smartretailx/
├── dashboard/                  # Single Page Application Admin UI (Firebase Auth)
├── services/
│   ├── catalogue-service/      # Product management service (Express + Postgres)
│   ├── order-service/          # Order placement service (Express + DynamoDB + SNS)
│   ├── inventory-service/      # Inventory tracking service (Express + Postgres + SQS)
│   └── payment-service/        # Transaction processing service (Express)
├── k8s/                        # Kubernetes Deployment & Service Manifests
│   ├── catalogue-deployment.yaml
│   ├── order-deployment.yaml
│   ├── inventory-deployment.yaml
│   ├── payment-deployment.yaml
│   ├── dashboard.yaml
│   ├── postgres.yaml
│   ├── loadbalancers.yaml
│   └── secrets.yaml
├── infra/                      # Infrastructure Automation Scripts
│   ├── docker-compose.yml
│   ├── push_to_ecr.ps1
│   └── deploy_to_eks.ps1
└── README.md
```
