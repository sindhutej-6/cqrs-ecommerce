require('dotenv').config();
const express = require('express');
const { Pool } = require('pg');
const amqp = require('amqplib');

const app = express();
app.use(express.json());

const db = new Pool({
  connectionString: process.env.DATABASE_URL
});

let channel;

//  Wait for DB
async function waitForDB() {
  while (true) {
    try {
      await db.query('SELECT 1');
      console.log(' Database connected');
      break;
    } catch (err) {
      console.log(' Waiting for DB...');
      await new Promise(res => setTimeout(res, 3000));
    }
  }
}

//  Wait for RabbitMQ (NO CRASH)
async function waitForBroker() {
  while (true) {
    try {
      const connection = await amqp.connect(process.env.BROKER_URL);
      channel = await connection.createChannel();
      await channel.assertQueue('order-events');

      console.log(' RabbitMQ connected');
      break;

    } catch (err) {
      console.log(' Waiting for RabbitMQ...');
      await new Promise(res => setTimeout(res, 3000));
    }
  }
}

// Init DB
async function initDB() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS products (
      id SERIAL PRIMARY KEY,
      name TEXT,
      category TEXT,
      price NUMERIC,
      stock INT
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      customer_id INT,
      total NUMERIC,
      status TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS order_items (
      id SERIAL PRIMARY KEY,
      order_id INT,
      product_id INT,
      quantity INT,
      price NUMERIC
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS outbox (
      id SERIAL PRIMARY KEY,
      topic TEXT,
      payload JSONB,
      created_at TIMESTAMP DEFAULT NOW(),
      published_at TIMESTAMP
    );
  `);

  console.log(' Tables ready');
}

//  Publisher loop
function startPublisher() {
  setInterval(async () => {
    try {
      const result = await db.query(
        'SELECT * FROM outbox WHERE published_at IS NULL'
      );

      for (let event of result.rows) {
        channel.sendToQueue(
          event.topic,
          Buffer.from(JSON.stringify(event.payload))
        );

        await db.query(
          'UPDATE outbox SET published_at = NOW() WHERE id = $1',
          [event.id]
        );

        console.log(' Event published:', event.id);
      }
    } catch (err) {
      console.error(' Publisher error:', err);
    }
  }, 5000);
}

// Health
app.get('/health', (req, res) => res.send('OK'));

// Create Product
app.post('/api/products', async (req, res) => {
  try {
    const { name, category, price, stock } = req.body;

    const result = await db.query(
      'INSERT INTO products (name, category, price, stock) VALUES ($1,$2,$3,$4) RETURNING id',
      [name, category, price, stock]
    );

    res.status(201).json({ productId: result.rows[0].id });
  } catch (err) {
    console.error(err);
    res.status(500).send('Error creating product');
  }
});

// Create Order
app.post('/api/orders', async (req, res) => {
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    const { customerId, items } = req.body;

    let total = 0;
    for (let item of items) {
      total += item.price * item.quantity;
    }

    const orderResult = await client.query(
      'INSERT INTO orders (customer_id, total, status) VALUES ($1,$2,$3) RETURNING id',
      [customerId, total, 'CREATED']
    );

    const orderId = orderResult.rows[0].id;

    for (let item of items) {
      await client.query(
        'INSERT INTO order_items (order_id, product_id, quantity, price) VALUES ($1,$2,$3,$4)',
        [orderId, item.productId, item.quantity, item.price]
      );
    }

    await client.query(
      'INSERT INTO outbox (topic, payload) VALUES ($1,$2)',
      [
        'order-events',
        JSON.stringify({
          eventType: 'OrderCreated',
          orderId,
          customerId,
          items,
          total,
          timestamp: new Date()
        })
      ]
    );

    await client.query('COMMIT');

    res.status(201).json({ orderId });

  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).send('Error creating order');
  } finally {
    client.release();
  }
});

//  START
async function start() {
  await waitForDB();
  await initDB();
  await waitForBroker();   //  important order
  startPublisher();

  app.listen(8080, () => {
    console.log(' Command Service running on 8080');
  });
}

start();