# CQRS Event-Driven E-Commerce Analytics System

##  Overview

This project implements a scalable backend using: - CQRS (Command Query
Responsibility Segregation) - Event-Driven Architecture - RabbitMQ
message broker - PostgreSQL (write + read databases)

##  Architecture

Command Service → Outbox → RabbitMQ → Consumer → Read DB → Query Service

##  Tech Stack

-   Node.js (Express)
-   PostgreSQL
-   RabbitMQ
-   Docker & Docker Compose

##  Services

### 1. Command Service (Port 8080)

Handles: - Product creation - Order creation - Writes to DB + Outbox

### 2. Consumer Service

-   Reads events from RabbitMQ
-   Updates materialized views

### 3. Query Service (Port 8081)

Provides analytics APIs: - Product sales - Customer LTV - Sync status

##  Databases

### Write DB Tables

-   products
-   orders
-   order_items
-   outbox

### Read DB Tables

-   product_sales_view
-   category_metrics_view
-   customer_ltv_view
-   hourly_sales_view
-   processed_events

##  Event Flow

1.  Order created → stored in DB
2.  Event saved in outbox
3.  Publisher sends to RabbitMQ
4.  Consumer processes event
5.  Read DB updated

##  Run Project

docker-compose up --build

##  Test APIs

### Create Product

curl -X POST http://localhost:8080/api/products\
-H "Content-Type: application/json"\
-d '{"name":"Laptop","category":"Electronics","price":50000,"stock":10}'

### Create Order

curl -X POST http://localhost:8080/api/orders\
-H "Content-Type: application/json"\
-d
'{"customerId":1,"items":\[{"productId":1,"quantity":2,"price":50000}\]}'

### Get Analytics

curl http://localhost:8081/api/analytics/products/1/sales

##  Key Concepts

-   CQRS Pattern
-   Outbox Pattern
-   Eventual Consistency
-   Idempotent Consumers

##  Conclusion

This project demonstrates a real-world scalable backend architecture
using distributed systems design.
