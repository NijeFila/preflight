import express from 'express';

const app = express();

const stripeKey = process.env.STRIPE_KEY;
const jwtSecret = process.env.JWT_SECRET;
const databaseUrl = process.env.DATABASE_URL;

app.use(express.json());
app.use(express.static('public'));

app.get('/api/status', (req, res) => {
  res.json({
    payments: Boolean(stripeKey),
    auth: Boolean(jwtSecret),
    database: Boolean(databaseUrl),
  });
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`secrets-demo listening on ${port}`);
});
