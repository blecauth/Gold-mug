// Servidor simples (sem dependências externas) para o projeto Canecas Criativas.
// Sobe o site da loja, o painel admin e uma API que lê/grava db.json.
//
// Como rodar:
//   node server.js
// Depois abra:
//   Loja  -> http://localhost:3000/
//   Admin -> http://localhost:3000/admin

const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, "db.json");
const PUBLIC_DIR = path.join(__dirname, "public");

// Chave da API do imgbb (https://imgbb.com/) usada para hospedar as
// imagens dos produtos. Fica só aqui no servidor — o admin.js nunca
// vê essa chave, ele só chama /api/upload-image.
const IMGBB_API_KEY = "bb49178e11dff4322b7a699167535e57";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

// ---------- Camada de "banco de dados" (db.json) ----------
// Toda leitura/escrita passa por aqui. Isso é o mais próximo de um
// banco de dados real que dá pra ter sem um SGBD de verdade: um
// arquivo JSON no disco, lido e reescrito por completo a cada mudança.

function readDB() {
  const raw = fs.readFileSync(DB_PATH, "utf-8");
  return JSON.parse(raw);
}

function writeDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), "utf-8");
}

function sendJSON(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let chunks = "";
    req.on("data", (c) => (chunks += c));
    req.on("end", () => {
      if (!chunks) return resolve({});
      try {
        resolve(JSON.parse(chunks));
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

// ---------- Upload de imagem (imgbb) ----------
// O admin manda a imagem (base64) pra cá; é o servidor quem de fato
// chama o imgbb, usando a chave acima. Assim a chave nunca aparece
// no código que roda no navegador.

async function handleImageUpload(req, res) {
  let body;
  try {
    body = await readRequestBody(req);
  } catch {
    return sendJSON(res, 400, { error: "JSON inválido" });
  }
  if (!body.imageBase64) {
    return sendJSON(res, 400, { error: "Campo imageBase64 é obrigatório" });
  }

  try {
    const form = new FormData();
    form.append("key", IMGBB_API_KEY);
    form.append("image", body.imageBase64);

    const imgbbRes = await fetch("https://api.imgbb.com/1/upload", {
      method: "POST",
      body: form,
    });
    const data = await imgbbRes.json();

    if (!data.success) {
      return sendJSON(res, 502, { error: "Falha no upload para o imgbb", details: data });
    }
    return sendJSON(res, 200, { url: data.data.url });
  } catch (err) {
    console.error(err);
    return sendJSON(res, 502, { error: "Não foi possível contatar o imgbb" });
  }
}

// ---------- Rotas da API ----------

async function handleApi(req, res, pathname) {
  if (pathname === "/api/upload-image" && req.method === "POST") {
    return handleImageUpload(req, res);
  }

  const db = readDB();

  // /api/categories
  if (pathname === "/api/categories" && req.method === "GET") {
    return sendJSON(res, 200, db.categories);
  }

  // /api/products
  if (pathname === "/api/products" && req.method === "GET") {
    return sendJSON(res, 200, db.products);
  }

  if (pathname === "/api/products" && req.method === "POST") {
    let body;
    try {
      body = await readRequestBody(req);
    } catch {
      return sendJSON(res, 400, { error: "JSON inválido" });
    }
    if (!body.name || !body.category || body.price == null) {
      return sendJSON(res, 400, { error: "Campos obrigatórios: name, category, price" });
    }
    const newProduct = {
      id: db.nextId,
      name: body.name,
      category: body.category,
      price: Number(body.price),
      promo: body.promo != null && body.promo !== "" ? Number(body.promo) : null,
      rating: body.rating != null ? Number(body.rating) : 5,
      reviews: body.reviews != null ? Number(body.reviews) : 0,
      color: body.color || "white",
      stock: body.stock != null ? Number(body.stock) : 0,
      status: body.status || "ativo",
      personalizable: !!body.personalizable,
      image: body.image || null,
    };
    db.products.push(newProduct);
    db.nextId += 1;
    writeDB(db);
    return sendJSON(res, 201, newProduct);
  }

  // /api/products/:id
  const productMatch = pathname.match(/^\/api\/products\/(\d+)$/);
  if (productMatch) {
    const id = Number(productMatch[1]);
    const idx = db.products.findIndex((p) => p.id === id);

    if (req.method === "GET") {
      if (idx === -1) return sendJSON(res, 404, { error: "Produto não encontrado" });
      return sendJSON(res, 200, db.products[idx]);
    }

    if (req.method === "PUT") {
      if (idx === -1) return sendJSON(res, 404, { error: "Produto não encontrado" });
      let body;
      try {
        body = await readRequestBody(req);
      } catch {
        return sendJSON(res, 400, { error: "JSON inválido" });
      }
      const current = db.products[idx];
      db.products[idx] = {
        ...current,
        ...body,
        id: current.id, // id nunca muda
        price: body.price != null ? Number(body.price) : current.price,
        promo: body.promo != null && body.promo !== "" ? Number(body.promo) : (body.promo === "" ? null : current.promo),
        rating: body.rating != null ? Number(body.rating) : current.rating,
        reviews: body.reviews != null ? Number(body.reviews) : current.reviews,
        stock: body.stock != null ? Number(body.stock) : current.stock,
      };
      writeDB(db);
      return sendJSON(res, 200, db.products[idx]);
    }

    if (req.method === "DELETE") {
      if (idx === -1) return sendJSON(res, 404, { error: "Produto não encontrado" });
      const [removed] = db.products.splice(idx, 1);
      writeDB(db);
      return sendJSON(res, 200, removed);
    }
  }

  return sendJSON(res, 404, { error: "Rota da API não encontrada" });
}

// ---------- Arquivos estáticos ----------

function serveStatic(req, res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Não encontrado");
    }
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
}

// ---------- Servidor ----------

const server = http.createServer(async (req, res) => {
  const parsed = new URL(req.url, `http://${req.headers.host}`);
  const pathname = parsed.pathname;

  if (pathname.startsWith("/api/")) {
    try {
      return await handleApi(req, res, pathname);
    } catch (err) {
      console.error(err);
      return sendJSON(res, 500, { error: "Erro interno do servidor" });
    }
  }

  // Página da loja
  if (pathname === "/" || pathname === "/index.html") {
    return serveStatic(req, res, path.join(PUBLIC_DIR, "index.html"));
  }

  // Página do admin (separada da loja)
  if (pathname === "/admin" || pathname === "/admin/" || pathname === "/admin.html") {
    return serveStatic(req, res, path.join(PUBLIC_DIR, "admin.html"));
  }

  // Demais arquivos estáticos (css, js)
  const safePath = path.normalize(path.join(PUBLIC_DIR, pathname));
  if (!safePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end("Proibido");
  }
  return serveStatic(req, res, safePath);
});

server.listen(PORT, () => {
  console.log(`Loja rodando em  http://localhost:${PORT}/`);
  console.log(`Admin rodando em http://localhost:${PORT}/admin`);
});
