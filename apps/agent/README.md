# Agente de NetPulse

Una sonda: mide los servicios del catálogo desde donde la instales y manda los
resultados al servidor. Solo hace conexiones salientes, así que no hay que abrir
puertos ni tocar el router. Cómo encaja en el resto está en el
[README principal](../../README.md#las-sondas-medir-desde-varios-sitios).

## 1. Dar de alta la sonda

Hace falta el `SEED_SECRET` del servidor. La respuesta trae el token, que **solo
se enseña esta vez**.

El nombre y la ubicación salen en la web pública: pon una ciudad, no una
dirección.

En PowerShell:

```powershell
$secreto = Read-Host "SEED_SECRET"
$cuerpo = [Text.Encoding]::UTF8.GetBytes('{"name":"Casa","location":"Madrid"}')
Invoke-RestMethod -Method Post -Uri "https://netpulse-api-3fvg.onrender.com/admin/probes" `
  -Headers @{ Authorization = "Bearer $secreto" } `
  -ContentType "application/json" -Body $cuerpo
```

En Linux o macOS:

```bash
read -rs SECRETO
curl -X POST https://netpulse-api-3fvg.onrender.com/admin/probes \
  -H "Authorization: Bearer $SECRETO" -H "Content-Type: application/json" \
  -d '{"name":"Casa","location":"Madrid"}'
```

Si el servidor estaba dormido, la primera petición tarda alrededor de un minuto.

## 2. Arrancarlo

### Con Docker

Es lo recomendable para dejarlo siempre encendido: se reinicia solo.

```bash
git clone https://github.com/pablo-redondo/netpulse.git
cd netpulse/apps/agent
cp .env.example .env      # y pega el token dentro
docker compose up -d --build
docker compose logs -f
```

### Sin Docker

Con Node 20 o superior y pnpm, desde la raíz del repo:

```powershell
pnpm install
pnpm --filter @netpulse/agent build
cd apps/agent
$env:NETPULSE_URL = "https://netpulse-api-3fvg.onrender.com"
$env:NETPULSE_TOKEN = "np_..."
node dist/agent.js
```

`dist/agent.js` es un único fichero sin dependencias: se puede copiar a otra
máquina que tenga Node y ya está.

## Qué se ve en los registros

```
21 de 21 responden, 3 rondas por entregar
```

Que haya rondas por entregar es normal: si no hay novedades, las acumula y las
envía a la hora en punto. Si algo cae o se recupera, avisa al momento.

## Variables

| Variable | Por defecto | Para qué |
|---|---|---|
| `NETPULSE_URL` | — | La API. Tiene que ser `https://`, porque el token viaja en cada petición |
| `NETPULSE_TOKEN` | — | El de la sonda |
| `NETPULSE_DATA_DIR` | `./data` | Dónde guarda lo que aún no ha entregado |

## Retirar una sonda

El `id` sale en `GET /probes`.

```bash
curl -X DELETE https://netpulse-api-3fvg.onrender.com/admin/probes/<id> \
  -H "Authorization: Bearer $SECRETO"
```

Su histórico se conserva. Darla de alta otra vez con el mismo nombre la reactiva
con un token nuevo.
