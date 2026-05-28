require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const Anthropic = require('@anthropic-ai/sdk');
const multer = require('multer');
const sharp = require('sharp');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// ── CORS — permite el frontend en cualquier origen (ajusta en producción)
app.use(cors({
  origin: process.env.FRONTEND_URL || '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type']
}));
app.use(express.json({ limit: '10mb' }));

// ── Servir frontend estático desde /public
app.use(express.static(path.join(__dirname, 'public')));

// ── PostgreSQL
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

// ── Anthropic
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ── Multer — imagen en memoria
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB máx
});

// ────────────────────────────────────────────────────────
// INIT DB — crea tablas si no existen
// ────────────────────────────────────────────────────────
async function initDB() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS medicamentos (
        id          SERIAL PRIMARY KEY,
        device_id   TEXT NOT NULL,
        nombre      TEXT NOT NULL,
        generico    TEXT,
        concentracion TEXT,
        categoria   TEXT,
        uso         TEXT,
        caducidad   TEXT,
        receta      TEXT DEFAULT 'No',
        cantidad    INTEGER DEFAULT 1,
        notas       TEXT,
        foto_url    TEXT,
        creado_en   TIMESTAMP DEFAULT NOW(),
        actualizado_en TIMESTAMP DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_device_id ON medicamentos(device_id);
    `);
    console.log('✅ Base de datos lista');
  } finally {
    client.release();
  }
}

// ────────────────────────────────────────────────────────
// RUTA: Analizar foto con IA
// POST /api/analizar
// Body: multipart/form-data — campo "foto"
// ────────────────────────────────────────────────────────
app.post('/api/analizar', upload.single('foto'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No se recibió ninguna imagen' });
    }

    // Comprimir imagen a 1024px máx con sharp
    const buffer = await sharp(req.file.buffer)
      .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer();

    const base64 = buffer.toString('base64');

    const prompt = `Analiza esta fotografía de un medicamento. Responde ÚNICAMENTE con JSON válido, sin markdown ni backticks:
{"nombre":"nombre comercial del medicamento","generico":"principio activo","concentracion":"concentración ej 400mg","categoria":"una de: Analgésico / Antiinflamatorio|Antibiótico|Antihipertensivo|Antiácido / GI|Antihistamínico / Alérgico|Hormonales / Metabólico|Vitamina / Suplemento|Uso tópico|Sistema nervioso|Respiratorio|Otro","uso":"uso terapéutico principal en español máximo 80 caracteres","caducidad":"YYYY-MM si es visible en el empaque sino cadena vacía","receta":"Sí o No","notas":"observaciones relevantes o cadena vacía"}
Si no puedes identificar claramente el medicamento, devuelve todos los campos vacíos y notas="No identificado".`;

    const message = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 800,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: base64 } },
          { type: 'text', text: prompt }
        ]
      }]
    });

    const raw = message.content[0]?.text || '{}';
    let parsed;
    try {
      parsed = JSON.parse(raw.replace(/```json|```/g, '').trim());
    } catch {
      parsed = { notas: 'No identificado' };
    }

    res.json({ ok: true, datos: parsed });

  } catch (err) {
    console.error('Error al analizar:', err.message);
    res.status(500).json({ error: 'Error al analizar la imagen', detalle: err.message });
  }
});

// ────────────────────────────────────────────────────────
// RUTA: Obtener medicamentos del dispositivo
// GET /api/medicamentos/:deviceId
// ────────────────────────────────────────────────────────
app.get('/api/medicamentos/:deviceId', async (req, res) => {
  try {
    const { deviceId } = req.params;
    const result = await pool.query(
      'SELECT * FROM medicamentos WHERE device_id = $1 ORDER BY actualizado_en DESC',
      [deviceId]
    );
    res.json({ ok: true, medicamentos: result.rows });
  } catch (err) {
    console.error('Error al obtener:', err.message);
    res.status(500).json({ error: 'Error al obtener medicamentos' });
  }
});

// ────────────────────────────────────────────────────────
// RUTA: Guardar / actualizar medicamento
// POST /api/medicamentos
// ────────────────────────────────────────────────────────
app.post('/api/medicamentos', async (req, res) => {
  try {
    const { device_id, nombre, generico, concentracion, categoria, uso,
            caducidad, receta, cantidad, notas, foto_url } = req.body;

    if (!device_id || !nombre) {
      return res.status(400).json({ error: 'device_id y nombre son requeridos' });
    }

    const result = await pool.query(`
      INSERT INTO medicamentos
        (device_id, nombre, generico, concentracion, categoria, uso,
         caducidad, receta, cantidad, notas, foto_url, actualizado_en)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW())
      RETURNING *`,
      [device_id, nombre, generico || null, concentracion || null,
       categoria || null, uso || null, caducidad || null,
       receta || 'No', cantidad || 1, notas || null, foto_url || null]
    );

    res.json({ ok: true, medicamento: result.rows[0] });
  } catch (err) {
    console.error('Error al guardar:', err.message);
    res.status(500).json({ error: 'Error al guardar medicamento' });
  }
});

// ────────────────────────────────────────────────────────
// RUTA: Actualizar medicamento
// PUT /api/medicamentos/:id
// ────────────────────────────────────────────────────────
app.put('/api/medicamentos/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { device_id, nombre, generico, concentracion, categoria, uso,
            caducidad, receta, cantidad, notas, foto_url } = req.body;

    const result = await pool.query(`
      UPDATE medicamentos SET
        nombre=$1, generico=$2, concentracion=$3, categoria=$4, uso=$5,
        caducidad=$6, receta=$7, cantidad=$8, notas=$9, foto_url=$10,
        actualizado_en=NOW()
      WHERE id=$11 AND device_id=$12
      RETURNING *`,
      [nombre, generico || null, concentracion || null, categoria || null,
       uso || null, caducidad || null, receta || 'No', cantidad || 1,
       notas || null, foto_url || null, id, device_id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Medicamento no encontrado' });
    }
    res.json({ ok: true, medicamento: result.rows[0] });
  } catch (err) {
    console.error('Error al actualizar:', err.message);
    res.status(500).json({ error: 'Error al actualizar medicamento' });
  }
});

// ────────────────────────────────────────────────────────
// RUTA: Eliminar medicamento
// DELETE /api/medicamentos/:id
// ────────────────────────────────────────────────────────
app.delete('/api/medicamentos/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { device_id } = req.query;

    await pool.query(
      'DELETE FROM medicamentos WHERE id=$1 AND device_id=$2',
      [id, device_id]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Error al eliminar:', err.message);
    res.status(500).json({ error: 'Error al eliminar medicamento' });
  }
});

// ────────────────────────────────────────────────────────
// RUTA: Health check
// ────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ ok: true, version: '1.0.0', timestamp: new Date().toISOString() });
});

// SPA fallback — sirve index.html para cualquier ruta no-API
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ────────────────────────────────────────────────────────
// ARRANQUE
// ────────────────────────────────────────────────────────
initDB().then(() => {
  app.listen(PORT, () => {
    console.log(`🚀 Botiquín API corriendo en puerto ${PORT}`);
  });
}).catch(err => {
  console.error('❌ Error iniciando DB:', err);
  process.exit(1);
});
