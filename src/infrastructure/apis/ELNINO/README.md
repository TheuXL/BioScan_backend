# ENSO (El Niño / La Niña) API Module

Módulo de monitoramento do **ENSO** (El Niño–Oscilação Sul). Sincroniza os índices oficiais do **NOAA Climate Prediction Center (CPC)** no MongoDB e classifica a fase atual (El Niño / Neutro / La Niña), a intensidade e a tendência.

A especificação completa (todas as fases, fontes e configuração) está em [ElNino.md](./ElNino.md). Este README cobre o que já está implementado (fase 1).

## 📋 Índice

- [Fonte de Dados](#-fonte-de-dados)
- [Estrutura do Módulo](#-estrutura-do-módulo)
- [Classificação](#-classificação)
- [Endpoints da API](#-endpoints-da-api)
- [Sincronização Automática](#-sincronização-automática)
- [Estrutura de Dados](#-estrutura-de-dados)
- [Testes](#-testes)

## 📊 Fonte de Dados

Todos os arquivos são públicos (dado do governo dos EUA, uso comercial permitido), sem autenticação.

| Índice | URL | Formato | Atualização |
|--------|-----|---------|-------------|
| RONI (principal) | `https://www.cpc.ncep.noaa.gov/data/indices/RONI.ascii.txt` | `SEAS YR ANOM` | Mensal |
| ONI | `https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt` | `SEAS YR TOTAL ANOM` | Mensal |
| Niño 1+2, 3, 3.4, 4 semanal | `https://www.cpc.ncep.noaa.gov/data/indices/wksst9120.for` | `DDMMMYYYY` + 4 pares `SST SSTA` | Semanal (segunda-feira) |

### Parsing

- Os arquivos têm colunas de largura fixa e valores podem colar no anterior (`25.8-0.4`). Os números são extraídos com `/-?\d+\.\d+/g`, nunca com `split` por espaço.
- Valores com módulo ≥ 99 (`-99.9`, `-999.9`) são tratados como ausentes e não são gravados.
- Trimestres usam o **mês central** como data (`DJF 1950` → `1950-01-01`, `SON 2026` → `2026-10-01`).
- Séries semanais usam a data da semana (`09DEC2026` → `2026-12-09`); `value` é a anomalia e `total` a temperatura absoluta.

## 📁 Estrutura do Módulo

```
ELNINO/
├── ElNino.md               # Especificação completa (todas as fases)
├── ElNinoTypes.ts          # Enums, URLs, limiares, SYNC_CONFIG, COLLECTION
├── ElNinoModels.ts         # Modelo MongoDB enso_index_series
├── ElNinoService.ts        # Download, parsing, sincronização e classificação
├── ElNinoController.ts     # Controllers HTTP
├── ElNinoRoutes.ts         # Definição de rotas
├── ElNinoMiddleware.ts     # Validação de índices e datas
└── README.md               # Esta documentação
```

Montado em `src/index.js` **depois** do `mongoose.connect` (módulo sync + Mongo), em `/api/enso`, e exposto no `/health` como `enso`.

## 🧭 Classificação

| Item | Regra |
|------|-------|
| Fase | Último RONI: `≥ +0,5` El Niño, `≤ −0,5` La Niña, senão Neutro |
| Episódio | Trimestres consecutivos do RONI do mesmo lado do limiar (até o atual) |
| Estabelecido | Episódio com ≥ 5 trimestres consecutivos |
| Intensidade (pico do episódio) | Fraco 0,5–0,9 · Moderado 1,0–1,4 · Forte 1,5–1,9 · Muito forte ≥ 2,0 |
| Tendência | Niño 3.4 semanal mais recente × média das 4 semanas anteriores (±0,2) |

## 🛣️ Endpoints da API

### GET /api/enso

Estado atual. Retorna `503` enquanto a primeira sincronização não terminar.

```json
{
  "phase": "el_nino",
  "intensity": "very_strong",
  "established": true,
  "trend": "rising",
  "primaryIndex": "roni",
  "episode": {
    "start": { "date": "2026-06-01T00:00:00.000Z", "label": "MJJ 2026", "value": 0.97 },
    "seasons": 5,
    "peak": { "date": "2026-10-01T00:00:00.000Z", "label": "SON 2026", "value": 2.15 }
  },
  "latest": {
    "roni": { "date": "2026-10-01T00:00:00.000Z", "label": "SON 2026", "value": 2.15 },
    "oni": { "date": "2026-10-01T00:00:00.000Z", "label": "SON 2026", "value": 2.73, "total": 29.44 },
    "nino34Weekly": { "date": "2026-12-09T00:00:00.000Z", "label": "09DEC2026", "value": 3.6, "total": 30.2 }
  },
  "source": "NOAA CPC",
  "sourceUrl": "https://www.cpc.ncep.noaa.gov/data/indices/RONI.ascii.txt",
  "updatedAt": "2026-12-20T20:15:31.831Z"
}
```

### GET /api/enso/indices

| Query | Descrição |
|-------|-----------|
| `names` | Lista separada por vírgula (padrão `roni,oni,nino34_weekly`). Válidos: `roni`, `oni`, `nino12_weekly`, `nino3_weekly`, `nino34_weekly`, `nino4_weekly` |
| `from`, `to` | Intervalo `YYYY-MM-DD` (opcionais) |

Resposta: `{ count, series: [{ index, frequency, source, sourceUrl, count, points: [{ date, label, value, total? }] }] }`. Erros: `400` para nome ou data inválidos.

### GET /api/enso/indices/:name

Uma série completa (aceita `from` / `to`). `404` se o índice não existir.

### GET /api/enso/sync-status

`{ isRunning, isSyncing, lastSyncTime, lastError, interval }`.

### POST /api/enso/sync

Executa a sincronização sob demanda. Retorna `{ message, upserted, modified, sources: [{ file, state, records, error? }] }`, com `state` = `updated` | `unchanged` | `failed`. `409` se já houver uma sincronização em andamento.

## ⏰ Sincronização Automática

- Cron `30 15 * * *` (UTC, diário) + execução imediata ao iniciar o serviço.
- Os três arquivos são baixados em paralelo; um hash SHA-1 em memória pula o parsing quando o arquivo não mudou.
- Gravação idempotente com `bulkWrite` + `upsert` pela chave única `{ index, date }`.
- Falha em um arquivo não interrompe os outros; o erro fica em `lastError`.

## 🗄️ Estrutura de Dados

Coleção `enso_index_series` (~11 mil documentos):

| Campo | Tipo | Exemplo |
|-------|------|---------|
| `index` | string | `roni` |
| `frequency` | `seasonal` \| `weekly` | `seasonal` |
| `date` | Date | `2026-10-01` |
| `label` | string | `SON 2026` |
| `value` | number | `2.15` |
| `total` | number (opcional) | `29.44` |
| `source` | string | `NOAA CPC` |
| `sourceUrl` | string | URL do arquivo |

Índice único: `{ index: 1, date: 1 }`.

## 🧪 Testes

`src/__tests__/ElNino/ElNino.test.js` — integração real (NOAA CPC + MongoDB), sem mocks:

```bash
npx jest src/__tests__/ElNino
```
