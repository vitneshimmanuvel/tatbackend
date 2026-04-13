require('dotenv').config();
const jwt = require('jsonwebtoken');
const http = require('http');

// Test for customer 7339121049 (Customer 1049)
const custId = '928875d3-fd79-4c8e-9cd9-abe1845e3f72';

const token = jwt.sign(
  { id: custId, phone: '7339121049', type: 'customer' },
  process.env.JWT_SECRET,
  { expiresIn: '1h' }
);

console.log('Generated token for customer 1049');
console.log('Token payload id:', custId);

function makeRequest(path) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'localhost',
      port: 5000,
      path: path,
      method: 'GET',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json'
      }
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        console.log(`\n=== ${path} ===`);
        console.log('HTTP Status:', res.statusCode);
        try {
          const parsed = JSON.parse(data);
          console.log('Success:', parsed.success);
          console.log('Data length:', parsed.data ? parsed.data.length : 'no data field');
          if (parsed.data && parsed.data.length > 0) {
            parsed.data.forEach(o => {
              console.log(`  Order: ${o.orderNumber} | Status: ${o.status} | Items: ${JSON.stringify(o.items)}`);
            });
          }
          if (parsed.message) console.log('Message:', parsed.message);
        } catch (e) {
          console.log('Raw response:', data);
        }
        resolve();
      });
    });

    req.on('error', (e) => {
      console.error('Request error:', e.message);
      reject(e);
    });

    req.end();
  });
}

async function run() {
  await makeRequest('/api/orders/my');
  await makeRequest('/api/orders/my?status=active');
  await makeRequest('/api/orders/my?status=past');
  process.exit(0);
}

run();
