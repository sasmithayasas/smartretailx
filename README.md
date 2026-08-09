# SmartRetailX — Cloud-Native Distributed Platform

A cloud-native, microservices-based e-commerce platform built on AWS for the **COMP60010-ECDWA2** assignment.

## Architecture

```text
Internet → AWS Load Balancer → Ingress Controller
                                      ├── Dashboard         (Amazon EKS)
                                      ├── Catalogue Service (Amazon EKS, Postgres)
                                      ├── Order Service     (Amazon EKS, DynamoDB)
                                      │         │
                                      │        SNS Topic
                                      │         │
                                      │       SQS Queues
                                      │         │
                                      ├── Inventory Service (Amazon EKS, Postgres)
                                      └── Payment Service   (Amazon EKS)
```

## Services

| Service | Port | DB | Description |
|---------|------|----|-------------|
| Dashboard | 80 | — | Central UI for managing all services |
| Catalogue Service | 3002 | PostgreSQL | Product CRUD, emits stock events |
| Order Service | 3003 | DynamoDB | Order placement, SNS events |
| Inventory Service | 3004 | PostgreSQL | Consumes SQS events, manages stock |
| Payment Service | 3005 | — | Handles transaction validations |

## Live URLs (fill in after AWS deployment)

| Resource | URL |
|----------|-----|
| Dashboard | `http://<aws-load-balancer-url>` |
| Catalogue API | `http://<catalogue-alb>:3002` |
| Order API | `http://<order-alb>:3003` |
| Inventory API | `http://<inventory-alb>:3004` |
| Payment API | `http://<payment-alb>:3005` |

## Quick Start (Local)

### Prerequisites
- Node.js 20+
- Docker Desktop
- AWS account (for DynamoDB/Cognito/RDS when deployed)

### Run Locally with Docker Compose

```bash
cd infra
cp .env.example .env   # fill in your AWS credentials
docker-compose up --build
```

Services will be available at:
- User Service:    http://localhost:3001/api-docs
- Product Service: http://localhost:3002/api-docs
- Order Service:   http://localhost:3003/api-docs
- Admin Dashboard: open dashboard/index.html in browser

### Run a Single Service

```bash
cd services/product-service
cp .env.example .env
npm install
npm start
```

## Deploy to AWS ECS Fargate

```bash
# 1. Authenticate to ECR
aws ecr get-login-password --region ap-south-1 | docker login --username AWS --password-stdin <account>.dkr.ecr.ap-south-1.amazonaws.com

# 2. Build and push each service
for svc in user-service product-service order-service notification-service; do
  docker build -t smartretailx-$svc ./services/$svc
  docker tag smartretailx-$svc:latest <account>.dkr.ecr.ap-south-1.amazonaws.com/smartretailx-$svc:latest
  docker push <account>.dkr.ecr.ap-south-1.amazonaws.com/smartretailx-$svc:latest
done

# 3. Deploy task definitions (see infra/ecs/)
aws ecs register-task-definition --cli-input-json file://infra/ecs/user-service-task.json
```

## Load Testing

```bash
# Install k6
choco install k6

# Run product service load test
k6 run --env API_BASE_URL=https://<api-gw>.execute-api.ap-south-1.amazonaws.com/prod tests/k6/load-test-products.js

# Run order service spike test
k6 run --env API_BASE_URL=https://<api-gw>.execute-api.ap-south-1.amazonaws.com/prod \
       --env JWT_TOKEN=<your-jwt> \
       tests/k6/spike-test-orders.js
```

## API Documentation

Each service exposes Swagger UI at `/api-docs`:

- **Auth**: POST /api/v1/auth/register, POST /api/v1/auth/login
- **Users**: GET/PUT /api/v1/users/:id
- **Products**: GET/POST/PUT/DELETE /api/v1/products/:id
- **Orders**: POST/GET /api/v1/orders, PUT /api/v1/orders/:id/status

## Tech Stack

- **Language**: Node.js 20 (Express.js)
- **Containerisation**: Docker
- **Orchestration**: Amazon ECS Fargate
- **Auth**: Amazon Cognito (OAuth 2.0 / JWT)
- **Databases**: Amazon DynamoDB, Amazon Aurora PostgreSQL
- **Messaging**: Amazon SNS + SQS
- **Email**: Amazon SES
- **CDN/DNS**: Amazon CloudFront + Route 53
- **Monitoring**: Amazon CloudWatch + AWS X-Ray
- **API Docs**: Swagger/OpenAPI 3.0

## Project Structure

```
smartretailx/
├── services/
│   ├── user-service/         # Auth + user profile service
│   ├── product-service/      # Product catalogue service
│   ├── order-service/        # Order processing service
│   └── notification-service/ # Event-driven notification service
├── dashboard/                # Hosted admin frontend (S3 + CloudFront)
├── infra/
│   ├── docker-compose.yml    # Local development
│   └── ecs/                  # ECS task definitions
├── tests/
│   ├── unit/                 # Jest unit tests
│   ├── integration/          # Supertest integration tests
│   └── k6/                   # Load and spike tests
└── README.md
```
