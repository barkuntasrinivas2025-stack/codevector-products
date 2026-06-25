const express = require('express');
const { getProducts } = require('./routes/products');
require('dotenv').config();

const app = express();
app.use(express.json());

app.get('/products', getProducts);
app.get('/health', (_, res) => res.json({ status: 'ok' }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
