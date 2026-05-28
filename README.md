# 💊 Mi Botiquín — App web con IA

App web para catalogar medicamentos del hogar usando fotografías e inteligencia artificial.

---

## 🚀 Despliegue en Railway (paso a paso)

### 1. Subir el código a GitHub

```bash
# En la carpeta del proyecto
git init
git add .
git commit -m "Botiquín inicial"
# Crea un repo en github.com y sigue sus instrucciones para conectarlo
git remote add origin https://github.com/TU_USUARIO/botiquin-app.git
git push -u origin main
```

### 2. Crear el proyecto en Railway

1. Ve a **railway.app** → New Project → Deploy from GitHub repo
2. Selecciona el repo `botiquin-app`
3. Railway detectará automáticamente que es Node.js

### 3. Agregar PostgreSQL

1. En tu proyecto Railway → **+ New** → **Database** → **PostgreSQL**
2. Railway crea la base de datos y agrega `DATABASE_URL` automáticamente

### 4. Agregar variables de entorno

En tu servicio Node.js → **Variables** → agrega:

| Variable | Valor |
|---|---|
| `ANTHROPIC_API_KEY` | Tu API key de console.anthropic.com |
| `NODE_ENV` | `production` |
| `FRONTEND_URL` | `*` (o tu dominio cuando lo tengas) |

> `DATABASE_URL` ya la agrega Railway automáticamente al crear PostgreSQL.

### 5. Deploy

Railway despliega automáticamente al hacer push a `main`.
Al terminar te da una URL tipo: `https://botiquin-app-production.up.railway.app`

---

## 📁 Estructura del proyecto

```
botiquin-app/
├── server.js          # API Express principal
├── package.json
├── nixpacks.toml      # Config de build para Railway
├── .env.example       # Plantilla de variables de entorno
└── public/
    ├── index.html     # Frontend (PWA)
    └── manifest.json  # Config PWA para instalar en móvil
```

---

## 🔌 Endpoints de la API

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/analizar` | Analiza foto con IA, devuelve datos del medicamento |
| GET | `/api/medicamentos/:deviceId` | Lista los medicamentos del dispositivo |
| POST | `/api/medicamentos` | Guarda un medicamento nuevo |
| PUT | `/api/medicamentos/:id` | Actualiza un medicamento |
| DELETE | `/api/medicamentos/:id` | Elimina un medicamento |
| GET | `/api/health` | Health check del servidor |

---

## 💰 Costo estimado

- **Railway:** ~$1-3/mes para una app con poco tráfico
- **Anthropic API:** ~$0.005 por análisis de foto (medio centavo)
  - 100 análisis/día = ~$15/mes
  - 10 análisis/día = ~$1.50/mes

---

## 📱 Instalar como app en el celular

1. Abre la URL en Safari (iOS) o Chrome (Android)
2. iOS: toca **Compartir → Agregar a pantalla de inicio**
3. Android: toca **Menú → Instalar app**

---

## 🔧 Desarrollo local

```bash
npm install
cp .env.example .env
# Edita .env con tus credenciales
npm run dev
# Abre http://localhost:3000
```
