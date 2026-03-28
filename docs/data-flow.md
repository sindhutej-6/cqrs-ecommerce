# Data Flow - CQRS Event Driven System

## Flow Overview

1. User sends request to Command Service
2. Command Service writes data to Write DB
3. Event is stored in Outbox table
4. Publisher sends event to RabbitMQ
5. Consumer reads event from RabbitMQ
6. Consumer updates Read DB (materialized views)
7. Query Service fetches data from Read DB

## Flow Diagram

User → Command Service → Write DB → Outbox  
Outbox → RabbitMQ → Consumer Service  
Consumer → Read DB → Query Service → User

## Key Concepts

- CQRS: Separate read/write models
- Event-Driven: Async communication via broker
- Outbox Pattern: Reliable event publishing
- Eventual Consistency: Read DB updates with delay