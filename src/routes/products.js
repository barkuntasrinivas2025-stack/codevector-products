const pool = require('../db');

async function getProducts(req, res) {
  try {
    const { category, cursor_time, cursor_id, limit = 20 } = req.query;
    const pageSize = Math.min(parseInt(limit) || 20, 100);

    const params = [];
    let where = [];
    let idx = 1;

    if (category) {
      where.push(`category = $${idx++}`);
      params.push(category);
    }

    if (cursor_time && cursor_id) {
      where.push(`(created_at, id) < ($${idx++}::timestamptz, $${idx++}::bigint)`);
      params.push(cursor_time, cursor_id);
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    params.push(pageSize);
    const query = `
      SELECT id, name, category, price, created_at, updated_at
      FROM products
      ${whereClause}
      ORDER BY created_at DESC, id DESC
      LIMIT $${idx}
    `;

    const result = await pool.query(query, params);
    const rows = result.rows;

    const nextCursor = rows.length === pageSize ? {
      cursor_time: rows[rows.length - 1].created_at,
      cursor_id: rows[rows.length - 1].id,
    } : null;

    res.json({
      data: rows,
      next_cursor: nextCursor,
      count: rows.length,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = { getProducts };
