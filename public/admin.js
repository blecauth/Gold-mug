// Lógica do ADMIN. Toda ação de adicionar/editar/remover produto
// chama a API (POST/PUT/DELETE /api/products), que é quem de fato
// lê e grava o db.json no servidor. O admin nunca toca no arquivo
// diretamente — assim como a loja, ele só fala com a API.

let products = [];
let categories = [];
let currentView = "overview";

async function loadAll() {
  [products, categories] = await Promise.all([
    fetch("/api/products").then((r) => r.json()),
    fetch("/api/categories").then((r) => r.json()),
  ]);
}

async function refreshProducts() {
  products = await fetch("/api/products").then((r) => r.json());
}

// ---------- Navegação da sidebar ----------

document.querySelectorAll(".admin-nav a").forEach((a) => {
  a.addEventListener("click", (e) => {
    e.preventDefault();
    document.querySelectorAll(".admin-nav a").forEach((el) => el.classList.remove("active"));
    a.classList.add("active");
    currentView = a.dataset.view;
    render();
  });
});

function render() {
  const main = document.getElementById("admin-main");
  if (currentView === "overview") main.innerHTML = renderOverview();
  if (currentView === "products") { main.innerHTML = renderProductsView(); bindProductsView(); }
  if (currentView === "categories") main.innerHTML = renderCategoriesView();
}

// ---------- Visão geral ----------

function renderOverview() {
  const totalStock = products.reduce((s, p) => s + (p.stock || 0), 0);
  const revenueEstimate = products.reduce((s, p) => s + (p.promo || p.price) * (p.reviews || 0) * 0.1, 0);
  return `
    <h1>Visão geral</h1>
    <div class="metrics">
      <div class="metric-card"><div class="label">Total de produtos</div><div class="value">${products.length}</div></div>
      <div class="metric-card"><div class="label">Itens em estoque</div><div class="value">${totalStock}</div></div>
      <div class="metric-card"><div class="label">Categorias</div><div class="value">${categories.length}</div></div>
      <div class="metric-card"><div class="label">Receita estimada</div><div class="value">${money(revenueEstimate)}</div></div>
    </div>
    <p style="font-size:13px;opacity:.6">Os dados de produtos vêm diretamente do <code>db.json</code>, lido pela API a cada carregamento. Edite algo em <strong>Produtos</strong> para ver o arquivo mudar no servidor.</p>
  `;
}

// ---------- Produtos (CRUD completo) ----------

function renderProductsView() {
  return `
    <div class="top-row">
      <h1 style="margin:0">Produtos</h1>
      <button class="btn btn-clay" id="new-product-btn">+ Novo Produto</button>
    </div>
    <input class="search-input" id="admin-search" placeholder="Buscar por nome..." style="margin-bottom:14px;width:260px" />
    <div class="admin-table-wrap">
      <table>
        <thead>
          <tr><th>Imagem</th><th>Nome</th><th>Categoria</th><th>Preço</th><th>Estoque</th><th>Status</th><th>Ações</th></tr>
        </thead>
        <tbody id="products-tbody"></tbody>
      </table>
    </div>
  `;
}

function bindProductsView() {
  renderProductsTable(products);
  document.getElementById("new-product-btn").addEventListener("click", () => openModal());
  document.getElementById("admin-search").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    renderProductsTable(products.filter((p) => p.name.toLowerCase().includes(q)));
  });
}

function renderProductsTable(list) {
  const tbody = document.getElementById("products-tbody");
  if (!tbody) return;
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-note">Nenhum produto encontrado.</td></tr>`;
    return;
  }
  tbody.innerHTML = list.map((p) => `
    <tr>
      <td>${productThumb(p, 32)}</td>
      <td>${p.name}</td>
      <td>${categoryName(categories, p.category)}</td>
      <td>${money(p.promo || p.price)}</td>
      <td>${p.stock}</td>
      <td><span class="badge ${p.status}">${p.status === "ativo" ? "Ativo" : "Inativo"}</span></td>
      <td>
        <button class="link-btn" onclick="openModal(${p.id})">Editar</button>
        <button class="link-btn" onclick="removeProduct(${p.id})">Remover</button>
      </td>
    </tr>
  `).join("");
}

// ---------- Modal (criar / editar) ----------

const modal = document.getElementById("product-modal");
const form = document.getElementById("product-form");

function fillCategorySelect() {
  document.getElementById("p-category").innerHTML = categories.map((c) => `<option value="${c.id}">${c.name}</option>`).join("");
}

function openModal(id) {
  fillCategorySelect();
  const editing = id != null;
  document.getElementById("modal-title").textContent = editing ? "Editar Produto" : "Novo Produto";
  const p = editing ? products.find((p) => p.id === id) : null;

  document.getElementById("p-id").value = editing ? p.id : "";
  document.getElementById("p-name").value = editing ? p.name : "";
  document.getElementById("p-category").value = editing ? p.category : categories[0]?.id;
  document.getElementById("p-color").value = editing ? p.color : "white";
  document.getElementById("p-price").value = editing ? p.price : "";
  document.getElementById("p-promo").value = editing && p.promo != null ? p.promo : "";
  document.getElementById("p-stock").value = editing ? p.stock : 0;
  document.getElementById("p-status").value = editing ? p.status : "ativo";
  document.getElementById("p-rating").value = editing ? p.rating : 5;
  document.getElementById("p-reviews").value = editing ? p.reviews : 0;
  document.getElementById("p-personalizable").checked = editing ? !!p.personalizable : true;

  document.getElementById("p-image-file").value = "";
  document.getElementById("p-image-url").value = editing && p.image ? p.image : "";
  document.getElementById("p-image-status").textContent = "";
  const preview = document.getElementById("p-image-preview");
  if (editing && p.image) {
    preview.src = p.image;
    preview.style.display = "block";
  } else {
    preview.style.display = "none";
  }

  modal.classList.add("open");
}

function closeModal() {
  modal.classList.remove("open");
}
document.getElementById("modal-cancel").addEventListener("click", closeModal);

// Ao escolher um arquivo, converte pra base64 e manda pra nossa API
// (/api/upload-image), que repassa pro imgbb e devolve a URL da foto.
document.getElementById("p-image-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  const statusEl = document.getElementById("p-image-status");
  const preview = document.getElementById("p-image-preview");
  if (!file) return;

  statusEl.textContent = "Enviando imagem...";
  try {
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    const resp = await fetch("/api/upload-image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64: base64 }),
    });
    const data = await resp.json();

    if (!resp.ok) {
      statusEl.textContent = "Falha no upload: " + (data.error || "erro desconhecido");
      return;
    }

    document.getElementById("p-image-url").value = data.url;
    preview.src = data.url;
    preview.style.display = "block";
    statusEl.textContent = "Imagem enviada ✓";
  } catch (err) {
    console.error(err);
    statusEl.textContent = "Falha ao enviar a imagem.";
  }
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("p-id").value;
  const payload = {
    name: document.getElementById("p-name").value,
    category: document.getElementById("p-category").value,
    color: document.getElementById("p-color").value,
    price: document.getElementById("p-price").value,
    promo: document.getElementById("p-promo").value,
    stock: document.getElementById("p-stock").value,
    status: document.getElementById("p-status").value,
    rating: document.getElementById("p-rating").value,
    reviews: document.getElementById("p-reviews").value,
    personalizable: document.getElementById("p-personalizable").checked,
    image: document.getElementById("p-image-url").value || null,
  };

  if (id) {
    await fetch(`/api/products/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } else {
    await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  }

  await refreshProducts();
  closeModal();
  render();
});

async function removeProduct(id) {
  if (!confirm("Remover este produto do db.json? Essa ação não pode ser desfeita.")) return;
  await fetch(`/api/products/${id}`, { method: "DELETE" });
  await refreshProducts();
  render();
}

// ---------- Categorias (somente leitura por enquanto) ----------

function renderCategoriesView() {
  return `
    <h1>Categorias</h1>
    <div class="admin-table-wrap">
      <table>
        <thead><tr><th>Nome</th><th>Produtos</th></tr></thead>
        <tbody>
          ${categories.map((c) => `
            <tr><td>${c.name}</td><td>${products.filter((p) => p.category === c.id).length}</td></tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

// ---------- Início ----------

document.getElementById("admin-logo").innerHTML = `${mugSVG("white", 26)} <span style="margin-left:6px;font-family:var(--font-display)">Painel Admin</span>`;

loadAll().then(render);
