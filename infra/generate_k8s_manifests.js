const fs = require('fs');
const path = require('path');

const K8S_DIR = path.join(__dirname, '..', 'k8s');
if (!fs.existsSync(K8S_DIR)) fs.mkdirSync(K8S_DIR);

const services = ['catalogue', 'order', 'inventory', 'payment'];
const ports = { catalogue: 3002, order: 3003, inventory: 3004, payment: 3005 };

services.forEach(svc => {
  const deployment = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${svc}-service
  labels:
    app: ${svc}-service
spec:
  replicas: 2
  selector:
    matchLabels:
      app: ${svc}-service
  template:
    metadata:
      labels:
        app: ${svc}-service
    spec:
      containers:
      - name: ${svc}-service
        image: 787182418761.dkr.ecr.ap-south-1.amazonaws.com/smartretailx-${svc}:latest
        ports:
        - containerPort: ${ports[svc]}
        envFrom:
        - configMapRef:
            name: smartretailx-config
        - secretRef:
            name: smartretailx-secrets
`;
  
  const service = `apiVersion: v1
kind: Service
metadata:
  name: ${svc}-service
spec:
  selector:
    app: ${svc}-service
  ports:
    - protocol: TCP
      port: ${ports[svc]}
      targetPort: ${ports[svc]}
  type: ClusterIP
`;

  fs.writeFileSync(path.join(K8S_DIR, `${svc}-deployment.yaml`), deployment);
  fs.writeFileSync(path.join(K8S_DIR, `${svc}-service.yaml`), service);
});

const ingress = `apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: smartretailx-ingress
  annotations:
    kubernetes.io/ingress.class: "nginx"
spec:
  rules:
  - http:
      paths:
      - path: /api/v1/catalogue
        pathType: Prefix
        backend:
          service:
            name: catalogue-service
            port:
              number: 3002
      - path: /api/v1/orders
        pathType: Prefix
        backend:
          service:
            name: order-service
            port:
              number: 3003
      - path: /api/v1/inventory
        pathType: Prefix
        backend:
          service:
            name: inventory-service
            port:
              number: 3004
      - path: /api/v1/payment
        pathType: Prefix
        backend:
          service:
            name: payment-service
            port:
              number: 3005
`;
fs.writeFileSync(path.join(K8S_DIR, `ingress.yaml`), ingress);

console.log('Kubernetes manifests generated successfully in k8s/');
