'use strict';

// ── CONFIG ──────────────────────────────────────────────────────────────────
// Update API_BASE to your live API Gateway URL when deployed to AWS
const CONFIG = {
  API_BASE: window.API_GATEWAY_URL || 'http://localhost',
  USER_SERVICE:    3001,
  PRODUCT_SERVICE: 3002,
  ORDER_SERVICE:   3003,
};

function url(port, path) {
  if (CONFIG.API_BASE.includes('amazonaws.com') || CONFIG.API_BASE.includes('cloudfront')) {
    return `${CONFIG.API_BASE}${path}`;
  }
  return `${CONFIG.API_BASE}:${port}${path}`;
}

// ── STATE ────────────────────────────────────────────────────────────────────
let state = { token: null, userEmail: null, allOrders: [], allProducts: [] };

// ── AUTH ─────────────────────────────────────────────────────────────────────
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const btn = document.getElementById('login-btn');
  const errEl = document.getElementById('login-error');

  document.getElementById('login-btn-text').classList.add('hidden');
  document.getElementById('login-spinner').classList.remove('hidden');
  btn.disabled = true;
  errEl.classList.add('hidden');

  try {
    const res = await fetch(url(CONFIG.USER_SERVICE, '/api/v1/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();

    if (res.ok && data.token) {
      state.token = data.token;
      state.userEmail = email;
      document.getElementById('user-badge').textContent = email.split('@')[0];
      showApp();
    } else {
      // Local demo: bypass Cognito and create a mock JWT
      if (CONFIG.API_BASE.includes('localhost')) {
        state.token = 'demo-local-token';
        state.userEmail = email;
        document.getElementById('user-badge').textContent = email.split('@')[0];
        showApp();
      } else {
        showError('login-error', data.error || 'Invalid credentials');
      }
    }
  } catch (err) {
    // Local dev fallback: no backend needed for demo
    if (CONFIG.API_BASE.includes('localhost')) {
      state.token = 'demo-local-token';
      state.userEmail = email;
      document.getElementById('user-badge').textContent = email.split('@')[0];
      showApp();
    } else {
      showError('login-error', 'Cannot connect to auth service. Is it running?');
    }
  } finally {
    document.getElementById('login-btn-text').classList.remove('hidden');
    document.getElementById('login-spinner').classList.add('hidden');
    btn.disabled = false;
  }
});

function showApp() {
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
  loadOverview();
}

document.getElementById('logout-btn').addEventListener('click', () => {
  state = { token: null, userEmail: null, allOrders: [], allProducts: [] };
  document.getElementById('app').classList.add('hidden');
  document.getElementById('login-screen').classList.remove('hidden');
});

// ── NAVIGATION ───────────────────────────────────────────────────────────────
const tabs = { overview: 'Overview', products: 'Product Catalogue', orders: 'All Orders', health: 'Service Health' };
const subtitles = {
  overview: "Welcome back! Here's what's happening today.",
  products: 'Manage your product inventory.',
  orders: 'Track and update customer orders.',
  health: 'Live status of all microservices.',
};

document.querySelectorAll('.nav-item').forEach(btn => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.tab-content').forEach(t => { t.classList.remove('active'); t.classList.add('hidden'); });
    const el = document.getElementById(`tab-${tab}`);
    el.classList.remove('hidden');
    el.classList.add('active');
    document.getElementById('page-title').textContent = tabs[tab];
    document.getElementById('page-subtitle').textContent = subtitles[tab];
    if (tab === 'products') loadProducts();
    if (tab === 'orders') loadOrders();
    if (tab === 'health') checkHealth();
  });
});

// ── OVERVIEW ─────────────────────────────────────────────────────────────────
async function loadOverview() {
  checkHealth();
  await Promise.all([loadProductStats(), loadOrderStats()]);
}

async function loadProductStats() {
  try {
    const data = await apiFetch(CONFIG.PRODUCT_SERVICE, '/api/v1/products?limit=100');
    state.allProducts = data.products || [];
    document.getElementById('total-products').textContent = data.count || state.allProducts.length;
  } catch { document.getElementById('total-products').textContent = '—'; }
}

async function loadOrderStats() {
  try {
    // For demo, we'll load a user's orders as overview
    const data = await apiFetch(CONFIG.ORDER_SERVICE, '/api/v1/orders/user/demo-user');
    state.allOrders = data.orders || [];
  } catch { state.allOrders = []; }

  const total = state.allOrders.length;
  const pending = state.allOrders.filter(o => o.status === 'pending').length;
  const revenue = state.allOrders.reduce((s, o) => s + parseFloat(o.totalAmount || 0), 0);

  document.getElementById('total-orders').textContent = total;
  document.getElementById('pending-orders').textContent = pending;
  document.getElementById('total-revenue').textContent = `£${revenue.toFixed(2)}`;
  renderRecentOrders(state.allOrders.slice(0, 5));
}

function renderRecentOrders(orders) {
  const el = document.getElementById('recent-orders-table');
  if (!orders.length) { el.innerHTML = '<div class="empty-state"><p>No orders yet</p></div>'; return; }
  el.innerHTML = `
    <table class="data-table">
      <thead><tr><th>Order ID</th><th>User</th><th>Total</th><th>Status</th><th>Date</th></tr></thead>
      <tbody>
        ${orders.map(o => `
          <tr>
            <td><code>${(o.orderId || '—').slice(0, 8)}...</code></td>
            <td>${o.userId || '—'}</td>
            <td>£${parseFloat(o.totalAmount || 0).toFixed(2)}</td>
            <td><span class="badge badge-${o.status}">${o.status}</span></td>
            <td>${o.createdAt ? new Date(o.createdAt).toLocaleDateString() : '—'}</td>
          </tr>`).join('')}
      </tbody>
    </table>`;
}

// ── PRODUCTS ─────────────────────────────────────────────────────────────────
async function loadProducts() {
  document.getElementById('products-table-container').innerHTML = '<div class="loader-center"><div class="spinner-lg"></div></div>';
  try {
    const data = await apiFetch(CONFIG.PRODUCT_SERVICE, '/api/v1/products?limit=100');
    state.allProducts = data.products || [];
    renderProductsTable(state.allProducts);
  } catch (err) {
    document.getElementById('products-table-container').innerHTML = `<div class="empty-state"><p>Could not load products. Is the Product Service running?</p></div>`;
  }
}

function renderProductsTable(products) {
  const el = document.getElementById('products-table-container');
  if (!products.length) { el.innerHTML = '<div class="empty-state"><p>No products found. Add one!</p></div>'; return; }
  el.innerHTML = `
    <table class="data-table">
      <thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th>Actions</th></tr></thead>
      <tbody>
        ${products.map(p => `
          <tr>
            <td><strong>${p.name}</strong>${p.description ? `<br><small style="color:var(--text-dim)">${p.description.slice(0,60)}</small>` : ''}</td>
            <td>${p.category}</td>
            <td>£${parseFloat(p.price).toFixed(2)}</td>
            <td><span style="color:${p.stock < 10 ? 'var(--amber)' : 'var(--green)'}">${p.stock}</span></td>
            <td><button class="btn btn-danger btn-sm" onclick="deleteProduct('${p.productId}')">Delete</button></td>
          </tr>`).join('')}
      </tbody>
    </table>`;
}

function openProductModal() { document.getElementById('product-modal').classList.remove('hidden'); }
function closeProductModal() { document.getElementById('product-modal').classList.add('hidden'); document.getElementById('product-form').reset(); }

document.getElementById('product-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = {
    name: document.getElementById('p-name').value,
    price: parseFloat(document.getElementById('p-price').value),
    stock: parseInt(document.getElementById('p-stock').value),
    category: document.getElementById('p-category').value,
    description: document.getElementById('p-description').value,
  };
  try {
    await apiFetch(CONFIG.PRODUCT_SERVICE, '/api/v1/products', 'POST', body);
    closeProductModal();
    showToast('Product created successfully!', 'success');
    loadProducts();
  } catch (err) {
    showError('product-error', err.message || 'Failed to create product');
  }
});

async function deleteProduct(id) {
  if (!confirm('Delete this product?')) return;
  try {
    await apiFetch(CONFIG.PRODUCT_SERVICE, `/api/v1/products/${id}`, 'DELETE');
    showToast('Product deleted', 'success');
    loadProducts();
  } catch { showToast('Failed to delete product', 'error'); }
}

// ── ORDERS ────────────────────────────────────────────────────────────────────
async function loadOrders() {
  document.getElementById('orders-table-container').innerHTML = '<div class="loader-center"><div class="spinner-lg"></div></div>';
  try {
    const data = await apiFetch(CONFIG.ORDER_SERVICE, '/api/v1/orders/user/demo-user');
    state.allOrders = data.orders || [];
    filterOrders();
  } catch {
    document.getElementById('orders-table-container').innerHTML = '<div class="empty-state"><p>Could not load orders. Is the Order Service running?</p></div>';
  }
}

function filterOrders() {
  const filter = document.getElementById('order-status-filter').value;
  const filtered = filter ? state.allOrders.filter(o => o.status === filter) : state.allOrders;
  const el = document.getElementById('orders-table-container');
  if (!filtered.length) { el.innerHTML = '<div class="empty-state"><p>No orders match this filter.</p></div>'; return; }
  el.innerHTML = `
    <table class="data-table">
      <thead><tr><th>Order ID</th><th>Items</th><th>Total</th><th>Status</th><th>Date</th><th>Update</th></tr></thead>
      <tbody>
        ${filtered.map(o => `
          <tr>
            <td><code>${(o.orderId || '—').slice(0, 8)}...</code></td>
            <td>${(o.items || []).length} item(s)</td>
            <td>£${parseFloat(o.totalAmount || 0).toFixed(2)}</td>
            <td><span class="badge badge-${o.status}">${o.status}</span></td>
            <td>${o.createdAt ? new Date(o.createdAt).toLocaleDateString() : '—'}</td>
            <td>
              <select class="select-input" style="font-size:12px;padding:4px 8px" onchange="updateOrderStatus('${o.orderId}', this.value)">
                <option value="">Change...</option>
                <option value="pending">Pending</option>
                <option value="confirmed">Confirmed</option>
                <option value="shipped">Shipped</option>
                <option value="delivered">Delivered</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </td>
          </tr>`).join('')}
      </tbody>
    </table>`;
}

async function updateOrderStatus(orderId, status) {
  if (!status) return;
  try {
    await apiFetch(CONFIG.ORDER_SERVICE, `/api/v1/orders/${orderId}/status`, 'PUT', { status });
    showToast(`Order updated to ${status}`, 'success');
    loadOrders();
  } catch { showToast('Failed to update order status', 'error'); }
}

// ── HEALTH CHECK ──────────────────────────────────────────────────────────────
async function checkHealth() {
  const services = [
    { key: 'user', port: CONFIG.USER_SERVICE, path: '/health', name: 'User Service' },
    { key: 'product', port: CONFIG.PRODUCT_SERVICE, path: '/health', name: 'Product Service' },
    { key: 'order', port: CONFIG.ORDER_SERVICE, path: '/health', name: 'Order Service' },
  ];

  for (const svc of services) {
    const ovEl = document.getElementById(`health-${svc.key}-ov`);
    const badgeEl = document.getElementById(`hbadge-${svc.key}`);
    const detailEl = document.getElementById(`hdetail-${svc.key}`);
    const cardEl = document.getElementById(`hcard-${svc.key}`);

    if (ovEl) { ovEl.className = 'health-item loading'; }
    if (badgeEl) { badgeEl.textContent = 'Checking...'; badgeEl.className = 'health-badge loading'; }

    try {
      const start = Date.now();
      const res = await fetch(url(svc.port, svc.path), { signal: AbortSignal.timeout(5000) });
      const latency = Date.now() - start;
      const data = await res.json();
      if (res.ok) {
        if (ovEl) { ovEl.className = 'health-item ok'; }
        if (badgeEl) { badgeEl.textContent = '✓ Online'; badgeEl.className = 'health-badge ok'; }
        if (detailEl) detailEl.textContent = `Response: ${latency}ms · Service: ${data.service}`;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } catch (err) {
      if (ovEl) { ovEl.className = 'health-item error'; }
      if (badgeEl) { badgeEl.textContent = '✗ Offline'; badgeEl.className = 'health-badge error'; }
      if (detailEl) detailEl.textContent = err.message.includes('timeout') ? 'Request timed out' : 'Service unreachable';
    }
  }

  // Notification service is always event-driven, no HTTP
  const notifyOv = document.getElementById('health-notify-ov');
  if (notifyOv) { notifyOv.className = 'health-item'; notifyOv.querySelector('.health-dot').style.background = 'var(--purple-light)'; }
}

// ── API HELPER ────────────────────────────────────────────────────────────────
async function apiFetch(port, path, method = 'GET', body = null) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (state.token && state.token !== 'demo-local-token') {
    opts.headers['Authorization'] = `Bearer ${state.token}`;
  }
  if (body) opts.body = JSON.stringify(body);

  const res = await fetch(url(port, path), opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// ── UTILS ─────────────────────────────────────────────────────────────────────
function showError(elId, msg) {
  const el = document.getElementById(elId);
  el.textContent = msg;
  el.classList.remove('hidden');
}

let toastTimeout;
function showToast(msg, type = 'success') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `toast ${type}`;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => el.classList.add('hidden'), 3500);
}

// Auto-refresh overview stats every 30s
setInterval(() => {
  const activeTab = document.querySelector('.tab-content.active');
  if (activeTab && activeTab.id === 'tab-overview') loadOverview();
}, 30000);
