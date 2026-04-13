const { cloudinary } = require('./config/cloudinary');
const { pool } = require('./config/database');
require('dotenv').config();

const itemsToUpload = [
    {
        name: 'Masala Tea',
        path: 'C:\\Users\\vitne\\.gemini\\antigravity\\brain\\3dca8730-54f5-423e-a540-d11634ec4ec2\\masala_tea_1775817765152.png'
    },
    {
        name: 'Ginger Tea',
        path: 'C:\\Users\\vitne\\.gemini\\antigravity\\brain\\3dca8730-54f5-423e-a540-d11634ec4ec2\\ginger_tea_1775817783913.png'
    },
    {
        name: 'Cardamom Tea',
        path: 'C:\\Users\\vitne\\.gemini\\antigravity\\brain\\3dca8730-54f5-423e-a540-d11634ec4ec2\\cardamom_tea_1775817818777.png'
    }
];

const updateImages = async () => {
    const client = await pool.connect();
    
    try {
        console.log('🚀 Starting to upload AI generated Tea images to Cloudinary...\n');

        for (const item of itemsToUpload) {
            console.log(`Uploading image for ${item.name}...`);
            
            // Upload to Cloudinary
            const result = await cloudinary.uploader.upload(item.path, {
                folder: 'thambioru/menu',
                transformation: [{ width: 800, height: 800, crop: 'fill' }]
            });
            
            console.log(`✅ Uploaded ${item.name} to Cloudinary: ${result.secure_url}`);
            
            // Update Database
            await client.query(`
                UPDATE menu_items 
                SET image = $1, updated_at = NOW() 
                WHERE name = $2
            `, [result.secure_url, item.name]);
            
            console.log(`✅ Updated Neon Database for ${item.name}`);
        }
        
        console.log('\n🎉 Finished uploading and syncing all images!');
    } catch (error) {
        console.error('❌ Error during upload sequence:', error);
    } finally {
        client.release();
        await pool.end();
    }
};

updateImages();
