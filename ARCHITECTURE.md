# SmartRetailX Architecture Justification

This document justifies the architectural decisions made for the SmartRetailX E-Commerce Platform to satisfy the requirements of COMP60010.

## 1. Service Boundaries (Microservices)
We implemented exactly 4 microservices to enforce strict domain boundaries:
- **Catalogue Service:** Manages product information.
- **Order Service:** Acts as the central state machine for a user's purchase flow.
- **Inventory Service:** Tracks stock levels per SKU.
- **Payment Service:** Simulates payment gateway processing.

**User Management** was intentionally offloaded to Amazon Cognito (emulated via LocalStack) to reduce custom code footprint and leverage managed identity services.

## 2. Event-Driven Communication
To decouple the services and prevent synchronous bottlenecks during peak traffic:
- We use an **SNS Topic** (`smartretailx-events`) for fan-out messaging.
- When an order is placed (`OrderPlaced` event), the **Inventory Service** listens via an **SQS Queue** and decrements stock asynchronously.
- The **Payment Service** listens for payments and issues `PaymentConfirmed` events back to the **Order Service** to advance the order state.
- A single **AWS Lambda** function handles fan-out notification logic based on these same events (e.g., emailing the user when stock is low or an order is dispatched).

## 3. Database Choices
### PostgreSQL (Relational)
Used by the **Catalogue Service** and **Inventory Service**.
- **Justification:** Product data and inventory counts are highly structured, relational by nature, and require strong consistency (especially inventory decrements) to prevent overselling.

### DynamoDB (Document/NoSQL)
Used by the **Order Service**.
- **Justification:** Order histories and audit logs require high write throughput and a flexible schema (as order item structures may evolve over time). DynamoDB provides seamless scaling for heavy write spikes during flash sales.

## 4. Edge and API Gateway
To securely route and accelerate traffic on a global scale, the platform utilizes:
- **Amazon Route 53:** Provides DNS routing to our edge locations.
- **Amazon CloudFront:** A CDN that caches API responses and serves static frontend assets, reducing latency for global users.
- **Amazon API Gateway:** Sits behind CloudFront and acts as the entry point to our VPC. It handles throttling, auth via Amazon Cognito, and routes traffic into the private subnets.
- **VPC Link:** A secure tunnel connecting the API Gateway to an internal Network Load Balancer (NLB) within the EKS cluster. This eliminates the need for an NGINX container in production and makes the architecture fully native to AWS.

## 5. Deployment Strategy (Terraform & EKS)
We utilize **Terraform** as our Infrastructure as Code (IaC) tool to provision the entire AWS footprint.
- All configurations are located in `infra/terraform/`.
- Terraform automatically provisions the VPC, Subnets, EKS Cluster, API Gateway, CloudFront, and Route 53.
- The EKS module configures a managed node group spanning 3 Availability Zones to ensure High Availability, fulfilling the "2-3 nodes" requirement.
- For local development, we use `docker-compose` combined with LocalStack.

## 6. User Capacity and Scaling Assumptions
To justify the architectural choices (such as adopting DynamoDB and EKS scaling), the system is built against the following capacity assumptions:
- **Active User Base:** 10,000 Daily Active Users (DAU) globally.
- **Peak Traffic:** Flash sales occur weekly, generating up to 500 requests per second (RPS) on the Order Service.
- **Data Growth:** Order history grows linearly, projecting roughly 1 million new records annually, necessitating DynamoDB's auto-partitioning capabilities.
- **Latency Requirement:** The API must respond in under 200ms at the 95th percentile, achieved through CloudFront edge caching.
