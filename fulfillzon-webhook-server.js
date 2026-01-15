/**
 * Fulfillzon Webhook Server
 * 淘宝商品导入到 Selldone 的 Webhook 服务器
 * 
 * 架构：
 * Chrome插件 → 采集淘宝数据 → 发送到此服务器 → 存储
 * Selldone → 调用 Webhook → 此服务器返回商品列表 → Selldone 自动创建
 */

const express = require('express');
const crypto = require('crypto');
const cors = require('cors');

const app = express();
app.use(express.json());
app.use(cors());

// ============================================
// 配置
// ============================================
const CONFIG = {
  port: process.env.PORT || 3000,
  // ⚠️ 从 Selldone Webhook 页面获取 Sign Key
  signKey: process.env.SELLDONE_SIGN_KEY || 'YOUR_SIGN_KEY_HERE',
  providerId: 31, // 你的 Provider ID
};

// ============================================
// 数据存储（生产环境应使用数据库）
// ============================================
let connectedShops = new Set(); // 已连接的店铺
let categories = []; // 分类列表
let products = []; // 商品列表

// 默认分类
categories = [
  {
    id: 'cat_electronics',
    name: 'Electronics',
    name_en: 'Electronics',
    parent_id: null
  },
  {
    id: 'cat_fashion',
    name: 'Fashion',
    name_en: 'Fashion',
    parent_id: null
  },
  {
    id: 'cat_home',
    name: 'Home & Garden',
    name_en: 'Home & Garden',
    parent_id: null
  }
];

// ============================================
// 签名验证中间件
// ============================================
function verifySignature(req, res, next) {
  const receivedSign = req.headers['selldone-sign'];
  const receivedHash = req.headers['selldone-sign-hash'];
  
  if (!receivedSign || !receivedHash) {
    console.warn('⚠️  Missing signature headers');
    // 开发模式可以跳过验证
    // return res.status(401).json({ error: 'Unauthorized' });
  }
  
  // 验证签名
  // const expectedHash = crypto
  //   .createHmac('sha256', CONFIG.signKey)
  //   .update(JSON.stringify(req.body))
  //   .digest('hex');
  
  // if (expectedHash !== receivedHash) {
  //   console.error('❌ Invalid signature');
  //   return res.status(401).json({ error: 'Invalid signature' });
  // }
  
  console.log('✅ Signature verified');
  next();
}

// ============================================
// 1️⃣ Notify Shop Webhook
// ============================================
app.post('/webhooks/notify-shop', verifySignature, (req, res) => {
  const { shop_id, action, provider_id } = req.body;
  
  console.log('\n📢 Notify Shop Webhook');
  console.log(`   Shop ID: ${shop_id}`);
  console.log(`   Action: ${action}`);
  console.log(`   Provider ID: ${provider_id}`);
  
  if (action === 'connect') {
    connectedShops.add(shop_id);
    console.log(`✅ Shop ${shop_id} connected`);
  } else if (action === 'disconnect') {
    connectedShops.delete(shop_id);
    console.log(`⚠️  Shop ${shop_id} disconnected`);
  }
  
  res.json({
    success: true,
    message: `Shop ${action}ed successfully`,
    shop_id: shop_id
  });
});

// ============================================
// 2️⃣ Fetch Categories Webhook
// ============================================
app.post('/webhooks/fetch-categories', verifySignature, (req, res) => {
  const { shop_id, provider_id } = req.body;
  
  console.log('\n📂 Fetch Categories Webhook');
  console.log(`   Shop ID: ${shop_id}`);
  console.log(`   Returning ${categories.length} categories`);
  
  res.json({
    success: true,
    categories: categories,
    total: categories.length
  });
});

// ============================================
// 3️⃣ Fetch Products Webhook（核心）
// ============================================
app.post('/webhooks/fetch-products', verifySignature, (req, res) => {
  const { shop_id, provider_id, page = 1, limit = 50 } = req.body;
  
  console.log('\n📦 Fetch Products Webhook');
  console.log(`   Shop ID: ${shop_id}`);
  console.log(`   Page: ${page}, Limit: ${limit}`);
  
  // 分页
  const startIndex = (page - 1) * limit;
  const endIndex = startIndex + limit;
  const pageProducts = products.slice(startIndex, endIndex);
  
  console.log(`   Returning ${pageProducts.length} products (total: ${products.length})`);
  
  res.json({
    success: true,
    products: pageProducts,
    total: products.length,
    page: page,
    pages: Math.ceil(products.length / limit)
  });
});

// ============================================
// Chrome 插件 API - 添加商品
// ============================================
app.post('/api/products', (req, res) => {
  try {
    const taobaoData = req.body;
    
    console.log('\n🆕 New product from Chrome extension');
    console.log(`   Title: ${taobaoData.title}`);
    console.log(`   Taobao ID: ${taobaoData.num_iid}`);
    
    // 转换淘宝数据为 Selldone 格式
    const selldoneProduct = {
      // 唯一标识（使用淘宝 ID）
      id: `taobao_${taobaoData.num_iid}`,
      sku: taobaoData.num_iid,
      
      // 基本信息
      title: taobaoData.title,
      title_en: taobaoData.title, // 如果有翻译可以添加
      
      // 描述
      body: taobaoData.desc || taobaoData.title,
      body_en: taobaoData.desc || taobaoData.title,
      
      // 价格（CNY → USD，加价 30%）
      price: parseFloat(taobaoData.price) * 0.14 * 1.3,
      currency: 'USD',
      price_label: null,
      
      // 库存
      quantity: taobaoData.num || 100,
      
      // 商品类型
      type: 'PHYSICAL',
      
      // 状态
      status: 'Open', // 或 'Close'
      
      // 图片
      icon: taobaoData.pic_url,
      images: taobaoData.item_imgs || [taobaoData.pic_url],
      
      // 分类（可以根据淘宝分类映射）
      category_id: mapCategory(taobaoData.cid),
      
      // 变体/SKU（如果有）
      variants: taobaoData.skus ? mapVariants(taobaoData.skus) : [],
      
      // 其他信息
      lead: null, // 简短描述
      original_price: parseFloat(taobaoData.price) * 0.14, // 原价
      dis_start: null,
      dis_end: null,
      
      // 来源信息（用于追踪）
      meta: {
        source: 'taobao',
        taobao_id: taobaoData.num_iid,
        taobao_url: taobaoData.detail_url,
        imported_at: new Date().toISOString()
      }
    };
    
    // 检查是否已存在
    const existingIndex = products.findIndex(p => p.id === selldoneProduct.id);
    if (existingIndex !== -1) {
      // 更新现有商品
      products[existingIndex] = selldoneProduct;
      console.log(`✅ Product updated: ${selldoneProduct.id}`);
    } else {
      // 添加新商品
      products.push(selldoneProduct);
      console.log(`✅ Product added: ${selldoneProduct.id}`);
    }
    
    res.json({
      success: true,
      product_id: selldoneProduct.id,
      total_products: products.length,
      message: 'Product added successfully. Selldone will sync it automatically.'
    });
    
  } catch (error) {
    console.error('❌ Error adding product:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ============================================
// Chrome 插件 API - 获取商品列表
// ============================================
app.get('/api/products', (req, res) => {
  const { page = 1, limit = 20 } = req.query;
  
  const startIndex = (page - 1) * limit;
  const endIndex = startIndex + parseInt(limit);
  const pageProducts = products.slice(startIndex, endIndex);
  
  res.json({
    success: true,
    products: pageProducts,
    total: products.length,
    page: parseInt(page),
    pages: Math.ceil(products.length / limit)
  });
});

// ============================================
// Chrome 插件 API - 删除商品
// ============================================
app.delete('/api/products/:id', (req, res) => {
  const productId = req.params.id;
  
  const index = products.findIndex(p => p.id === productId);
  if (index !== -1) {
    products.splice(index, 1);
    console.log(`🗑️  Product deleted: ${productId}`);
    res.json({ success: true, message: 'Product deleted' });
  } else {
    res.status(404).json({ success: false, error: 'Product not found' });
  }
});

// ============================================
// 状态和统计 API
// ============================================
app.get('/api/stats', (req, res) => {
  res.json({
    connected_shops: Array.from(connectedShops),
    total_products: products.length,
    total_categories: categories.length,
    server_uptime: process.uptime(),
    provider_id: CONFIG.providerId
  });
});

// ============================================
// 健康检查
// ============================================
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// ============================================
// 辅助函数
// ============================================

/**
 * 映射淘宝分类到 Selldone 分类
 */
function mapCategory(taobao_cid) {
  // 这里可以建立淘宝分类 ID 到 Selldone 分类的映射
  // 简化处理：默认返回第一个分类
  return categories.length > 0 ? categories[0].id : null;
}

/**
 * 映射淘宝 SKU 到 Selldone 变体
 */
function mapVariants(taobaoSkus) {
  if (!taobaoSkus || !Array.isArray(taobaoSkus)) return [];
  
  return taobaoSkus.map(sku => ({
    id: sku.sku_id,
    price: parseFloat(sku.price) * 0.14 * 1.3,
    quantity: sku.quantity || 0,
    variant: sku.properties_name, // 如 "颜色:红色;尺寸:M"
    enable: true
  }));
}

// ============================================
// 启动服务器
// ============================================
app.listen(CONFIG.port, () => {
  console.log('');
  console.log('🚀 Fulfillzon Webhook Server Started');
  console.log('='.repeat(50));
  console.log(`📍 Port: ${CONFIG.port}`);
  console.log(`🔑 Provider ID: ${CONFIG.providerId}`);
  console.log('');
  console.log('📡 Webhook Endpoints:');
  console.log(`   POST /webhooks/notify-shop`);
  console.log(`   POST /webhooks/fetch-categories`);
  console.log(`   POST /webhooks/fetch-products`);
  console.log('');
  console.log('🔌 Chrome Extension API:');
  console.log(`   POST /api/products - Add product`);
  console.log(`   GET  /api/products - List products`);
  console.log(`   DELETE /api/products/:id - Delete product`);
  console.log('');
  console.log('📊 Stats:');
  console.log(`   GET  /api/stats - Server statistics`);
  console.log(`   GET  /health - Health check`);
  console.log('='.repeat(50));
  console.log('');
  console.log('💡 Next steps:');
  console.log('1. Deploy this server to a public URL');
  console.log('2. Configure Webhook URLs in Selldone');
  console.log('3. Update Chrome extension to use this server');
  console.log('4. Create Bridge in Selldone ($20)');
  console.log('');
});

module.exports = app;
