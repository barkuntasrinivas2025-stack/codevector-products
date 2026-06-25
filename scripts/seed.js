const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: true });

const CATEGORIES = ['Electronics', 'Clothing', 'Books', 'Home', 'Sports', 'Food', 'Toys'];
const BATCH_SIZE = 5000;
const TOTAL = 200000;

function randomProduct() {
  const cat = CATEGORIES[Math.floor(Math.random() * CATEGORIES.length)];
  const price = (Math.random() * 990 + 10).toFixed(2);
  const daysAgo = Math.floor(Math.random() * 730);
  const created = new Date(Date.now() - daysAgo * 86400000).toISOString();
  return [`Product_${Math.random().toString(36).slice(2)}`, cat, price, created, created];
}

async function seed() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS products (
      id BIGSERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      price NUMERIC(10,2) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_products_created_at_id 
      ON products (created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_products_category_created_at_id 
      ON products (category, created_at DESC, id DESC);
  `);

  console.log('Seeding 200,000 products in batches...');
  let inserted = 0;

  while (inserted < TOTAL) {
    const size = Math.min(BATCH_SIZE, TOTAL - inserted);

    const values = [];
    const params = [];
    let paramIdx = 1;

    for (let i = 0; i < size; i++) {
      const p = randomProduct();
      values.push(`($${paramIdx}, $${paramIdx+1}, $${paramIdx+2}, $${paramIdx+3}, $${paramIdx+4})`);
      params.push(...p);
      paramIdx += 5;
    }

    await pool.query(
      `INSERT INTO products (name, category, price, created_at, updated_at) VALUES ${values.join(',')}`,
      params
    );

    inserted += size;
    console.log(`Inserted ${inserted}/${TOTAL}`);
  }

  console.log('Done.');
  await pool.end();
}

seed().catch(console.error);
