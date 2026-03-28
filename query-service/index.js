require('dotenv').config();
const express = require('express');
const { Pool } = require('pg');

const app = express();
app.use(express.json());

const db = new Pool({
  connectionString: process.env.READ_DB_URL
});

//  Wait for DB
async function waitForDB() {
  while (true) {
    try {
      await db.query('SELECT 1');
      console.log(' Query DB connected');
      break;
    } catch (err) {
      console.log(' Waiting for Query DB...');
      await new Promise(res => setTimeout(res, 3000));
    }
  }
}
app.get('/', (req, res) => {
  res.send(' Query Service is running');
});

// Health
app.get('/health', (req, res) => res.send('OK'));


//  PRODUCT ANALYTICS
app.get('/api/analytics/products/:id/sales', async (req, res) => {
  try {
    const result = await db.query(
      'SELECT * FROM product_sales_view WHERE product_id = $1',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'No data found' });
    }

    const row = result.rows[0];

    res.json({
      productId: row.product_id,
      totalQuantitySold: parseInt(row.total_quantity_sold),
      totalRevenue: parseFloat(row.total_revenue),
      orderCount: parseInt(row.order_count)
    });

  } catch (err) {
    console.error(err);
    res.status(500).send('Error fetching product analytics');
  }
});


//  CATEGORY ANALYTICS
app.get('/api/analytics/categories/:category/revenue', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT category_name, total_revenue, total_orders
      FROM category_metrics_view
      WHERE category_name = $1
    `, [req.params.category]);

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'No data found' });
    }

    const row = result.rows[0];

    res.json({
      category: row.category_name,
      totalRevenue: parseFloat(row.total_revenue),
      totalOrders: parseInt(row.total_orders)
    });

  } catch (err) {
    console.error(err);
    res.status(500).send('Error fetching category analytics');
  }
});


//  CUSTOMER LTV
app.get('/api/analytics/customers/:id/lifetime-value', async (req, res) => {
  try {
    const result = await db.query(
      'SELECT * FROM customer_ltv_view WHERE customer_id = $1',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'No data found' });
    }

    const row = result.rows[0];

    res.json({
      customerId: row.customer_id,
      totalSpent: parseFloat(row.total_spent),
      orderCount: parseInt(row.order_count),
      lastOrderDate: row.last_order_date
    });

  } catch (err) {
    console.error(err);
    res.status(500).send('Error fetching customer analytics');
  }
});


//  SYNC STATUS
app.get('/api/analytics/sync-status', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT MAX(last_order_date) as last_processed
      FROM customer_ltv_view
    `);

    const last = result.rows[0].last_processed;

    const now = new Date();
    const lag = last ? (now - new Date(last)) / 1000 : null;

    res.json({
      lastProcessedEventTimestamp: last,
      lagSeconds: lag
    });

  } catch (err) {
    console.error(err);
    res.status(500).send('Error fetching sync status');
  }
});


//  START
async function start() {
  await waitForDB();

  app.listen(8081, () => {
    console.log(' Query Service running on 8081');
  });
}

start();