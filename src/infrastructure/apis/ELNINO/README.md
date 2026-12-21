# ENSO (El Niño / La Niña) API Module

Módulo de monitoramento do **ENSO** (El Niño–Oscilação Sul). Sincroniza os índices oficiais do **NOAA Climate Prediction Center (CPC)** e do **NOAA Physical Sciences Laboratory (PSL)** no MongoDB, classifica a fase atual (El Niño / Neutro / La Niña), a intensidade e a tendência, e guarda a **previsão oficial do CPC** (status de alerta, synopsis e probabilidades).

A especificação completa (todas as fases, fontes e configuração) está em [ElNino.md](./ElNino.md). Este README cobre o que já está implementado (fases 1 e 2).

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

### Índices

| Índice | URL | Formato | Atualização |
|--------|-----|---------|-------------|
| RONI (principal) | `https://www.cpc.ncep.noaa.gov/data/indices/RONI.ascii.txt` | `SEAS YR ANOM` | Mensal |
| ONI | `https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt` | `SEAS YR TOTAL ANOM` | Mensal |
| Niño 1+2, 3, 3.4, 4 semanal | `https://www.cpc.ncep.noaa.gov/data/indices/wksst9120.for` | `DDMMMYYYY` + 4 pares `SST SSTA` | Semanal (segunda-feira) |
| MEI.v2 | `https://psl.noaa.gov/enso/mei/data/meiv2.data` | `YYYY` + 12 bimestres (`DJ` … `ND`) | Mensal (~dia 10) |
| SOI | `https://www.cpc.ncep.noaa.gov/data/indices/soi` | Bloco `STANDARDIZED DATA` | Mensal |
| SOI equatorial | `https://www.cpc.ncep.noaa.gov/data/indices/reqsoi.for` | Tabela única | Mensal |
| Alísios 850 hPa (central, leste, oeste) | `.../cpac850`, `.../epac850`, `.../wpac850` | Bloco `STANDARDIZED DATA` | Mensal |
| OLR 160°E–160°W | `.../olr` | Bloco `STANDARDIZED DATA` | Mensal |
| Vento zonal 200 hPa | `.../zwnd200` | Bloco `STANDARDIZED DATA` | Mensal |

### Previsão oficial

| Conteúdo | URL | Atualização |
|----------|-----|-------------|
| ENSO Diagnostic Discussion (status de alerta, synopsis, texto, próxima emissão) | `https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/ensodisc.shtml` | Mensal (2ª quinta-feira) |
| Probabilidades oficiais (9 trimestres) | `https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/roni/probabilities/` | Mensal |
| Plume de modelos do IRI | `https://iri.columbia.edu/our-expertise/climate/forecasts/enso/current/` | Apenas link |

### Parsing

- Os arquivos têm colunas de largura fixa e valores podem colar no anterior (`25.8-0.4`, `2027-999.9`). Os números são extraídos com `/-?\d+\.\d+/g`, nunca com `split` por espaço.
- Valores com módulo ≥ 99 (`-99.9`, `-999.9`, `-999.00`) são tratados como ausentes e não são gravados.
- Trimestres usam o **mês central** como data (`DJF 1950` → `1950-01-01`, `SON 2026` → `2026-10-01`).
- Bimestres do MEI usam o **2º mês** (`DJ 1979` → `1979-01-01`, `ON 2026` → `2026-11-01`).
- Índices atmosféricos gravam o **valor padronizado** (bloco `STANDARDIZED DATA`), comparável entre índices.
- Séries semanais usam a data da semana (`09DEC2026` → `2026-12-09`); `value` é a anomalia e `total` a temperatura absoluta.
- O HTML do CPC é lido por regex (sem dependência nova). Se o layout mudar, o último snapshot válido é mantido e o erro fica em `tasks.outlook.lastError`.

## 📁 Estrutura do Módulo

```
ELNINO/
├── ElNino.md               # Especificação completa (todas as fases)
├── ElNinoTypes.ts          # Enums, URLs, limiares, SYNC_CONFIG, COLLECTION
├── ElNinoModels.ts         # Modelos MongoDB enso_index_series e enso_outlook
├── ElNinoService.ts        # Download, parsing, sincronização, classificação e episódios
├── ElNinoController.ts     # Controllers HTTP
├── ElNinoRoutes.ts         # Definição de rotas
├── ElNinoMiddleware.ts     # Validação de índices, datas, limite e tarefa
└── README.md               # Esta documentação
```

Montado em `src/index.js` **depois** do `mongoose.connect` (módulo sync + Mongo), em `/api/enso`, e exposto no `/health` como `enso`.

## 🧭 Classificação

| Item | Regra |
|------|-------|
| Fase | Último RONI: `≥ +0,5` El Niño, `≤ −0,5` La Niña, senão Neutro |
| Episódio | Trimestres consecutivos do RONI do mesmo lado do limiar |
| Estabelecido | Episódio com ≥ 5 trimestres consecutivos |
| Intensidade (pico do episódio) | Fraco 0,5–0,9 · Moderado 1,0–1,4 · Forte 1,5–1,9 · Muito forte ≥ 2,0 |
| Tendência | Niño 3.4 semanal mais recente × média das 4 semanas anteriores (±0,2) |
| Concordância | ONI, MEI, Niño 3.4 semanal e SOI (sinal invertido) classificados com o mesmo limiar de ±0,5 |
| Status oficial | `ENSO Alert System Status` da última discussion, normalizado (`el_nino_advisory`, `la_nina_watch`, `not_active`, ...) |

## 🛣️ Endpoints da API

### GET /api/enso

Estado atual. Retorna `503` enquanto a primeira sincronização não terminar.

```json
{
  "phase": "el_nino",
  "intensity": "very_strong",
  "established": true,
  "trend": "rising",
  "agreement": {
    "agreeing": 4,
    "total": 4,
    "votes": [
      { "index": "oni", "value": 2.73, "phase": "el_nino", "agrees": true },
      { "index": "mei", "value": 2.63, "phase": "el_nino", "agrees": true },
      { "index": "nino34_weekly", "value": 3.6, "phase": "el_nino", "agrees": true },
      { "index": "soi", "value": -1.1, "phase": "el_nino", "agrees": true }
    ]
  },
  "officialStatus": "el_nino_advisory",
  "nextOutlookAt": "2027-01-14T00:00:00.000Z",
  "primaryIndex": "roni",
  "episode": {
    "phase": "el_nino",
    "start": { "date": "2026-06-01T00:00:00.000Z", "label": "MJJ 2026", "value": 0.97 },
    "end": { "date": "2026-10-01T00:00:00.000Z", "label": "SON 2026", "value": 2.15 },
    "seasons": 5,
    "peak": { "date": "2026-10-01T00:00:00.000Z", "label": "SON 2026", "value": 2.15 },
    "intensity": "very_strong",
    "established": true,
    "ongoing": true
  },
  "latest": {
    "roni": { "date": "2026-10-01T00:00:00.000Z", "label": "SON 2026", "value": 2.15 },
    "oni": { "date": "2026-10-01T00:00:00.000Z", "label": "SON 2026", "value": 2.73, "total": 29.44 },
    "nino34Weekly": { "date": "2026-12-09T00:00:00.000Z", "label": "09DEC2026", "value": 3.6, "total": 30.2 },
    "mei": { "date": "2026-11-01T00:00:00.000Z", "label": "ON 2026", "value": 2.63 },
    "soi": { "date": "2026-11-01T00:00:00.000Z", "label": "NOV 2026", "value": -1.1 }
  },
  "source": "NOAA CPC",
  "sourceUrl": "https://www.cpc.ncep.noaa.gov/data/indices/RONI.ascii.txt",
  "updatedAt": "2026-12-20T20:15:31.831Z"
}
```

### GET /api/enso/indices

| Query | Descrição |
|-------|-----------|
| `names` | Lista separada por vírgula (padrão `roni,oni,nino34_weekly`). Válidos: `roni`, `oni`, `nino12_weekly`, `nino3_weekly`, `nino34_weekly`, `nino4_weekly`, `mei`, `soi`, `soi_eq`, `trade_cpac`, `trade_epac`, `trade_wpac`, `olr`, `u200` |
| `from`, `to` | Intervalo `YYYY-MM-DD` (opcionais) |

Resposta: `{ count, series: [{ index, frequency, source, sourceUrl, count, points: [{ date, label, value, total? }] }] }`. `frequency` = `seasonal` | `bimonthly` | `monthly` | `weekly`. Erros: `400` para nome ou data inválidos.

### GET /api/enso/indices/:name

Uma série completa (aceita `from` / `to`). `404` se o índice não existir.

### GET /api/enso/episodes

Episódios históricos do RONI (estabelecidos ou em curso), do mais recente para o mais antigo. Query `limit` (1–100, padrão 30).

```json
{
  "count": 1,
  "episodes": [
    {
      "phase": "el_nino",
      "start": { "date": "1997-05-01T00:00:00.000Z", "label": "AMJ 1997", "value": 0.83 },
      "end": { "date": "1998-04-01T00:00:00.000Z", "label": "MAM 1998", "value": 0.81 },
      "seasons": 12,
      "peak": { "date": "1997-12-01T00:00:00.000Z", "label": "NDJ 1997", "value": 2.28 },
      "intensity": "very_strong",
      "established": true,
      "ongoing": false
    }
  ]
}
```

### GET /api/enso/forecast

Último snapshot da previsão oficial. Retorna `503` enquanto a primeira sincronização não terminar.

```json
{
  "issuedAt": "2026-12-10T00:00:00.000Z",
  "alertStatus": "El Niño Advisory",
  "officialStatus": "el_nino_advisory",
  "synopsis": "A strong-to-very strong El Niño is likely through January-March 2027 (remaining greater than an 81% chance), before weakening through the Northern Hemisphere spring.",
  "discussionText": "During November, El Niño continued to strengthen ...",
  "nextIssue": "2027-01-14T00:00:00.000Z",
  "probabilitiesIssuedAt": "2026-12-01T00:00:00.000Z",
  "probabilities": [
    { "season": "NDJ", "date": "2026-12-01T00:00:00.000Z", "laNina": 0, "neutral": 0, "elNino": 100 },
    { "season": "JAS", "date": "2027-08-01T00:00:00.000Z", "laNina": 51, "neutral": 44, "elNino": 5 }
  ],
  "sources": [
    { "name": "CPC ENSO Diagnostic Discussion", "url": "https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/ensodisc.shtml" },
    { "name": "CPC ENSO Probabilities", "url": "https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/roni/probabilities/" }
  ],
  "iriUrl": "https://iri.columbia.edu/our-expertise/climate/forecasts/enso/current/",
  "updatedAt": "2026-12-20T20:47:03.758Z"
}
```

`date` de cada probabilidade é o mês central do trimestre.

### GET /api/enso/sync-status

`{ isRunning, tasks: { indices: { isSyncing, lastSyncTime, lastError, interval }, outlook: { ... } } }`.

### POST /api/enso/sync

Executa uma tarefa sob demanda. Query `task` = `indices` (padrão) | `outlook`.

- `indices`: `{ message, task, upserted, modified, sources: [{ file, state, records, error? }] }`, com `state` = `updated` | `unchanged` | `failed`.
- `outlook`: `{ message, task, issuedAt, probabilities }`.

`400` para tarefa inválida; `409` se a mesma tarefa já estiver em andamento.

## ⏰ Sincronização Automática

| Tarefa | Cron (UTC) | Fontes |
|--------|-----------|--------|
| `indices` | `30 15 * * *` (diário) | Todos os arquivos de índices (11 downloads em paralelo) |
| `outlook` | `0 16 * * 4` (quinta-feira) | Discussion + probabilidades do CPC |

- Cada tarefa roda uma vez ao iniciar o serviço e tem trava própria (`isSyncing`).
- Índices: um hash SHA-1 em memória pula o parsing quando o arquivo não mudou; gravação idempotente com `bulkWrite` + `upsert` pela chave única `{ index, date }`. Falha em um arquivo não interrompe os outros; o erro fica em `tasks.indices.lastError`.
- Outlook: `upsert` pela chave única `issuedAt` (um documento por emissão, mantendo o histórico).

## 🗄️ Estrutura de Dados

Coleção `enso_index_series` (~16 mil documentos):

| Campo | Tipo | Exemplo |
|-------|------|---------|
| `index` | string | `roni` |
| `frequency` | `seasonal` \| `bimonthly` \| `monthly` \| `weekly` | `seasonal` |
| `date` | Date | `2026-10-01` |
| `label` | string | `SON 2026` |
| `value` | number | `2.15` |
| `total` | number (opcional) | `29.44` |
| `source` | string | `NOAA CPC` / `NOAA PSL` |
| `sourceUrl` | string | URL do arquivo |

Índice único: `{ index: 1, date: 1 }`.

Coleção `enso_outlook` (1 documento por emissão):

| Campo | Tipo |
|-------|------|
| `issuedAt` | Date (único) |
| `alertStatus` | string |
| `synopsis` | string |
| `discussionText` | string |
| `nextIssue` | Date \| null |
| `probabilitiesIssuedAt` | Date |
| `probabilities` | `[{ season, date, laNina, neutral, elNino }]` |
| `sources` | `[{ name, url }]` |

## 🧪 Testes

`src/__tests__/ElNino/ElNino.test.js` — integração real (NOAA CPC / PSL + MongoDB), sem mocks:

```bash
npx jest src/__tests__/ElNino
```
