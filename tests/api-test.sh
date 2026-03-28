#!/bin/bash

echo " Running API Tests..."

# Create product
curl -s -X POST http://localhost:8080/api/products \
-H "Content-Type: application/json" \
-d '{"name":"Test","category":"Electronics","price":1000,"stock":5}'

echo "\n Product created"

# Create order
curl -s -X POST http://localhost:8080/api/orders \
-H "Content-Type: application/json" \
-d '{"customerId":1,"items":[{"productId":1,"quantity":1,"price":1000}]}'

echo "\n Order created"

echo "\n Waiting for event processing..."
sleep 5

# Check analytics
curl -s http://localhost:8081/api/analytics/products/1/sales

echo "\n Analytics fetched"