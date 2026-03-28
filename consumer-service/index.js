require('dotenv').config();
const amqp = require('amqplib');
const { Pool } = require('pg');

const db = new Pool({
  connectionString: process.env.READ_DB_URL
});

let channel;

//  Wait for DB
async function waitForDB() {
  while (true) {
    try {
      await db.query('SELECT 1');
      console.log(' Read DB connected');
      break;
    } catch (err) {
      console.log(' Waiting for Read DB...');
      await new Promise(res => setTimeout(res, 3000));
    }
  }
}

//  Wait for RabbitMQ
async function waitForBroker() {
  while (true) {
    try {
      const connection = await amqp.connect(process.env.BROKER_URL);
      channel = await connection.createChannel();

      await channel.assertQueue('order-events');
      console.log(' Consumer connected to RabbitMQ');
      break;

    } catch (err) {
      console.log(' Waiting for RabbitMQ...');
      await new Promise(res => setTimeout(res, 3000));
    }
  }
}

//  Create Read Tables
async function initReadDB() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS product_sales_view (
      product_id INT PRIMARY KEY,
      total_quantity_sold INT DEFAULT 0,
      total_revenue NUMERIC DEFAULT 0,
      order_count INT DEFAULT 0
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS category_metrics_view (
      category_name TEXT PRIMARY KEY,
      total_revenue NUMERIC DEFAULT 0,
      total_orders INT DEFAULT 0
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS customer_ltv_view (
      customer_id INT PRIMARY KEY,
      total_spent NUMERIC DEFAULT 0,
      order_count INT DEFAULT 0,
      last_order_date TIMESTAMP
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS hourly_sales_view (
      hour_timestamp TIMESTAMP PRIMARY KEY,
      total_orders INT DEFAULT 0,
      total_revenue NUMERIC DEFAULT 0
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS processed_events (
      event_id TEXT PRIMARY KEY
    );
  `);

  console.log(' Read DB tables ready');
}

//  Consume Events
function startConsumer() {
  channel.consume('order-events', async (msg) => {
    if (!msg) return;

    const event = JSON.parse(msg.content.toString());

    try {
      //  Idempotency check
      const exists = await db.query(
        'SELECT 1 FROM processed_events WHERE event_id = $1',
        [event.orderId]
      );

      if (exists.rowCount > 0) {
        console.log('Event already processed');
        return channel.ack(msg);
      }

      console.log(' Processing event:', event.orderId);

      // 🔹 PRODUCT SALES VIEW
      for (let item of event.items) {
        await db.query(`
          INSERT INTO product_sales_view (product_id, total_quantity_sold, total_revenue, order_count)
          VALUES ($1,$2,$3,1)
          ON CONFLICT (product_id)
          DO UPDATE SET
            total_quantity_sold = product_sales_view.total_quantity_sold + $2,
            total_revenue = product_sales_view.total_revenue + $3,
            order_count = product_sales_view.order_count + 1
        `, [item.productId, item.quantity, item.price * item.quantity]);
      }

      // 🔹 CUSTOMER LTV
      await db.query(`
        INSERT INTO customer_ltv_view (customer_id, total_spent, order_count, last_order_date)
        VALUES ($1,$2,1,NOW())
        ON CONFLICT (customer_id)
        DO UPDATE SET
          total_spent = customer_ltv_view.total_spent + $2,
          order_count = customer_ltv_view.order_count + 1,
          last_order_date = NOW()
      `, [event.customerId, event.total]);

      // 🔹 HOURLY SALES
      const hour = new Date(event.timestamp);
      hour.setMinutes(0,0,0);

      await db.query(`
        INSERT INTO hourly_sales_view (hour_timestamp, total_orders, total_revenue)
        VALUES ($1,1,$2)
        ON CONFLICT (hour_timestamp)
        DO UPDATE SET
          total_orders = hourly_sales_view.total_orders + 1,
          total_revenue = hourly_sales_view.total_revenue + $2
      `, [hour, event.total]);

      // 🔹 MARK PROCESSED
      await db.query(
        'INSERT INTO processed_events (event_id) VALUES ($1)',
        [event.orderId]
      );

      channel.ack(msg);

    } catch (err) {
      console.error(' Consumer error:', err);
    }
  });
}

//  START
async function start() {
  await waitForDB();
  await initReadDB();
  await waitForBroker();
  startConsumer();
}

start();