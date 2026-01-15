# 🚀 Fulfillzon Webhook Server 完整实施指南

## 📋 项目概述

这是一个完整的 Webhook 服务器，用于连接淘宝和 Selldone。

### 工作流程

```
1. 用户在淘宝浏览商品
   ↓
2. Chrome 插件采集商品数据
   ↓
3. 发送到 Webhook 服务器（存储商品）
   ↓
4. Selldone 定期调用 Webhook 请求商品列表
   ↓
5. 服务器返回商品数据
   ↓
6. Selldone 自动创建商品 ✅
```

## 🛠️ 部署步骤

### 方案 A：使用 Railway（推荐，免费）⭐⭐⭐⭐⭐

**Railway 提供：**
- ✅ 免费额度：$5/月 credit
- ✅ 自动部署
- ✅ 公网域名
- ✅ 简单易用

**步骤：**

1. **创建 GitHub 仓库**
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git remote add origin YOUR_GITHUB_REPO_URL
   git push -u origin main
   ```

2. **访问 Railway**
   - https://railway.app
   - 用 GitHub 登录

3. **创建新项目**
   - New Project → Deploy from GitHub repo
   - 选择你的仓库
   - 自动检测 Node.js 并部署

4. **配置环境变量**
   - 在 Railway 项目设置中添加：
   ```
   SELLDONE_SIGN_KEY=你的Sign_Key（从Selldone获取）
   PORT=3000
   ```

5. **获取公网 URL**
   - Railway 会自动生成域名
   - 例如：`https://your-app.up.railway.app`

### 方案 B：使用 Render（免费）⭐⭐⭐⭐

1. 访问：https://render.com
2. New → Web Service
3. 连接 GitHub 仓库
4. 配置：
   - Build Command: `npm install`
   - Start Command: `npm start`
5. 部署

### 方案 C：使用 VPS（如 DigitalOcean）⭐⭐⭐

**成本：$5/月**

1. **创建 VPS**
   - Ubuntu 22.04
   - 最小配置即可

2. **安装 Node.js**
   ```bash
   curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
   sudo apt-get install -y nodejs
   ```

3. **上传代码**
   ```bash
   scp -r * root@YOUR_SERVER_IP:/var/www/fulfillzon/
   ```

4. **安装依赖**
   ```bash
   cd /var/www/fulfillzon
   npm install
   ```

5. **使用 PM2 保持运行**
   ```bash
   npm install -g pm2
   pm2 start fulfillzon-webhook-server.js
   pm2 startup
   pm2 save
   ```

6. **配置 Nginx**
   ```nginx
   server {
       listen 80;
       server_name your-domain.com;
       
       location / {
           proxy_pass http://localhost:3000;
           proxy_http_version 1.1;
           proxy_set_header Upgrade $http_upgrade;
           proxy_set_header Connection 'upgrade';
           proxy_set_header Host $host;
           proxy_cache_bypass $http_upgrade;
       }
   }
   ```

## 🔧 配置 Selldone Webhooks

部署完成后，回到 Selldone：

### 1. 获取 Sign Key

在 Selldone Webhook 页面顶部的 **Security** 部分：
- 点击 "REGENERATE KEYS"
- 复制 **Sign key**
- 保存到服务器环境变量

### 2. 配置 Webhook URLs

在 Selldone 填写以下 URLs：

```
假设你的服务器 URL 是：https://your-app.up.railway.app

Notify Shop webhook URL:
https://your-app.up.railway.app/webhooks/notify-shop

Categories sync webhook URL:
https://your-app.up.railway.app/webhooks/fetch-categories

Sync products webhook URL:
https://your-app.up.railway.app/webhooks/fetch-products
```

### 3. 保存配置

点击底部的蓝色 **Save** 按钮

## 🔌 修改 Chrome 插件

更新插件的 API 端点：

### 修改 `background.js`

```javascript
// 找到 importProduct 函数，修改为：

async function importProduct(productData) {
  try {
    // 不再直接调用 Selldone API
    // 而是发送到我们的 Webhook 服务器
    
    const response = await fetch('https://your-app.up.railway.app/api/products', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(productData)
    });
    
    const result = await response.json();
    
    if (result.success) {
      notifyUser('商品已添加！Selldone 将自动同步...', 'success');
      
      // 保存历史记录
      await StorageManager.saveImportHistory({
        product_id: result.product_id,
        title: productData.title,
        status: 'pending_sync',
        timestamp: Date.now()
      });
      
      return result;
    } else {
      throw new Error(result.error || 'Unknown error');
    }
    
  } catch (error) {
    console.error('Import failed:', error);
    notifyUser(`导入失败: ${error.message}`, 'error');
    throw error;
  }
}
```

### 添加服务器配置

在 `popup/popup.html` 中添加服务器配置：

```html
<!-- 在 Selldone 配置之后添加 -->
<div class="form-group">
  <label>Webhook Server URL</label>
  <input type="url" 
         id="serverUrl" 
         placeholder="https://your-app.up.railway.app"
         required>
  <small>你的 Webhook 服务器地址</small>
</div>
```

## 🎯 创建 Bridge

### 1. 确保钱包余额

在 Selldone：
- 访问 Wallet
- 添加 USD 钱包（如果没有）
- 充值至少 $20

### 2. 创建 Bridge

在 Provider Dashboard：
- 点击 "Create Connect Bridge"
- 需要 $20 充值
- 创建后 Bridge 激活

### 3. 连接店铺

在你的店铺：
- Channel → Connect OS
- 找到 "Fulfillzon"
- 点击 Connect
- 授权连接

## ✅ 测试流程

### 1. 测试 Webhook 服务器

```bash
# 健康检查
curl https://your-app.up.railway.app/health

# 查看统计
curl https://your-app.up.railway.app/api/stats
```

### 2. 测试添加商品

```bash
curl -X POST https://your-app.up.railway.app/api/products \
  -H "Content-Type: application/json" \
  -d '{
    "num_iid": "123456",
    "title": "Test Product",
    "price": "99.00",
    "pic_url": "https://example.com/image.jpg",
    "num": 100
  }'
```

### 3. 触发 Selldone 同步

在 Selldone 店铺：
- 访问 Channel → Connect OS
- 找到 Fulfillzon
- 点击 "Sync Now"

### 4. 使用 Chrome 插件

1. 安装更新后的插件
2. 配置服务器 URL
3. 访问淘宝商品页
4. 点击"导入到 Selldone"
5. 等待同步（可能需要几分钟）

## 📊 监控和调试

### 查看服务器日志

**Railway:**
- 在项目页面点击 "View Logs"

**VPS:**
```bash
pm2 logs fulfillzon-webhook-server
```

### 常见问题

**Q: 商品没有同步到 Selldone？**
A: 
1. 检查服务器日志
2. 确认 Webhook URLs 配置正确
3. 在 Selldone 手动触发同步
4. 确认 Bridge 已激活

**Q: Webhook 返回 401 错误？**
A:
1. 检查 Sign Key 是否正确
2. 确认环境变量已设置
3. 重启服务器

**Q: 商品数据格式错误？**
A:
1. 查看 Selldone 错误信息
2. 调整 `mapCategory` 和 `mapVariants` 函数
3. 参考 Selldone 文档

## 💾 数据持久化（可选）

当前版本使用内存存储。生产环境建议使用数据库：

### 使用 MongoDB（推荐）

```bash
npm install mongodb
```

```javascript
const { MongoClient } = require('mongodb');
const client = new MongoClient(process.env.MONGODB_URI);

// 替换内存存储
let productsCollection;
let categoriesCollection;

async function connectDB() {
  await client.connect();
  const db = client.db('fulfillzon');
  productsCollection = db.collection('products');
  categoriesCollection = db.collection('categories');
}

// 修改 API 使用数据库
app.post('/api/products', async (req, res) => {
  await productsCollection.insertOne(selldoneProduct);
  // ...
});
```

### 使用 PostgreSQL

Railway 和 Render 都提供免费的 PostgreSQL 数据库。

## 📈 扩展功能

### 1. 批量导入

```javascript
app.post('/api/products/batch', async (req, res) => {
  const { products } = req.body;
  // 批量处理
});
```

### 2. 定时同步

```javascript
const cron = require('node-cron');

// 每小时通知 Selldone 同步
cron.schedule('0 * * * *', () => {
  // 触发同步逻辑
});
```

### 3. 价格更新

```javascript
app.put('/api/products/:id/price', async (req, res) => {
  // 更新商品价格
});
```

## 💰 成本总结

| 项目 | 成本 |
|-----|------|
| Webhook 服务器（Railway） | $0（免费额度） |
| Selldone Bridge | $20（一次性） |
| 域名（可选） | $10/年 |
| **总计** | **$20 + $0/月** |

## ⏱️ 时间线

| 阶段 | 预计时间 |
|-----|---------|
| 部署服务器 | 30分钟 |
| 配置 Selldone Webhooks | 10分钟 |
| 修改 Chrome 插件 | 1小时 |
| 创建 Bridge | 10分钟 |
| 测试调试 | 1-2小时 |
| **总计** | **3-4小时** |

## 🎯 下一步行动

1. **选择部署方案**（推荐 Railway）
2. **部署 Webhook 服务器**
3. **配置 Selldone Webhooks**
4. **创建 Bridge**
5. **更新 Chrome 插件**
6. **测试导入功能**

准备好了吗？让我知道你选择哪个部署方案，我可以提供更详细的指导！🚀
