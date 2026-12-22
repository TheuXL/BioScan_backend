# El Niño / ENSO — especificação completa de implementação

Documento de produto e engenharia da pasta `ELNINO/`.

Objetivo: **ingerir os índices oficiais do ENSO**, **classificar a fase atual** (El Niño / Neutro / La Niña), **mostrar a previsão oficial** e **ligar isso ao que costuma acontecer no Brasil** (seca no Norte, chuva extrema no Sul, fogo, fumaça), usando alertas e camadas que o BioScan já possui — antes que o impacto apareça só no noticiário.

> Este arquivo é a especificação. Nenhum código foi implementado ainda.
> Todas as fontes listadas aqui foram **acessadas e validadas em 20/12/2026** (URL, formato, autenticação e último valor publicado).

---

## 0. Decisões tomadas

| Tema | Decisão |
|------|---------|
| Onde fica a tela | Novo **domínio na TopBar** (`activeDomain: 'enso'`), ao lado de Fogo / Oceano / Clima / Florestas. Sem router novo. |
| Persistência | **MongoDB + sincronização por cron** (`node-cron`), no mesmo padrão de `NasaGistemp` / `NasaSeaLevel`. |
| Chamadas externas | **Só o backend chama as APIs externas, por agendamento.** As rotas `/api/enso/*` leem apenas do MongoDB; o acesso de um usuário nunca dispara requisição a uma fonte externa. APIs com cota diária têm orçamento abaixo do limite (seção 4.12). |
| Índice principal | **RONI** (Relative ONI) — monitor oficial atual do CPC/NOAA. ONI clássico fica como série complementar e histórica. |
| Previsão | **Tabela oficial de probabilidades do CPC** (verificada com RONI). IRI fica apenas como link/texto (não tem dado estruturado). |
| Alertas Brasil | **INMET** (`apiprevmet3`), JSON público. CEMADEN apenas como link (sem API pública). |
| Previsão regional Brasil | **Open-Meteo Seasonal** (`monthly=precipitation_anomaly,temperature_2m_anomaly`) — anomalia mensal pronta, até 6 meses. |
| Visual oceânico | **NASA GIBS** — tiles de anomalia de SST (GHRSST MUR) via `UrlTemplateImageryProvider`, já usado no globo. |
| Uso | **Não comercial**: sem anúncios e sem assinatura. Fontes usadas nos planos gratuitos, dentro dos limites e com atribuição (ver seção 0.2). |
| Escopo | Implementação **completa** em fases (seção 11); este documento cobre todas as fases, não só a primeira. |
| Branches | Uma branch por fase, a partir de `main`, com o mesmo nome no backend e no frontend: `ElNino-01`, `ElNino-02`, ... |

### 0.1 De onde vêm os dados

| Dado | Origem | Chave? | Atualização |
|------|--------|--------|-------------|
| Índice principal (RONI) e ONI | Arquivos de texto do CPC/NOAA | Não | Mensal |
| Temperatura do mar semanal nas regiões Niño | CPC/NOAA | Não | Toda segunda |
| SOI, ventos alísios, radiação de onda longa (OLR), MEI | CPC e PSL/NOAA | Não | Mensal |
| Texto oficial e status de alerta | Discussão mensal do CPC (página HTML) | Não | 2ª quinta do mês; próxima em 14/01/2027 |
| Probabilidades oficiais para 9 trimestres | Tabela HTML do CPC | Não | Mensal |
| Previsão de chuva e temperatura por região do Brasil | Open-Meteo, previsão sazonal | Não (API gratuita, uso não comercial) | Diária |
| Avisos meteorológicos | INMET, JSON público | Não | Contínua, com falhas intermitentes |
| Anomalia da temperatura do mar no globo | Tiles do NASA GIBS, direto no navegador | Não | Diária |
| Focos de calor, eventos naturais, temperatura global | Módulos do BioScan que já existem | Só `MAP_KEY`, que já existe | — |
| Notícias | GNews (plano gratuito) ou RSS de órgãos oficiais | `GNEWS_API_KEY` (conta gratuita) para o GNews | A cada 6 h |

### 0.2 Uso não comercial — impacto nas fontes

O BioScan não tem anúncios nem assinatura, o que se enquadra como uso não comercial nos termos do Open-Meteo e do GNews. Se isso mudar, o Open-Meteo e o GNews passam a exigir plano pago.

| Fonte | Uso não comercial | O que muda |
|-------|-------------------|------------|
| NOAA CPC / PSL | Permitido (dado público do governo dos EUA) | Nada; citar a fonte |
| NASA GIBS / FIRMS / EONET | Permitido (dados abertos da NASA) | Nada; citar a fonte |
| INMET | Permitido (dado público brasileiro) | Nada; citar a fonte |
| Open-Meteo | Permitido na API gratuita: até 10 mil chamadas/dia, 5 mil/hora e 600/minuto | Host `seasonal-api.open-meteo.com`, sem chave. Atribuição obrigatória (CC BY 4.0): "Dados: Open-Meteo". Uso comercial exigiria o plano Professional (a previsão sazonal não está no Standard) |
| Google News RSS | **Não permitido** (termos de uso pessoal) | Fora do plano |
| GNews | Permitido no plano gratuito: 100 requisições/dia, até 10 artigos por requisição, atraso de 12 h | `GNEWS_API_KEY` de conta gratuita (fase 4). Uso comercial exigiria o plano Essential |

---

## 1. Ideia em uma frase

O El Niño não "aparece de surpresa": o Pacífico equatorial aquece, os ventos alísios enfraquecem e, **meses depois**, o Brasil sente seca no Norte/Nordeste, chuva extrema no Sul e calor no Centro.
O BioScan junta **índices científicos + previsão oficial + previsão sazonal regional + alertas brasileiros + camadas já existentes**, para o usuário ler: *"estamos (ou vamos entrar) num El Niño — e isto é o que as instituições e a história indicam que vem a seguir."*

| Inspiração | Lição para o produto |
|------------|----------------------|
| Manual do Mundo | Explicar a física de forma humana (alísios, água quente, La Niña = inverso). |
| Documentário científico | Mostrar **escala** (1982-83, 1997-98, 2015-16, 2023-24) e a ligação com a temperatura global. |
| "Por que o Brasil é assim?" | Ligar o padrão climático ao **impacto real** (Amazônia seca, enchentes no RS/SC, fogo, fumaça) e aos **alertas que já existem** (INMET, CEMADEN). |

---

## 2. O padrão ENSO (o que vamos "ler")

**ENSO** = El Niño–Oscilação Sul: acoplamento **oceano + atmosfera** no Pacífico equatorial.

| Situação | Oceano | Atmosfera | Sinal nos índices |
|----------|--------|-----------|-------------------|
| Neutro | Água quente a oeste, ressurgência fria no Peru | Alísios normais | Niño 3.4 entre −0,5 e +0,5 °C |
| **El Niño** | Água quente desloca-se para leste | Alísios enfraquecem, convecção vai para o centro/leste | Niño 3.4 / RONI ≥ +0,5; SOI negativo; OLR negativo no Pacífico central |
| **La Niña** | Água fria reforçada a leste | Alísios mais fortes | Niño 3.4 / RONI ≤ −0,5; SOI positivo |

### 2.1 Classificação (regra oficial NOAA)

- **Limiar de fase:** RONI (ou ONI) ≥ **+0,5 °C** → condição de El Niño; ≤ **−0,5 °C** → La Niña.
- **Episódio estabelecido:** limiar mantido por **5 trimestres móveis consecutivos**.
- **Intensidade** (pelo pico do episódio):

| Intensidade | Faixa do índice |
|-------------|-----------------|
| Fraco | 0,5 a 0,9 |
| Moderado | 1,0 a 1,4 |
| Forte | 1,5 a 1,9 |
| Muito forte | ≥ 2,0 |

- **Status oficial de alerta do CPC** (ENSO Alert System): `Not Active`, `El Niño Watch`, `El Niño Advisory`, `La Niña Watch`, `La Niña Advisory`, `Final ... Advisory`. Quando existir, **este rótulo tem prioridade na UI** sobre a classificação calculada.

### 2.2 Padrão típico no Brasil (tendência, não lei)

| Região | El Niño | La Niña |
|--------|---------|---------|
| Norte / Amazônia | Seca, rios baixos, mais queimadas e fumaça | Mais chuva |
| Nordeste (norte do NE) | Seca, chuva abaixo da média na estação chuvosa (FMAM) | Mais chuva |
| Centro-Oeste | Calor, chuva irregular | Variável |
| Sudeste | Calor acima da média, chuva irregular | Variável, estiagens no inverno |
| Sul | **Chuva acima da média** (primavera e inverno), enchentes | **Estiagem** |

### 2.3 O que o BioScan *não* faz

- Não cria modelo próprio de previsão de enchente ou seca.
- **Agrega** dados e previsões oficiais (NOAA CPC, NOAA PSL, INMET, Open-Meteo/ECMWF).
- **Correlaciona** a fase ENSO com as camadas do BioScan e com alertas oficiais.
- Linguagem da UI: *"índice medido + previsão oficial + padrão histórico"*, nunca *"garantia"*.

---

## 3. Catálogo de índices e prioridade

| Chave (`index`) | Índice | Tipo | Prioridade | Uso |
|-----------------|--------|------|------------|-----|
| `roni` | Relative ONI | Oceânico, trimestral | **P1** | Fase oficial + intensidade |
| `oni` | ONI (Niño 3.4, ERSSTv5) | Oceânico, trimestral | **P1** | Série histórica clássica e comparação |
| `nino34_weekly` | Niño 3.4 semanal (OISST) | Oceânico, semanal | **P1** | Sinal mais recente (antecipa o RONI) |
| `nino12_weekly` | Niño 1+2 semanal | Oceânico, semanal | P2 | El Niño costeiro (Peru/Equador) |
| `nino3_weekly` | Niño 3 semanal | Oceânico, semanal | P2 | Aquecimento no leste |
| `nino4_weekly` | Niño 4 semanal | Oceânico, semanal | P2 | Tipo de evento (central × leste) |
| `mei` | MEI.v2 | Multivariado, bimestral | P2 | Segundo "voto" (oceano + atmosfera) |
| `soi` | SOI padronizado (Tahiti − Darwin) | Atmosférico, mensal | P2 | Confirmação atmosférica |
| `soi_eq` | SOI equatorial | Atmosférico, mensal | P3 | Reforço do SOI |
| `trade_cpac` / `trade_epac` / `trade_wpac` | Alísios 850 hPa (central / leste / oeste) | Atmosférico, mensal | P3 | Enfraquecimento dos alísios |
| `olr` | OLR 160°E–160°W | Atmosférico, mensal | P3 | Convecção deslocada para leste |
| `u200` | Vento zonal 200 hPa | Atmosférico, mensal | P3 | Célula de Walker |

---

## 4. Fontes de dados — origem, formato e como extrair

Resumo:

| # | Fonte | Formato | Autenticação | Publicação | Fase |
|---|-------|---------|--------------|------------|------|
| 4.1 | CPC — ONI | TXT tabular | Nenhuma | Mensal (início do mês) | 1 |
| 4.2 | CPC — RONI | TXT tabular | Nenhuma | Mensal | 1 |
| 4.3 | CPC — Niño SST semanal | TXT largura fixa | Nenhuma | Semanal (segunda-feira) | 1 |
| 4.4 | CPC — índices atmosféricos | TXT largura fixa | Nenhuma | Mensal | 2 |
| 4.5 | PSL — MEI.v2 | TXT tabular | Nenhuma | Mensal (~10 do mês) | 2 |
| 4.6 | CPC — ENSO Diagnostic Discussion | HTML | Nenhuma | Mensal (2ª quinta-feira) | 2 |
| 4.7 | CPC — probabilidades oficiais | HTML (tabela) | Nenhuma | Mensal (junto da discussion) | 2 |
| 4.8 | IRI — plume de modelos | HTML/imagem | — | Mensal | Link apenas |
| 4.9 | Open-Meteo Seasonal | JSON | Nenhuma (API gratuita, uso não comercial) | Diária | 3 |
| 4.10 | INMET — avisos ativos | JSON | Nenhuma | Contínua | 3 |
| 4.11 | CEMADEN | HTML | — | — | Link apenas |
| 4.12 | Notícias | JSON (GNews) ou XML (RSS oficial) | `GNEWS_API_KEY` (plano gratuito) | Contínua | 4 |
| 4.13 | NASA GIBS — anomalia de SST | Tiles PNG (WMTS) | Nenhuma | Diária | 5 |
| 4.14 | Módulos BioScan existentes | JSON interno | `MAP_KEY` / `OPENAQ_API_KEY` já existentes | — | 3 |

### Regra geral de parsing dos arquivos TXT da NOAA

Os arquivos do CPC são **colunas de largura fixa**. Valores ausentes podem **colar no valor anterior sem espaço** (ex.: `-1.1-999.9`, `25.8-0.4`).
Por isso **não usar `split(/\s+/)`**. Extrair os números de cada linha com a regex:

```text
/-?\d+\.\d+/g
```

Validado: `" 2026  10.2  11.7  -1.2-999.9"` → `[10.2, 11.7, -1.2, -999.9]`.
Tratar como ausente qualquer valor com `Math.abs(v) >= 99` (`-99.9`, `-999.9`, `999.9`, `-999.00`) e **não gravar** o ponto (nenhum índice ENSO real chega perto disso).

---

### 4.1 ONI — Oceanic Niño Index

| Campo | Valor |
|-------|-------|
| URL | `https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt` |
| Formato | TXT, ~23 KB, cabeçalho `SEAS  YR  TOTAL  ANOM` |
| Exemplo | `SON 2026  29.43  2.73` |
| Cobertura | DJF 1950 até o trimestre mais recente |
| Atualização | Mensal, nos primeiros dias do mês |
| Último valor (20/12/2026) | **SON 2026 = +2,73** |

**Como extrair:** ignorar a 1ª linha; cada linha tem `season` (3 letras), `year`, `total` (SST absoluta) e `anom`.
**Data de referência:** mês central do trimestre. No arquivo, `YR` é o ano do mês central (`DJF 1950` = dez/1949–fev/1950). Mapa: `DJF=1, JFM=2, FMA=3, MAM=4, AMJ=5, MJJ=6, JJA=7, JAS=8, ASO=9, SON=10, OND=11, NDJ=12`, ano = `YR`.

### 4.2 RONI — Relative Oceanic Niño Index (índice principal)

| Campo | Valor |
|-------|-------|
| URL | `https://www.cpc.ncep.noaa.gov/data/indices/RONI.ascii.txt` |
| Formato | TXT, cabeçalho `SEAS  YR  ANOM` |
| Exemplo | `SON 2026  2.15` |
| Atualização | Mensal |
| Último valor (20/12/2026) | **SON 2026 = +2,15** (El Niño **muito forte**) |

Mesmo parsing e mesma regra de mês central do ONI (sem a coluna `TOTAL`).
O RONI desconta o aquecimento médio de todo o trópico, por isso é menor que o ONI em anos quentes — a UI deve explicar a diferença numa frase.

### 4.3 Niño SST semanal (Niño 1+2, 3, 3.4, 4)

| Campo | Valor |
|-------|-------|
| URL | `https://www.cpc.ncep.noaa.gov/data/indices/wksst9120.for` (base 1991–2020) |
| Formato | TXT largura fixa; 4 linhas de cabeçalho; depois `DDMMMYYYY` + 4 pares `SST SSTA` (Nino1+2, Nino3, Nino34, Nino4) |
| Cobertura | Semanal desde 02SEP1981 (OISST v2.1) |
| Atualização | Semanal, toda segunda-feira (semana centrada na quarta anterior) |
| Último valor (20/12/2026) | **09DEC2026: Niño 3.4 SSTA = +3,6; Niño 1+2 SSTA = +6,4** |

**Como extrair:** data com `/^\s*(\d{2})([A-Z]{3})(\d{4})/`; depois `/-?\d+\.\d+/g` → 8 números na ordem `[sst12, ssta12, sst3, ssta3, sst34, ssta34, sst4, ssta4]`. Gravar 4 séries (`nino12_weekly`, `nino3_weekly`, `nino34_weekly`, `nino4_weekly`) com `value = ssta` e `total = sst`.

### 4.4 Índices atmosféricos (SOI, SOI equatorial, alísios, OLR, vento 200 hPa)

Pasta base: `https://ftp.cpc.ncep.noaa.gov/wd52dg/data/indices/` (espelho de `https://www.cpc.ncep.noaa.gov/data/indices/`).

| Chave | Arquivo | Seção a usar | Último valor (nov/2026) |
|-------|---------|--------------|--------------------------|
| `soi` | `soi` | `STANDARDIZED DATA` (2ª tabela do arquivo) | −1,1 |
| `soi_eq` | `reqsoi.for` | Tabela única (sem cabeçalho; ausente = `999.9` positivo) | −3,3 |
| `trade_cpac` | `cpac850` | `STANDARDIZED DATA` (3ª tabela) | −3,3 |
| `trade_epac` | `epac850` | `STANDARDIZED DATA` | — |
| `trade_wpac` | `wpac850` | `STANDARDIZED DATA` | — |
| `olr` | `olr` | `STANDARDIZED DATA` (3ª tabela) | −1,3 |
| `u200` | `zwnd200` | `STANDARDIZED DATA` | — |

**Estrutura comum:** cada arquivo tem até 3 blocos (`ORIGINAL DATA`, `ANOMALY`, `STANDARDIZED DATA`), cada um com linha `YEAR JAN FEB ... DEC` seguida de linhas `YYYY` + 12 valores.
**Como extrair:** localizar o bloco pelo título (`STANDARDIZED`), ler as linhas que começam com 4 dígitos até a próxima linha de título, aplicar a regex de números. Mês = posição do valor (1–12).
Gravar o **valor padronizado** (comparável entre índices). Atenção à leitura do `olr`: valor **negativo = mais convecção** (mais nuvens e chuva) no Pacífico central, típico de El Niño — explicar na UI.

### 4.5 MEI.v2 — Multivariate ENSO Index (NOAA PSL)

| Campo | Valor |
|-------|-------|
| URL | `https://psl.noaa.gov/enso/mei/data/meiv2.data` |
| Formato | 1ª linha `1979 2026` (intervalo de anos); depois `YYYY` + 12 valores bimestrais (`DJ, JF, FM, ..., ND`); ausente = `-999.00`; rodapé com texto |
| Atualização | Mensal, por volta do dia 10 |
| Último valor (20/12/2026) | **ON 2026 = +2,63** |

**Como extrair:** ler apenas linhas `^\s*\d{4}\s` com 12 números; parar no rodapé. Data de referência = **2º mês do bimestre** (`DJ` → janeiro, `ND` → dezembro).

### 4.6 CPC — ENSO Diagnostic Discussion (texto oficial)

| Campo | Valor |
|-------|-------|
| URL | `https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/ensodisc.shtml` |
| Formato | HTML estático |
| Atualização | Mensal, **2ª quinta-feira** do mês (~9h ET); próxima: **14/01/2027** |
| Conteúdo atual | Status: El Niño Advisory. Synopsis: *"A strong-to-very strong El Niño is likely through January-March 2027 (remaining greater than an 81% chance)"* |

**Como extrair** (regex sobre o HTML sem tags, sem dependência nova):
- `alertStatus`: texto após `ENSO Alert System Status:`.
- `synopsis`: texto após `Synopsis:` até o fim do parágrafo.
- `issuedAt`: data no topo do comunicado.
- `nextIssue`: texto da frase *"The next ENSO diagnostics discussion is scheduled for ..."*.
- Guardar também `discussionText` (corpo) para resumo na UI e `sourceUrl`.

Se o parse falhar (mudança de layout), **manter o último snapshot válido** e registrar `parseError` no status de sync.

### 4.7 CPC — probabilidades oficiais (substitui a "plume" na UI)

| Campo | Valor |
|-------|-------|
| URL | `https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/roni/probabilities/` (o `.php` antigo redireciona) |
| Formato | HTML com tabela `Season \| La Niña \| Neutral \| El Niño` (9 trimestres) + texto `Issued <Mês> <Ano>` |
| Atualização | Mensal, junto da discussion |
| Conteúdo atual | Issued December 2026 — NDJ 0/0/100 … FMA 0/1/99 |

**Como extrair:** capturar `<tr>` com regex, depois os 4 `<td>` (trimestre + 3 percentuais inteiros). Validar que cada linha soma ~100. É a fonte da previsão "próximos 3 / 6 / 9 meses".

### 4.8 IRI — plume de modelos (apenas link)

- URL: `https://iri.columbia.edu/our-expertise/climate/forecasts/enso/current/`
- Só HTML e imagens; **não há dado estruturado** (o wp-json expõe só oEmbed). Os textos às vezes ficam desatualizados (o atual é de meados de outubro).
- **Decisão:** não fazer scraping. Mostrar como link "Ver plume de modelos (IRI)" no bloco de previsão.

### 4.9 Open-Meteo Seasonal — anomalia regional no Brasil

| Campo | Valor |
|-------|-------|
| URL | `https://seasonal-api.open-meteo.com/v1/seasonal` |
| Parâmetros | `latitude=<lista>&longitude=<lista>&monthly=precipitation_anomaly,temperature_2m_anomaly` |
| Formato | JSON; com vários pontos retorna **array** (um objeto por ponto) com `monthly.time` (6 meses) e as anomalias (`mm` e `K`) |
| Autenticação | Nenhuma (API gratuita, uso não comercial). Cada ponto conta como uma chamada: 14 pontos por dia ficam muito abaixo do limite de 10 mil. |
| Atribuição | Obrigatória (CC BY 4.0): exibir "Dados: Open-Meteo" com link no card regional |
| Atualização | Diária (modelo sazonal ECMWF SEAS5) |

**Validado (20/12/2026)**, uma única requisição com 5 capitais — dezembro / janeiro / fevereiro:

| Ponto | Chuva (mm) | Temperatura (K) |
|-------|------------|-----------------|
| Manaus | +14 / **−86** / **−68** | +1,4 / +2,3 / +2,4 |
| Fortaleza | +17 / +5 / −7 | +1,0 / +1,4 / +1,8 |
| Brasília | −51 / −3 / +2 | +2,8 / +2,1 / +2,2 |
| São Paulo | +44 / −17 / −17 | +1,0 / +1,3 / +1,2 |
| Porto Alegre | **+81** / +33 / +34 | +0,3 / +0,5 / +0,4 |

Coerente com o padrão de El Niño (Norte seco, Sul chuvoso, calor no Centro).

**Pontos representativos por região** (constante `BRAZIL_REGION_POINTS` no Types; uma requisição com todos os pontos):

| Região | Pontos |
|--------|--------|
| Norte | Manaus (−3,10; −60,02), Belém (−1,46; −48,50), Porto Velho (−8,76; −63,90) |
| Nordeste | Fortaleza (−3,73; −38,52), Petrolina (−9,39; −40,50), Salvador (−12,97; −38,50) |
| Centro-Oeste | Brasília (−15,79; −47,88), Cuiabá (−15,60; −56,10) |
| Sudeste | São Paulo (−23,55; −46,63), Belo Horizonte (−19,92; −43,94), Rio de Janeiro (−22,91; −43,17) |
| Sul | Porto Alegre (−30,03; −51,23), Curitiba (−25,43; −49,27), Florianópolis (−27,60; −48,55) |

Anomalia da região = **média dos pontos** por mês. Guardar também o valor por ponto para o "ver no globo".

**Onde implementar:** adicionar `SEASONAL` em `OpenMeteoTypes.API_URLS` e um método `getSeasonal(params)` em `OpenMeteoService` (mesmo padrão de `getForecast`/`getArchive`). O módulo ENSO consome via `app.locals.openMeteoService`, sem duplicar cliente HTTP.

### 4.10 INMET — avisos meteorológicos ativos

| Campo | Valor |
|-------|-------|
| URL | `https://apiprevmet3.inmet.gov.br/avisos/ativos` |
| Formato | JSON `{ hoje: Aviso[], futuro: Aviso[] }` |
| Autenticação | Nenhuma |
| Confiabilidade | **Intermitente**: a primeira tentativa travou no TLS (timeout); a segunda respondeu em 0,9 s |
| Bloqueio | O firewall derruba a conexão (`ECONNRESET`) quando o `User-Agent` é customizado (ex.: `BioScan/1.0`); usar o padrão do axios. Via `curl`, só responde com `--http1.1` |

Campos relevantes de cada aviso: `id`, `id_aviso`, `codigo` (URN CAP), `data_inicio`, `hora_inicio`, `data_fim`, `hora_fim`, `descricao` (ex.: `Chuvas Intensas`, `Tempestade`, `Baixa Umidade`, `Acumulado de Chuva`), `severidade` (`Perigo Potencial`, `Perigo`, `Grande Perigo`), `id_severidade`, `aviso_cor` (hex), `riscos[]`, `instrucoes[]`, `estados`, `regioes`, `municipios` (com código IBGE), `geocodes`, `poligono` (**GeoJSON em string** — fazer `JSON.parse`), `alterado`, `encerrado`.

**Como configurar a coleta:**
- `timeout` de 10 s e **até 3 tentativas** com backoff (1 s, 3 s, 9 s).
- Em falha total, **manter o último snapshot** do Mongo e responder com `stale: true` + `fetchedAt`.
- Normalizar para `{ alertId, event, severity, severityLevel, color, start, end, states[], regions[], geometry, risks[], instructions[], source: 'INMET', fetchedAt }`.
- Classificar `event` em grupos do produto: `rain` (chuva, acumulado, tempestade), `dry` (baixa umidade, onda de calor), `other`.
- `/avisos/rss` e `alertas2.inmet.gov.br` **não foram confirmados** como fonte estável — não usar.

### 4.11 CEMADEN (apenas link)

- `http://mapainterativo.cemaden.gov.br/` — só HTML/mapa; **sem API pública documentada**.
- **Decisão:** link no bloco de alertas ("Monitoramento de desastres — CEMADEN"). Reavaliar se surgir API oficial.

### 4.12 Notícias

O uso é **não comercial**, então o plano gratuito do GNews atende. O Google News RSS continua fora (termos de uso pessoal).

| Opção | Origem | Chave | Observação |
|-------|--------|-------|------------|
| **A (recomendada)** | GNews, plano gratuito: `https://gnews.io/api/v4/search?q="El Niño" OR "La Niña"&lang=pt&country=br&max=10&apikey=...` | `GNEWS_API_KEY` | 100 requisições/dia, até 10 artigos por requisição, atraso de 12 h; JSON com título, fonte, data e link |
| B | RSS da Agência Brasil | Nenhuma | Validado em 22/12/2026: `https://agenciabrasil.ebc.com.br/rss/meio-ambiente/feed.xml` e `.../ultimasnoticias/feed.xml`. Reprodução permitida com citação da fonte. Feeds do CPTEC não responderam; o INMET não publica RSS de notícias (só o RSS de avisos, já coberto na fase 3). |

Em qualquer opção: exibir só título, veículo, data e link (sem copiar o conteúdo). RSS extraído por regex sobre `<item>` (`<title>`, `<link>`, `<pubDate>`), sem dependência nova. Deduplicar por `link`; limitar aos 30 itens mais recentes.

**Orçamento de requisições do GNews** (limite do plano: 100 por dia, reiniciado às 00:00 UTC):

| Regra | Valor |
|-------|-------|
| Quem chama o GNews | Só a tarefa `NEWS` do backend. `GET /api/enso/news` lê apenas a `enso_news_cache`, então o número de visitantes não consome cota |
| Requisições por execução | 1 (uma busca com `"El Niño" OR "La Niña"`) |
| Agendamento | `*/30 * * * *` → **48 requisições/dia**, distribuídas nas 24 h |
| Teto diário | **80** requisições/dia (margem de 20 sobre o limite) |
| Contador | Persistido no MongoDB (`enso_api_usage`), incrementado **antes** de cada chamada, inclusive na carga inicial e no `POST /sync?task=news`. Sobrevive a reinícios do servidor |
| Teto atingido ou HTTP 403 (cota) | A tarefa não chama o GNews até 00:00 UTC; a rota continua servindo o cache e o status da tarefa mostra `budgetExhausted: true` |
| Carga inicial | No start, só busca se a última coleta tiver mais de 30 min (reinícios não gastam cota) |

Com o atraso de 12 h do plano gratuito, coletar a cada 30 min não traz notícias "mais novas", mas mantém a lista atualizada continuamente dentro do orçamento.

### 4.13 NASA GIBS — anomalia de temperatura do mar (camada no globo)

| Campo | Valor |
|-------|-------|
| Capabilities | `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/wmts.cgi?SERVICE=WMTS&REQUEST=GetCapabilities` |
| Camada | `GHRSST_L4_MUR_Sea_Surface_Temperature_Anomalies` |
| TileMatrixSet | `GoogleMapsCompatible_Level7` (zoom máximo 7) |
| Formato | `image/png` |
| Tempo | Diário (`P1D`); disponível até **2026-12-19** no teste |
| Tile validado | `.../GHRSST_L4_MUR_Sea_Surface_Temperature_Anomalies/default/2026-12-15/GoogleMapsCompatible_Level7/2/1/0.png` → HTTP 200 |
| Autenticação | Nenhuma |

Template para o `UrlTemplateImageryProvider` do Cesium (já usado em `useCesiumViewer.ts`):

```text
https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GHRSST_L4_MUR_Sea_Surface_Temperature_Anomalies/default/{date}/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png
```

`{date}` = ontem (UTC) por padrão, controlado pelo `TimeSlider`; `maximumLevel: 7`. **Não passa pelo backend** (tiles direto do GIBS). Alternativa mais leve: `GHRSST_L4_MUR25_Sea_Surface_Temperature_Anomalies`.

### 4.14 Módulos BioScan existentes (sinais "agora")

Nada novo para configurar: reaproveitar serviços já registrados em `app.locals`. Os sinais são calculados pela tarefa agendada `ALERTS` e guardados no serviço; `GET /api/enso/signals` não chama FIRMS nem EONET a cada acesso. Os focos de calor saem do `NasaFireModel` (MongoDB), que o cron do `NasaFire` já mantém.

| Sinal | Serviço / rota existente | Uso no ENSO | Dependência |
|-------|--------------------------|-------------|-------------|
| Focos de calor | `NasaFireModel` (coleção alimentada pelo sync do `NasaFire`) | Focos 7 dias no Brasil, por região | `MAP_KEY` (já existente; sem ela o sinal fica `unavailable`) |
| Eventos naturais | `nasaEonetService.getEvents` (`/api/events`) | Eventos abertos no bbox do Brasil (`wildfires`, `floods`, `severeStorms`, `drought`) | Nenhuma |
| Qualidade do ar | `openAqService` (`/api/openaq`) | Opcional (fase 4); poucas estações no Norte | `OPENAQ_API_KEY` (já existente) |
| Temperatura global | `nasaGistempService` (`/api/global-temperature`) | Contexto "anos de El Niño batem recorde" | Mongo (já existente) |
| Desmatamento | `globalForestWatchService` (`/api/deforestation`) | Contexto de inflamabilidade (link) | Já existente |

A divisão por região usa **bboxes regionais aproximados** (constante `BRAZIL_REGION_BBOXES` no Types), documentados na UI como aproximação. Refinamento futuro: malha simplificada de UFs do IBGE.

### 4.15 Impacto esperado no Brasil (conteúdo estático curado)

Não existe API para "impacto típico do El Niño por região". Fica como **constante versionada** `BRAZIL_IMPACT_RULES` no Types: `{ phase, region, season, rain, temperature, risks[], suggestedLayers[], references[] }`, baseada na tabela da seção 2.2 e nas publicações do CPTEC/INPE e do INMET (link para `https://clima.cptec.inpe.br/`; o portal `enos.cptec.inpe.br` não respondeu no teste).
Os textos da UI saem do i18n do frontend; o backend devolve apenas **chaves e níveis** (`rain: 'above' | 'below' | 'irregular'`).

---

## 5. O que precisa ser configurado e como

### 5.1 Variáveis de ambiente

| Variável | Situação | Observação |
|----------|----------|------------|
| `MONGODB_URI` | **Já existe** | O módulo só sobe dentro do `mongoose.connect(...).then(...)`. |
| `MAP_KEY` | **Já existe** | Necessária só para o sinal de focos de calor. |
| `OPENAQ_API_KEY` | **Já existe** | Opcional (sinal de qualidade do ar). |
| `GNEWS_API_KEY` | **Nova (fase 4)** | Conta gratuita do GNews. Sem ela, só os RSS oficiais. |

As variáveis novas são adicionadas pelo responsável do ambiente; os PRs **não alteram** `.env` / `.env.example`. A fase 1 **não precisa de nenhuma variável nova**.

NOAA, PSL, INMET, Open-Meteo e GIBS **não exigem chave**. URLs ficam como constantes em `ElNinoTypes.ts` (padrão do `NasaGistemp`), sem variável de ambiente.

### 5.2 Infraestrutura e dependências

- **Sem novas dependências npm**: `axios` (HTTP), `node-cron` (agendamento) e `mongoose` já estão no `package.json`. Parsing de TXT, HTML e RSS por regex.
- **Sem alteração** em `Dockerfile`, `docker-compose.yml` ou `Makefile`.
- **Rede de saída (HTTPS)** do servidor precisa alcançar: `www.cpc.ncep.noaa.gov`, `ftp.cpc.ncep.noaa.gov`, `psl.noaa.gov`, `apiprevmet3.inmet.gov.br`, `seasonal-api.open-meteo.com`, `gnews.io`. O navegador do usuário acessa `gibs.earthdata.nasa.gov` diretamente.
- Enviar `User-Agent: BioScan/1.0 (+contato)` nas requisições à NOAA. No INMET, **não** enviar `User-Agent` customizado (a conexão é recusada; ver 4.10).

### 5.3 MongoDB — coleções, esquemas e índices

Todas criadas automaticamente pelo Mongoose (sem script manual, sem `drop`). Nomes em `COLLECTION` no Types.

**`enso_index_series`** — um documento por ponto de série

| Campo | Tipo | Exemplo |
|-------|------|---------|
| `index` | string (enum da seção 3) | `roni` |
| `frequency` | `seasonal` \| `bimonthly` \| `monthly` \| `weekly` | `seasonal` |
| `date` | Date (UTC, dia 1 do mês de referência; semanal = data da semana) | `2026-10-01` |
| `label` | string | `SON 2026` / `09DEC2026` |
| `value` | number (anomalia ou valor padronizado) | `2.15` |
| `total` | number? (SST absoluta) | `29.43` |
| `source` | string | `NOAA CPC` |
| `sourceUrl` | string | URL do arquivo |

Índices: **único** `{ index: 1, date: 1 }`; consulta `{ index: 1, date: -1 }`. Gravação com `bulkWrite` + `updateOne({ upsert: true })` (idempotente; reprocessar não duplica). Volume estimado: ~15 mil documentos.

**`enso_outlook`** — snapshot mensal da discussion + probabilidades

| Campo | Tipo |
|-------|------|
| `issuedAt` | Date (**único**) |
| `alertStatus` | string |
| `synopsis` | string |
| `discussionText` | string |
| `nextIssue` | Date? |
| `probabilities` | `[{ season, laNina, neutral, elNino }]` |
| `sources` | `[{ name, url }]` |

Mantém histórico (1 documento por mês) para mostrar a evolução da previsão.

**`enso_regional_outlook`** — Open-Meteo Seasonal

| Campo | Tipo |
|-------|------|
| `runDate` | Date (dia da coleta, **único** com `region`) |
| `region` | `north` \| `northeast` \| `midwest` \| `southeast` \| `south` |
| `months` | `[{ month, precipitationAnomaly, temperatureAnomaly }]` |
| `points` | `[{ name, lat, lon, months[] }]` |

Índice: único `{ region: 1, runDate: 1 }`; TTL de **90 dias** em `runDate` (cache, pode expirar).

**`enso_alert_cache`** — INMET

| Campo | Tipo |
|-------|------|
| `alertId` | number (**único**) |
| campos normalizados da seção 4.10 | — |
| `expiresAt` | Date (= `data_fim` + 1 dia) |

Índices: único `{ alertId: 1 }`; `{ regions: 1, severityLevel: -1 }`; **TTL** em `expiresAt` (`expireAfterSeconds: 0`). É só cache: o Mongo remove sozinho os avisos vencidos.

**`enso_news_cache`** — notícias

Campos `{ link (único), title, sourceName, publishedAt, fetchedAt }`; TTL de **30 dias** em `publishedAt`.

**`enso_api_usage`** — contador de cota das APIs limitadas

Campos `{ provider, day (YYYY-MM-DD em UTC), count, lastCallAt }`; índice único `{ provider: 1, day: 1 }`; TTL de **7 dias** em `lastCallAt`. Incremento atômico com `findOneAndUpdate` + `$inc` antes de cada chamada.

> Episódios históricos (início, fim, pico, intensidade) **não ganham coleção**: são calculados em memória a partir do `roni` (~900 pontos) no fim de cada sync e guardados no serviço.

### 5.4 Agendamento (cron, UTC)

Constante `SYNC_CONFIG` em `ElNinoTypes.ts`, mesmo formato do `NasaGistemp` (`{ INTERVAL, TIMEZONE: 'UTC' }` por tarefa):

| Tarefa | Fontes | Cron | Motivo |
|--------|--------|------|--------|
| `INDICES` | 4.1–4.5 (todos os TXT) | `30 15 * * *` (diário) | Arquivos pequenos (~100 KB no total); o CPC não publica em dia fixo; upsert idempotente. Pular o parse se o hash do arquivo não mudou. |
| `OUTLOOK` | 4.6 + 4.7 | `0 16 * * 4` (quinta-feira) + execução no start | A discussion sai na 2ª quinta-feira do mês; checar toda quinta cobre atrasos. Grava só se `issuedAt` mudou. |
| `REGIONAL` | 4.9 | `0 7 * * *` (diário) | O modelo sazonal atualiza diariamente; 1 requisição. |
| `ALERTS` | 4.10 + sinais (4.14) | `*/30 * * * *` | Avisos mudam ao longo do dia; com retry e fallback. Recalcula os sinais na mesma execução. |
| `NEWS` | 4.12 | `*/30 * * * *` | 48 requisições/dia, teto de 80 (orçamento da seção 4.12). |

Comportamento no start: cada tarefa roda uma vez imediatamente (carga inicial), como o `NasaSeaLevel`; a gravação é idempotente. Exceção: `NEWS` só roda no start se a última coleta tiver mais de 30 min. Cada tarefa tem trava (`isSyncing`) para não sobrepor execuções.
`getSyncStatus()` devolve, por tarefa: `lastRun`, `lastSuccess`, `lastError`, `recordsUpserted`, `stale`; na tarefa `NEWS`, também `usedToday`, `dailyBudget` e `budgetExhausted`.

### 5.5 Ligação no `src/index.js`

Dentro do bloco `mongoose.connect(...).then(() => { ... })`, depois de `nasaGistempService` (porque o ENSO usa serviços já criados):

```js
const elNinoService = new ElNinoService({
  openMeteoService: app.locals.openMeteoService,
  nasaEonetService: app.locals.nasaEonetService,
  nasaFireService: app.locals.nasaFireService,
  nasaGistempService: app.locals.nasaGistempService
});
elNinoService.startSync();
app.locals.elNinoService = elNinoService;
const elNinoRouter = express.Router();
app.use('/api/enso', createElNinoRoutes(elNinoRouter, elNinoService));
```

E no `/health`: adicionar `enso: app.locals.elNinoService ? app.locals.elNinoService.getSyncStatus() : null`, junto de `gistempSyncStatus` e `seaLevelSyncStatus`.

### 5.6 Documentação do backend

- `FONTES.md`: nova seção **ENSO** com as fontes 4.1–4.13 (status ✅ quando implementadas).
- `Endpoits.md`: rotas da seção 7.
- `ELNINO/README.md`: no padrão do `NasaGistemp/README.md` (Índice, Sobre, Fonte de Dados, Estrutura, Componentes, Endpoints).

### 5.7 Frontend — o que configurar

| Item | Arquivo | Mudança |
|------|---------|---------|
| Domínio | `src/layers/types.ts` | `AppDomain = 'fire' \| 'ocean' \| 'climate' \| 'forests' \| 'enso'` |
| TopBar | `src/components/layout/TopBar.tsx` | Incluir `'enso'` em `DOMAINS` |
| Ícone | `src/components/layout/LayerSidebar.tsx` | Ícone `lucide-react` (ex.: `Waves` ou `ThermometerSun`) em `DOMAIN_ICONS` |
| Painel | `src/components/layout/DomainPanel.tsx` / `AnalysisTab.tsx` | Quando `activeDomain === 'enso'`, renderizar `EnsoPanel` |
| Camada SST | `src/layers/registry.ts` | Nova camada `anomalia-sst-gibs` (`dominio: 'enso'`), imagery via `UrlTemplateImageryProvider` |
| API | `src/api/endpoints/enso.ts` + `src/api/types/enso.ts` | Funções e tipos das rotas da seção 7 |
| Dados | Hooks TanStack Query | `staleTime`: índices 6 h, outlook 12 h, regional 6 h, alertas 10 min, sinais 15 min |
| Gráficos | Componente SVG próprio | O projeto **não tem biblioteca de gráficos**; uma linha/área em SVG atende sem dependência nova |
| i18n | `src/i18n/locales/*.json` (**13 idiomas**) | Novas chaves `domains.enso.*`, `enso.*` (fases, intensidades, regiões, níveis de chuva, rótulos dos blocos, textos de fonte e de aviso) |
| Formatação | `src/lib/format.ts` | Reusar `formatDecimal` / `formatDateMedium` (sem funções novas duplicadas) |

Componentes seguindo Atomic Design:
- **Átomos:** `PhaseBadge`, `IntensityMeter`, `AlertSeverityDot`.
- **Moléculas:** `IndexSparkline`, `ProbabilityBar`, `RegionOutlookCard`, `AlertItem`, `NewsItem`.
- **Organismos:** `EnsoStatusCard`, `EnsoIndicesChart`, `EnsoForecastCard`, `BrazilOutlookGrid`, `EnsoSignalsCard`, `EnsoAlertsList`, `EnsoNewsList`, `EnsoExplainer`.
- **Template:** `EnsoPanel`.

---

## 6. Classificação e pipeline

```text
CPC TXT ─┐
PSL TXT ─┼─▶ parse ─▶ enso_index_series ─▶ classificador ─▶ estado atual + episódios
         │                                    (RONI)          + votos (ONI, MEI, Niño3.4 sem., SOI)
CPC HTML ┴─▶ parse ─▶ enso_outlook ─────────▶ status oficial + probabilidades
Open-Meteo ─────────▶ enso_regional_outlook ─▶ anomalia prevista por região
INMET ──────────────▶ enso_alert_cache ─────▶ alertas por região/severidade
BioScan (FIRMS/EONET/GISTEMP) ──────────────▶ sinais "agora"
BRAZIL_IMPACT_RULES (estático) ─────────────▶ expectativa por região
```

### 6.1 Algoritmo do estado atual

1. `phase` pelo último RONI: `≥ 0,5` El Niño, `≤ −0,5` La Niña, senão Neutro.
2. `established`: últimos 5 trimestres do RONI do mesmo lado do limiar.
3. `intensity`: faixa da seção 2.1 pelo **pico** do episódio corrente.
4. `trend`: diferença entre o Niño 3.4 semanal mais recente e a média das 4 semanas anteriores (`rising` / `falling` / `stable`, tolerância ±0,2).
5. `agreement`: quantos dos índices `oni`, `mei`, `nino34_weekly` e `soi` (com sinal invertido) concordam com a fase — exibido como "4 de 4 índices concordam".
6. `officialStatus`: `alertStatus` do último `enso_outlook` (prioridade na UI).

### 6.2 Expectativa por região

Para cada região: regra de `BRAZIL_IMPACT_RULES` para `{ phase, intensity, season }` + anomalia prevista do Open-Meteo (3 próximos meses) + contagem de alertas INMET ativos. O resultado indica se a previsão **confirma** ou **diverge** do padrão histórico (ex.: "padrão: chuva acima no Sul; previsão: +81 mm em dezembro — confirma").

### 6.3 Exemplo: enchente no Sul

1. Meses antes: RONI sobe e as probabilidades do CPC passam de 80% para El Niño.
2. Semanas antes: o Open-Meteo Seasonal mostra anomalia positiva de chuva no Sul.
3. Dias antes: o INMET emite avisos de `Chuvas Intensas` / `Acumulado de Chuva` no RS e em SC.
4. BioScan: os três sinais aparecem no mesmo painel, com "ver no globo".

---

## 7. API REST

Todas as respostas incluem `source`, `sourceUrl` e `updatedAt` / `fetchedAt`. Validação de query em `ElNinoMiddleware.ts`.

| Método | Rota | Query | Resposta |
|--------|------|-------|----------|
| `GET` | `/api/enso` | — | `{ phase, intensity, established, trend, agreement, officialStatus, latest: { roni, oni, nino34Weekly, mei, soi }, nextOutlookAt, updatedAt }` |
| `GET` | `/api/enso/indices` | `names` (lista; padrão `roni,oni,nino34_weekly`), `from`, `to` | `{ series: [{ index, frequency, points: [{ date, label, value }] }] }` |
| `GET` | `/api/enso/indices/:name` | `from`, `to` | Uma série completa (`404` se o nome não existir) |
| `GET` | `/api/enso/episodes` | `limit` | Episódios históricos (início, fim, pico, intensidade) — comparador 1997-98 / 2015-16 / 2023-24 |
| `GET` | `/api/enso/forecast` | — | Último `enso_outlook` + link IRI |
| `GET` | `/api/enso/brazil-outlook` | `region` (opcional) | Expectativa por região (seção 6.2) |
| `GET` | `/api/enso/signals` | `days` (1–10, padrão 7) | `{ fires: { byRegion, status }, events, alerts: { byRegion, bySeverity }, globalTemperature }` |
| `GET` | `/api/enso/alerts` | `region`, `uf`, `severity`, `group` (`rain` \| `dry` \| `other`) | Lista de avisos INMET + `stale` |
| `GET` | `/api/enso/news` | `limit` (padrão 20) | Itens de notícia |
| `GET` | `/api/enso/sync-status` | — | `getSyncStatus()` |
| `POST` | `/api/enso/sync` | `task` (`indices` \| `outlook` \| `regional` \| `alerts` \| `news`) | Executa a tarefa sob demanda (mesmo padrão do sync do GISTEMP) |

---

## 8. Tela no frontend (domínio "El Niño")

| # | Bloco | Conteúdo | Fonte |
|---|-------|----------|-------|
| 1 | **Estado atual** | Badge da fase + intensidade + status oficial do CPC + "4 de 4 índices concordam" + data | `/api/enso` |
| 2 | **Índices** | Gráfico RONI (com ONI sobreposto) e Niño 3.4 semanal; seletor para MEI/SOI | `/api/enso/indices` |
| 3 | **Comparar com anos históricos** | Episódio atual × 1997-98 × 2015-16 × 2023-24 | `/api/enso/episodes` |
| 4 | **Previsão oficial** | Barras de probabilidade dos 9 trimestres + resumo da synopsis + link IRI | `/api/enso/forecast` |
| 5 | **O que esperar no Brasil** | 5 cards regionais: padrão histórico + anomalia prevista + "confirma/diverge" + "ver no globo" | `/api/enso/brazil-outlook` |
| 6 | **Sinais agora** | Focos 7 dias por região, eventos EONET, alertas ativos, anomalia global | `/api/enso/signals` |
| 7 | **Alertas** | Lista filtrável (região, UF, severidade, grupo) + link CEMADEN | `/api/enso/alerts` |
| 8 | **Notícias** | Título, veículo, data, link externo | `/api/enso/news` |
| 9 | **Explicador** | Narrativa curta (colapsável) do que é o ENSO | i18n |

**No globo:** ao ativar o domínio, ligar a camada de anomalia de SST (GIBS) e enquadrar o Pacífico equatorial + América do Sul. "Ver no globo" em uma região ativa as camadas sugeridas (`incendio-nasa`, `eventos-naturais`) e voa para o bbox da região. A camada com os polígonos dos avisos do INMET (o `geometry` já fica gravado em `enso_alert_cache`) entra na fase 5, junto com a camada de SST.

**Tom do texto:** sem alarmismo; sempre citar fonte e data; separar visualmente **medido**, **previsto oficialmente** e **padrão histórico**.

---

## 9. Estrutura de arquivos

### Backend (`src/infrastructure/apis/ELNINO/`)

```text
ELNINO/
├── ElNino.md               especificação (este arquivo)
├── ElNinoTypes.ts          enums, URLs, SYNC_CONFIG, COLLECTION, limiares, BRAZIL_REGION_POINTS/BBOXES, BRAZIL_IMPACT_RULES
├── ElNinoModels.ts         EnsoIndexSeries, EnsoOutlook, EnsoRegionalOutlook, EnsoAlert, EnsoNews, EnsoApiUsage
├── ElNinoService.ts        fetch + parsing (TXT, HTML, RSS) + sync + classificação + agregação de sinais
├── ElNinoController.ts
├── ElNinoRoutes.ts
├── ElNinoMiddleware.ts
└── README.md
```

Fora da pasta: `OpenMeteoTypes.ts` / `OpenMeteoService.ts` (método `getSeasonal`) e `src/index.js` (ligação + `/health`).

### Frontend

`src/api/endpoints/enso.ts`, `src/api/types/enso.ts`, `src/components/enso/*` (átomos → template), ajustes em `layers/types.ts`, `TopBar.tsx`, `LayerSidebar.tsx`, `DomainPanel.tsx`, `layers/registry.ts` e nos 13 arquivos de `i18n/locales`.

---

## 10. Testes e validação

- **Parsers** testados contra os arquivos reais (integração, sem mocks, padrão do projeto): ONI, RONI, `wksst9120.for`, `soi` (incluindo o caso colado `-1.1-999.9`), `reqsoi.for` (ausente `999.9`), MEI (rodapé), HTML da discussion e das probabilidades, RSS.
- **Conferência de valores** após o 1º sync: RONI SON 2026 = 2,15; ONI SON 2026 = 2,73; Niño 3.4 semanal 09DEC2026 = 3,6; MEI ON 2026 = 2,63.
- **Classificador**: episódios conhecidos (1997-98 muito forte, 2015-16 muito forte, 2020-21 La Niña moderada).
- **Falhas**: INMET fora do ar → `stale: true` com o último snapshot; HTML do CPC alterado → mantém o último outlook e registra `parseError`.
- **Frontend**: `tsc` + `oxlint`, os 13 idiomas com as mesmas chaves e teste no navegador (desktop e altura reduzida).

---

## 11. Fases de implementação (completa)

Cada fase tem a sua branch (backend e frontend com o mesmo nome), criada a partir de `main` depois que a fase anterior for integrada.

| Fase | Branch |
|------|--------|
| 0 + 1 | `ElNino-01` |
| 2 | `ElNino-02` |
| 3 | `ElNino-03` |
| 4 | `ElNino-04` |
| 5 | `ElNino-05` |
| 6 | `ElNino-06` |

### Fase 0 — Especificação ✅
- [x] Este `ElNino.md` com fontes validadas.
- [x] Branch `ElNino-01` criada a partir de `main` no backend e no frontend.

### Fase 1 — Índices oceânicos + estado (`ElNino-01`)
- Backend: Types, Models (`enso_index_series`), Parsers (ONI, RONI, Niño semanal), sync `INDICES`, `GET /api/enso`, `/indices`, `/indices/:name`, `/sync-status`, `POST /sync`, ligação no `index.js` + `/health`.
- Frontend: domínio `enso` na TopBar, `EnsoStatusCard`, `EnsoIndicesChart`, chaves i18n.
- **Pronto quando:** o badge mostra "El Niño — muito forte" com RONI 2,15 e o gráfico exibe a série desde 1950.

### Fase 2 — Atmosfera + previsão oficial (`ElNino-02`)
- Parsers MEI e índices atmosféricos; `enso_outlook` (discussion + probabilidades); sync `OUTLOOK`; `/forecast`, `/episodes`; votos de concordância.
- Frontend: `EnsoForecastCard`, comparador histórico, seletor de índices, link IRI.
- **Pronto quando:** as probabilidades "Issued December 2026" aparecem e a synopsis é exibida com data e link.

### Fase 3 — Brasil: previsão regional, alertas e sinais (`ElNino-03`)
- `OpenMeteoService.getSeasonal`, `enso_regional_outlook`, sync `REGIONAL`; INMET com retry/fallback, `enso_alert_cache`, sync `ALERTS`; `BRAZIL_IMPACT_RULES`; `/brazil-outlook`, `/alerts`, `/signals`.
- Frontend: `BrazilOutlookGrid`, `EnsoSignalsCard`, `EnsoAlertsList`, "ver no globo", link CEMADEN.
- **Pronto quando:** os 5 cards regionais mostram padrão + anomalia prevista + alertas ativos, e a queda do INMET não quebra a tela.

### Fase 4 — Notícias e explicador (`ElNino-04`)
- GNews (plano gratuito) e/ou RSS oficiais (seção 4.12); `enso_news_cache`, sync `NEWS`, `/news`.
- Frontend: `EnsoNewsList`, `EnsoExplainer`; sinal opcional de qualidade do ar.
- **Pronto quando:** as notícias aparecem com fonte e data, sem conteúdo copiado.

### Fase 5 — Visual oceânico (`ElNino-05`)
- Camada `anomalia-sst-gibs` no `registry`, ligada ao `TimeSlider`; enquadramento automático do Pacífico ao entrar no domínio.
- Camada com os polígonos dos avisos do INMET (rota de geometria a partir de `enso_alert_cache`), sugerida pelo "ver no globo" das regiões.
- **Pronto quando:** a "língua" de água quente do Pacífico equatorial aparece no globo para a data selecionada.

### Fase 6 — Documentação e fechamento (`ElNino-06`)
- `README.md` do módulo, `FONTES.md`, `Endpoits.md`; descrição da MR com resumo.

---

## 12. Critérios de sucesso

| Métrica | Meta |
|---------|------|
| Entender a fase atual | Em menos de 5 s (badge + 1 frase) |
| Antecipação | Probabilidade e anomalia regional visíveis **antes** do pico nas camadas de impacto |
| Transparência | Toda série e todo card com fonte e data |
| Resiliência | Fonte fora do ar → último dado válido com aviso de desatualização |
| Reaproveitamento | Nenhum cliente duplicado de FIRMS, EONET, Open-Meteo ou GISTEMP |
| Honestidade científica | Separação clara entre medido, previsto e histórico |

---

## 13. Riscos e cuidados

| Risco | Mitigação |
|-------|-----------|
| Mudança de padrão do CPC (ONI → RONI já aconteceu) | Índice principal configurável no Types; `index` devolvido na resposta |
| Layout do HTML do CPC muda | Parsing isolado em métodos privados do `ElNinoService`; mantém o último snapshot; `parseError` no `/health` |
| INMET intermitente | Retry com backoff + cache Mongo + `stale` |
| Uso não comercial | Sem anúncios nem assinatura; Open-Meteo e GNews nos planos gratuitos, dentro dos limites e com atribuição. Se surgir anúncio ou assinatura, migrar para Open-Meteo Professional e GNews Essential |
| ENSO não determina o tempo local | Copy com "tendência", sempre com fonte |
| Alertas oficiais confundidos com alertas do BioScan | Sempre "Fonte: INMET" + link oficial |
| Divisão por região aproximada (bbox) | Avisar na UI; evolução para malha IBGE |

---

## 14. Referências

### Dados
- [NOAA CPC — índices](https://www.cpc.ncep.noaa.gov/data/indices/)
- [ONI ASCII](https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt) · [RONI ASCII](https://www.cpc.ncep.noaa.gov/data/indices/RONI.ascii.txt) · [Niño semanal](https://www.cpc.ncep.noaa.gov/data/indices/wksst9120.for)
- [Índices atmosféricos (FTP CPC)](https://ftp.cpc.ncep.noaa.gov/wd52dg/data/indices/)
- [MEI.v2 — NOAA PSL](https://psl.noaa.gov/enso/mei/)
- [CPC ENSO Diagnostic Discussion](https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/ensodisc.shtml)
- [CPC — probabilidades oficiais (RONI)](https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/roni/probabilities/)
- [IRI ENSO forecasts](https://iri.columbia.edu/our-expertise/climate/forecasts/enso/current/)
- [Open-Meteo Seasonal](https://open-meteo.com/en/docs/seasonal-forecast-api)
- [INMET — avisos ativos (JSON)](https://apiprevmet3.inmet.gov.br/avisos/ativos)
- [CEMADEN — mapa interativo](http://mapainterativo.cemaden.gov.br/)
- [CPTEC/INPE — clima](https://clima.cptec.inpe.br/)
- [NASA GIBS](https://nasa-gibs.github.io/gibs-api-docs/)

### Contexto BioScan
- `FONTES.md`, `Endpoits.md`, `Arquitetura.md` (raiz do backend)
- Módulos relacionados: `NasaGistemp` (padrão de sync), `NasaFire`, `NasaEonet`, `OpenMeteo`, `OpenAq`
- Frontend: `BioScan_frontend/docs/ideia.md`

### Vídeos de referência
- Explicação didática (Manual do Mundo): https://youtu.be/tWhcTTC-pyw
- Visão científica / escala: https://youtu.be/_SaNsxrkieI
- Impacto no Brasil + alertas / prevenção: https://www.youtube.com/watch?v=BAf4EYZ1AGk

---

Última atualização: 20/12/2026 — fontes validadas, decisões de domínio/persistência aplicadas e plano completo em 6 fases.
