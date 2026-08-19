'use strict';

const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
const CONFIG = {
  API_BASE: window.API_GATEWAY_URL || 'http://localhost',
  CATALOGUE_SERVICE: isLocal ? 'http://localhost:3002' : 'https://api.yasasretail.cfd',
  ORDER_SERVICE:     isLocal ? 'http://localhost:3003' : 'https://api.yasasretail.cfd',
  INVENTORY_SERVICE: isLocal ? 'http://localhost:3004' : 'https://api.yasasretail.cfd',
  PAYMENT_SERVICE:   isLocal ? 'http://localhost:3005' : 'https://api.yasasretail.cfd',
};

function url(portOrUrl, path) {
  if (typeof portOrUrl === 'string' && portOrUrl.startsWith('http')) {
    return `${portOrUrl}${path}`;
  }
  return `http://localhost:${portOrUrl}${path}`;
}

// ── STATE ────────────────────────────────────────────────────────────────────
let state = { token: null, userEmail: null, allOrders: [], allProducts: [] };

// ── FIREBASE CONFIG ──────────────────────────────────────────────────────────
const firebaseConfig = {
  apiKey: "AIzaSyCeh0LzgD7R1W0iUpaMpheDCVZ7QJGfbNU",
  authDomain: "yasasretail.firebaseapp.com",
  projectId: "yasasretail",
  storageBucket: "yasasretail.firebasestorage.app",
  messagingSenderId: "349801477057",
  appId: "1:349801477057:web:9ed5844082c9afc2e9f540",
  measurementId: "G-767SDDL9JG"
};
firebase.initializeApp(firebaseConfig);

// Automatically restore user session on page refresh
firebase.auth().onAuthStateChanged(async (user) => {
  if (user) {
    state.token = await user.getIdToken(/* forceRefresh */ true);
    state.userEmail = user.email;
    document.getElementById('user-badge').textContent = user.email.split('@')[0];
    showApp();
  }
});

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
    const userCredential = await firebase.auth().signInWithEmailAndPassword(email, password);
    const user = userCredential.user;
    state.token = await user.getIdToken();
    state.userEmail = user.email;
    document.getElementById('user-badge').textContent = user.email.split('@')[0];
    
    document.getElementById('login-btn-text').classList.remove('hidden');
    document.getElementById('login-spinner').classList.add('hidden');
    btn.disabled = false;
    showApp();
  } catch (error) {
    document.getElementById('login-btn-text').classList.remove('hidden');
    document.getElementById('login-spinner').classList.add('hidden');
    btn.disabled = false;
    errEl.textContent = error.message;
    errEl.classList.remove('hidden');
  }
});

function showApp() {
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
  loadOverview();
}

document.getElementById('logout-btn').addEventListener('click', async () => {
  try {
    await firebase.auth().signOut();
  } catch (e) {
    console.error("Sign out error", e);
  }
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
    const data = await apiFetch(CONFIG.CATALOGUE_SERVICE, '/api/v1/catalogue?limit=100');
    state.allProducts = data.products || [];
    document.getElementById('total-products').textContent = data.count || state.allProducts.length;
  } catch { document.getElementById('total-products').textContent = '—'; }
}

async function loadOrderStats() {
  try {
    // For demo, we'll load a user's orders as overview
    const data = await apiFetch(CONFIG.ORDER_SERVICE, '/api/v1/orders/user/demo-user');
    state.allOrders = (data.orders || []).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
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
  document.getElementById('products-grid').innerHTML = '<div class="loader-center"><div class="spinner-lg"></div></div>';
  try {
    const data = await apiFetch(CONFIG.CATALOGUE_SERVICE, '/api/v1/catalogue?limit=100');
    state.allProducts = data.products || [];
    renderProductsGrid(state.allProducts);
  } catch (err) {
    document.getElementById('products-grid').innerHTML = `<div class="empty-state"><p>Could not load products. Is the Product Service running?</p></div>`;
  }
}

function renderProductsGrid(products) {
  const grid = document.getElementById('products-grid');
  const template = document.getElementById('product-card-template');
  grid.innerHTML = '';
  
  if (!products.length) { 
    grid.innerHTML = '<div class="empty-state" style="grid-column: 1 / -1"><p>No products found. Add one!</p></div>'; 
    return; 
  }
  
  products.forEach(p => {
    const clone = template.content.cloneNode(true);
    
    // Basic Details
    clone.querySelector('.product-name').textContent = p.name;
    clone.querySelector('.product-category').textContent = p.category;
    clone.querySelector('.product-price').textContent = `£${parseFloat(p.price).toFixed(2)} / ${p.unit}`;
    
    // Stock (from CQRS Cache)
    const stockEl = clone.querySelector('.product-stock');
    const stock = p.stock || 0;
    stockEl.textContent = `Stock: ${stock}`;
    if (stock === 0) {
      stockEl.className = 'product-stock badge badge-danger';
    } else if (stock < 10) {
      stockEl.className = 'product-stock badge badge-warning';
    } else {
      stockEl.className = 'product-stock badge badge-success';
    }

    // Actions
    const buyBtn = clone.querySelector('.buy-now-btn');
    if (stock === 0) {
      buyBtn.disabled = true;
      buyBtn.textContent = 'Out of Stock';
      buyBtn.classList.replace('btn-primary', 'btn-ghost');
    } else {
      buyBtn.onclick = () => placeOrder(p.product_id, p.sku, p.price);
    }
    
    clone.querySelector('.delete-btn').onclick = () => deleteProduct(p.product_id);
    
    // Random gradient placeholder for image
    const hue = Math.floor(Math.random() * 360);
    clone.querySelector('.product-image').style.background = `linear-gradient(135deg, hsl(${hue}, 70%, 60%), hsl(${hue + 40}, 70%, 40%))`;
    
    grid.appendChild(clone);
  });
}

async function placeOrder(productId, sku, price) {
  const quantity = parseInt(prompt(`How many ${sku} would you like to buy?`, "1"));
  if (!quantity || quantity <= 0) return;
  
  const body = {
    userId: state.userEmail || "demo-user",
    items: [
      { productId: sku, price: parseFloat(price), quantity: quantity } // using sku as productId for inventory lookup
    ]
  };
  
  try {
    await apiFetch(CONFIG.ORDER_SERVICE, '/api/v1/orders', 'POST', body);
    showToast(`Order placed for ${quantity}x ${sku}!`, 'success');
    loadProducts(); // refresh stock
  } catch (err) {
    showToast('Failed to place order: ' + err.message, 'error');
  }
}

function openProductModal() { document.getElementById('product-modal').classList.remove('hidden'); }
function closeProductModal() { document.getElementById('product-modal').classList.add('hidden'); document.getElementById('product-form').reset(); }

document.getElementById('product-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const sku = document.getElementById('p-sku').value;
  const stock = parseInt(document.getElementById('p-stock').value) || 0;
  
  const catalogueBody = {
    sku: sku,
    name: document.getElementById('p-name').value,
    price: parseFloat(document.getElementById('p-price').value),
    unit: document.getElementById('p-unit').value,
    category: document.getElementById('p-category').value,
    description: document.getElementById('p-description').value,
    stock: stock
  };
  
  const inventoryBody = {
    sku: sku,
    stock_level: stock,
    low_stock_threshold: 10
  };

  try {
    // 1. Save product details to Catalogue Service
    await apiFetch(CONFIG.CATALOGUE_SERVICE, '/api/v1/catalogue', 'POST', catalogueBody);
    
    // 2. Initialize stock level in Inventory Service
    try {
      await apiFetch(CONFIG.INVENTORY_SERVICE, '/api/v1/inventory', 'POST', inventoryBody);
    } catch (invErr) {
      console.warn("Failed to init stock:", invErr);
      // Even if stock init fails, the product was created
    }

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
    const res = await fetch(url(CONFIG.CATALOGUE_SERVICE, `/api/v1/catalogue/${id}`), {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${state.token}`
      }
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    showToast('Product deleted', 'success');
    loadProducts();
  } catch (err) { showToast('Failed to delete product: ' + err.message, 'error'); }
}

// ── ORDERS ────────────────────────────────────────────────────────────────────
async function simulateOrder() {
  if (state.allProducts.length === 0) {
    showToast('No products available to simulate an order. Add a product first!', 'error');
    return;
  }
  // Pick first product with stock > 0
  const product = state.allProducts.find(p => (p.stock || 0) > 0);
  if (!product) {
    showToast('All products are out of stock! Add inventory first.', 'error');
    return;
  }
  const body = {
    userId: "demo-user",
    items: [
      { productId: product.sku, price: parseFloat(product.price), quantity: 1 }
    ]
  };
  try {
    await apiFetch(CONFIG.ORDER_SERVICE, '/api/v1/orders', 'POST', body);
    showToast(`Simulated Order Placed for ${product.name}!`, 'success');
    loadOrders();
    loadOverview();
  } catch (err) {
    showToast('Failed to place simulated order: ' + (err.message || ''), 'error');
  }
}

async function loadOrders() {
  document.getElementById('orders-table-container').innerHTML = '<div class="loader-center"><div class="spinner-lg"></div></div>';
  try {
    const data = await apiFetch(CONFIG.ORDER_SERVICE, '/api/v1/orders/user/demo-user');
    state.allOrders = (data.orders || []).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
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
            <td>${(o.items || []).reduce((sum, item) => sum + (item.quantity || 1), 0)} item(s)</td>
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
    { key: 'catalogue', port: CONFIG.CATALOGUE_SERVICE, path: isLocal ? '/health' : '/health/catalogue', name: 'Catalogue Service' },
    { key: 'order', port: CONFIG.ORDER_SERVICE, path: isLocal ? '/health' : '/health/order', name: 'Order Service' },
    { key: 'inventory', port: CONFIG.INVENTORY_SERVICE, path: isLocal ? '/health' : '/health/inventory', name: 'Inventory Service' },
    { key: 'payment', port: CONFIG.PAYMENT_SERVICE, path: isLocal ? '/health' : '/health/payment', name: 'Payment Service' },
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
      const res = await fetch(url(svc.port, svc.path));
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

// ── REAL-TIME EVENT STREAM (Server-Sent Events) ───────────────────────────────
// Connects to the order-service SSE endpoint after login.
// Receives live push notifications when order statuses change.
let sseConnection = null;
let sseReconnectTimer = null;

function connectSSE() {
  if (sseConnection) return; // Already connected

  const sseUrl = `${CONFIG.ORDER_SERVICE}/api/v1/events/stream`;
  console.log('[SSE] Connecting to real-time event stream:', sseUrl);

  sseConnection = new EventSource(sseUrl);

  sseConnection.onopen = () => {
    console.log('[SSE] Connected to real-time event stream');
    clearTimeout(sseReconnectTimer);
    // Show a small indicator in the UI
    const badge = document.getElementById('sse-status');
    if (badge) { badge.textContent = '● Live'; badge.style.color = '#22c55e'; }
  };

  sseConnection.onmessage = (evt) => {
    let data;
    try { data = JSON.parse(evt.data); } catch { return; }

    console.log('[SSE] Event received:', data);

    switch (data.type) {
      case 'ORDER_UPDATED':
        showToast(`🎉 Order ${data.orderId.substring(0, 8)}… status → ${data.status}`, 'success');
        // If the orders tab is open, refresh it live
        if (document.getElementById('tab-orders').classList.contains('active')) {
          loadOrders();
        }
        // Always refresh overview stats
        loadOverview();
        break;

      case 'STOCK_ALERT':
        showToast(`⚠️ Low stock alert: SKU ${data.sku} (${data.stock} remaining)`, 'warning');
        break;

      case 'connected':
        console.log('[SSE] Handshake confirmed by server');
        break;

      default:
        console.log('[SSE] Unknown event type:', data.type);
    }
  };

  sseConnection.onerror = () => {
    console.warn('[SSE] Connection lost — reconnecting in 5s...');
    const badge = document.getElementById('sse-status');
    if (badge) { badge.textContent = '● Reconnecting'; badge.style.color = '#f59e0b'; }
    sseConnection.close();
    sseConnection = null;
    // Reconnect with exponential back-off (simple version)
    sseReconnectTimer = setTimeout(connectSSE, 5000);
  };
}

function disconnectSSE() {
  if (sseConnection) {
    sseConnection.close();
    sseConnection = null;
    console.log('[SSE] Disconnected');
  }
  clearTimeout(sseReconnectTimer);
}

// Hook into login / logout lifecycle
const _origShowApp = showApp;
// Patch showApp to also start SSE
window.addEventListener('DOMContentLoaded', () => {
  // showApp is called after auth — connect SSE then
  const origShowApp = window.showApp || showApp;
});

// Start SSE after Firebase auth resolves
firebase.auth().onAuthStateChanged((user) => {
  if (user) {
    // Small delay to let the app fully initialise
    setTimeout(connectSSE, 500);
  } else {
    disconnectSSE();
  }
});


