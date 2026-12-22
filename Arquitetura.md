apis/
└── function-name/
    ├── Function-nameController.ts  # Controllers HTTP
    ├── Function-nameService.ts     # Lógica de negócio
    ├── Function-nameRoutes.ts       # Definição de rotas
    ├── Function-nameTypes.ts       # Tipos TypeScript
    ├── Function-nameModels.ts       # MongoDB Models (se necessário)
    ├── Function-nameMiddleware.ts  # Middlewares (se necessário)
    └── README.md                   # Documentação

### Acesso às fontes externas (regra principal)

O acesso de um usuário ao site nunca dispara uma requisição a uma fonte externa. Quem chama as fontes é sempre o backend, que guarda o resultado no MongoDB e o serve para todos os usuários. Assim, o número de visitantes não altera o número de chamadas às fontes, e nenhuma cota se esgota por excesso de acessos.

1. **Leitura pelo banco.** As rotas respondem a partir do MongoDB.
2. **Agendamento como padrão.** Dados de âmbito fixo (índices, séries, listas, notícias, dados por país ou região) são buscados por cron (`node-cron`), em intervalos fixos distribuídos ao longo das 24 h, nunca em rajadas.
3. **Sob demanda só com TTL.** Dados que dependem de parâmetros do usuário (coordenada, bbox, id) usam o cache por âmbito (`proxy_cache_entries`). Se o âmbito tem dado dentro do TTL, a rota responde do cache sem chamar a fonte; só um âmbito ausente ou vencido gera uma chamada, e o resultado vale para todos os usuários até vencer.
4. **Orçamento abaixo da cota.** Toda fonte com limite tem orçamento de no máximo **80%** da cota do plano, com alvo de **50%**. O consumo é contado no MongoDB, incrementado antes de cada chamada (inclusive carga inicial e sync manual), e sobrevive a reinícios do servidor.
5. **Cota esgotada ou fonte fora do ar.** O backend para de chamar a fonte até a cota reiniciar e responde com o último dado válido, marcado como desatualizado (`stale` / `bioscan_meta`). O usuário nunca recebe o erro de cota da fonte.
6. **Reinício não gasta cota.** A carga inicial no start só chama a fonte se o dado guardado estiver vencido.
7. **Exceção.** Tiles e imagens de mapa públicos, sem chave e sem cota (ex.: NASA GIBS), são carregados direto pelo navegador.

Cotas das fontes nos planos usados pelo BioScan (uso não comercial):

| Fonte | Limite do plano | Orçamento do BioScan | Forma de acesso |
|-------|-----------------|----------------------|-----------------|
| GNews (gratuito) | 100 requisições/dia (reinicia 00:00 UTC) | 48 agendadas, teto de 80/dia | Agendamento a cada 30 min |
| Open-Meteo (gratuito) | 10.000/dia, 5.000/hora, 600/min, contados pelo IP do servidor | Teto de 8.000/dia | Agendamento (pontos fixos) ou cache com TTL (coordenada do usuário) |
| OpenAQ v3 (`OPENAQ_API_KEY`) | 60/min, 2.000/hora por chave | Teto de 1.600/hora | Cache com TTL |
| NASA FIRMS (`MAP_KEY`) | 5.000 transações a cada 10 min (pedidos grandes contam como várias) | Teto de 4.000 a cada 10 min | Agendamento |
| Demais fontes (NOAA, NASA GISTEMP/EONET, USGS, INMET, GBIF, GFW, EPA, GLIMS, ESA) | Sem cota fixa publicada; uso justo | Intervalo mínimo definido no `SYNC_CONFIG` ou TTL do módulo | Agendamento ou cache com TTL |

### Como usar na prática

- **Delta / listagem parcial** — ideal quando a API só devolve **páginas**, **cursor**, **“últimos N”** ou **mudanças recentes**, sem garantir o conjunto completo.
- **Snapshot completo do âmbito** — quando consegues um pedido (ou sequência controlada) que cobre **100% das entidades** para um filtro bem definido (região, lista de ids, dataset).
- **Híbrido TTL + âmbito** — quando não tens snapshot barato nem eventos de remoção, mas queres **limpeza** e **sem apagar à torto** por causa da paginação.

### Sugestão de disciplina no projeto

Para cada integração (OpenAQ, GFW, USGS só leitura, etc.), num **comentário de módulo** ou numa linha na doc interna, regista:

- **Modo de reconciliação:** delta | snapshot | híbrido TTL.  
- **Âmbito:** o que indexa o cache (ex.: `queryHash` + bbox, ou `locationId` + parâmetro).  
- **Parâmetros:** TTL *T*, ou “full snapshot a cada N horas”.
- **Cota:** limite do plano da fonte e orçamento do BioScan (regra principal acima).

Assim evitas misturar regras entre serviços e manténs o comportamento **previsível** para o frontend.

### Implementação (`src/infrastructure/cache/`)

- Coleção **`proxy_cache_entries`** (Mongoose `ProxyCacheEntry`), funções `reconcileProxyScope`, `buildScopeKey`, `readScopePayloads`, tipos **`delta` \| `snapshot` \| `hybrid_ttl`** em `ProxyCacheTypes.ts`.
- **Exemplos:** OpenAQ `GET /api/openaq/locations` (`OpenAqLocationsCacheConfig.ts`); Open-Meteo (`OpenMeteoProxyCacheConfig.ts`); USGS (`UsgsEarthquakeProxyCacheConfig.ts`); GFW (`GlobalForestWatchProxyCacheConfig.ts`). Variáveis `.env` correspondentes documentadas em `.env.example`.
