const fs = require('fs');
const cloudinary = require('./config/cloudinary').cloudinary;
const { query } = require('./config/database');

async function uploadAndUpdate() {
  try {
    const res = await cloudinary.uploader.upload(
      'C:/Users/vitne/.gemini/antigravity/brain/844b652b-3d15-43e5-ae88-14d20eddce1d/tea_product_1775888863015.png',
      { folder: 'thambioru/menu' }
    );
    console.log('Uploaded to Cloudinary:', res.secure_url);
    
    await query("UPDATE menu_items SET name='Masala Chai', image = $1, cloudinary_id = $2 WHERE id = '6aeef49a-4535-484a-bbf6-035c059e5b28'", [res.secure_url, res.public_id]);
    console.log('Database updated successfully.');
    process.exit(0);
  } catch(e) {
    console.error(e);
    process.exit(1);
  }
}
uploadAndUpdate();
