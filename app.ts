import express from 'express';
import type { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

const UPDATED_MSU_KEY =
  'gw_linked_343_22c1e6da7ec575e9ac237b9ea8f1d6b6c67e9fbe60fba75643206011ec60da11';
const ENV_MSU_KEY = process.env.MSU_API_KEY?.trim();
const DEFAULT_MSU_KEY =
  ENV_MSU_KEY && !ENV_MSU_KEY.startsWith('gw_134122cebf')
    ? ENV_MSU_KEY
    : UPDATED_MSU_KEY;

app.use(express.json());

// In-memory cache for static layers & item metadata
let layerCache: Record<
  number,
  {
    layerId: number;
    layerType: string;
    layerName: string;
    groupName?: string;
    bossName?: string;
    difficulty?: string;
    minLevel?: number;
  }
> = {};
let layerCacheTime = 0;

const itemMetadataCache: Record<
  number,
  {
    itemId: number;
    itemName: string;
    iconImageUrl?: string;
    category?: string;
  }
> = {
  1: {
    itemId: 1,
    itemName: 'NESO',
    iconImageUrl: 'https://gamedatahub-static.msu.io/msu/platform/currency/neso.png',
    category: 'Currency',
  },
  1000: {
    itemId: 1000,
    itemName: 'Power Crystal',
    iconImageUrl: '',
    category: 'Currency',
  },
  4310401: {
    itemId: 4310401,
    itemName: 'Green Florin',
    iconImageUrl: 'https://api-static.msu.io/itemimages/icon/4310401.png',
    category: 'Exchange Currency',
  },
  4310402: {
    itemId: 4310402,
    itemName: 'Blue Florin',
    iconImageUrl: 'https://api-static.msu.io/itemimages/icon/4310402.png',
    category: 'Exchange Currency',
  },
  4310403: {
    itemId: 4310403,
    itemName: 'Red Florin',
    iconImageUrl: 'https://api-static.msu.io/itemimages/icon/4310403.png',
    category: 'Exchange Currency',
  },
  4310404: {
    itemId: 4310404,
    itemName: 'Gold Florin',
    iconImageUrl: 'https://api-static.msu.io/itemimages/icon/4310404.png',
    category: 'Exchange Currency',
  },
  2358005: {
    itemId: 2358005,
    itemName: 'Sealed Nodestone',
    iconImageUrl: 'https://api-static.msu.io/itemimages/icon/2358005.png',
    category: 'Nodestone',
  },
  4310199: {
    itemId: 4310199,
    itemName: 'Stigma Coin',
    iconImageUrl: 'https://api-static.msu.io/itemimages/icon/4310199.png',
    category: 'Exchange Coin',
  },
  4310156: {
    itemId: 4310156,
    itemName: 'AbsoLab Coin',
    iconImageUrl: 'https://api-static.msu.io/itemimages/icon/4310156.png',
    category: 'Exchange Coin',
  },
};

// Helper to get API Key (ignores revoked legacy key prefix if sent from stale browser storage)
function getMsuApiKey(req: Request): string {
  const headerKey = req.headers['x-nxopen-api-key'];
  if (typeof headerKey === 'string') {
    const trimmed = headerKey.trim();
    if (trimmed && !trimmed.startsWith('gw_134122cebf')) {
      return trimmed;
    }
  }
  return DEFAULT_MSU_KEY;
}

// Helper to make fetch requests to MSU OpenAPI with automatic backoff retry on HTTP 429
async function fetchMsu(
  url: string,
  apiKey: string,
  options: RequestInit = {},
  maxRetries = 3
) {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'x-nxopen-api-key': apiKey,
    ...((options.headers as Record<string, string>) || {}),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  let attempt = 0;
  let delayMs = 300;

  while (true) {
    attempt++;
    const response = await fetch(url, { ...options, headers });

    // Handle Rate Limiting (HTTP 429 - rps limit exceeded)
    if (response.status === 429 && attempt <= maxRetries) {
      const jitter = Math.floor(Math.random() * 120);
      await new Promise((resolve) => setTimeout(resolve, delayMs + jitter));
      delayMs *= 2;
      continue;
    }

    const text = await response.text();
    try {
      const data = JSON.parse(text);
      return { status: response.status, ok: response.ok, data, rawText: text };
    } catch {
      // In stream responses, text may contain multiple concatenated JSON lines
      return { status: response.status, ok: response.ok, data: null, rawText: text };
    }
  }
}

// Parse NDJSON or concatenated JSON stream chunks from stream endpoints
function parseStreamChunks(text: string): any[] {
  if (!text || !text.trim()) return [];
  const results: any[] = [];

  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  let parsedFromLines = false;
  for (const line of lines) {
    try {
      const parsed = JSON.parse(line);
      results.push(parsed);
      parsedFromLines = true;
    } catch {
      // not individual json lines
    }
  }

  if (!parsedFromLines) {
    // try splitting by {"result":
    const parts = text.split(/(?=\{"result"\s*:)/g);
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed);
        results.push(parsed);
      } catch {
        // ignore broken fragment
      }
    }
  }

  return results;
}

// Helper to check if a raffle event is a winning event
function isWinState(state?: string, prizes?: any[]): boolean {
  const upper = (state || '').toUpperCase();
  if (upper.includes('WIN') || upper.includes('CLAIM')) {
    return true;
  }
  if (Array.isArray(prizes)) {
    return prizes.some((p) => parseFloat(p.winCount?.value || '0') > 0);
  }
  return false;
}

const FLORIN_ITEM_IDS = new Set([4310401, 4310402, 4310403, 4310404]);
const COIN_ITEM_IDS = new Set([4310199, 4310156]);
const NODESTONE_ITEM_IDS = new Set([2358005]);

interface RewardItemCount {
  itemId: number;
  itemName: string;
  iconImageUrl?: string;
  amount: number;
}

function computeServerRewardSummary(histories: any[]) {
  let neso = 0;
  let powerCrystal = 0;
  let nodestoneTotal = 0;
  let florinTotal = 0;
  let coinTotal = 0;

  const nodestoneMap = new Map<number, RewardItemCount>();
  const florinMap = new Map<number, RewardItemCount>();
  const coinMap = new Map<number, RewardItemCount>();

  const addToMap = (
    map: Map<number, RewardItemCount>,
    itemId: number,
    itemName: string,
    iconImageUrl: string | undefined,
    amount: number
  ) => {
    const existing = map.get(itemId);
    if (existing) {
      existing.amount += amount;
      if (!existing.iconImageUrl && iconImageUrl) existing.iconImageUrl = iconImageUrl;
    } else {
      map.set(itemId, { itemId, itemName, iconImageUrl, amount });
    }
  };

  for (const h of histories) {
    if (!Array.isArray(h.prizes)) continue;
    for (const p of h.prizes) {
      const winVal = parseFloat(p.winCount?.value || '0');
      if (winVal <= 0) continue;
      const itemId = p.rewardKey?.itemId || 0;
      const itemName = (p.itemName || (itemId ? `Item #${itemId}` : 'Unknown')).trim();
      const lower = itemName.toLowerCase();

      if (itemId === 1 || lower === 'neso') {
        neso += winVal;
      } else if (itemId === 1000 || lower === 'power crystal') {
        powerCrystal += winVal;
      } else if (NODESTONE_ITEM_IDS.has(itemId) || lower.includes('nodestone')) {
        nodestoneTotal += winVal;
        addToMap(nodestoneMap, itemId, itemName, p.iconImageUrl, winVal);
      } else if (FLORIN_ITEM_IDS.has(itemId) || lower.includes('florin')) {
        florinTotal += winVal;
        addToMap(florinMap, itemId, itemName, p.iconImageUrl, winVal);
      } else if (COIN_ITEM_IDS.has(itemId) || lower.includes('coin')) {
        coinTotal += winVal;
        addToMap(coinMap, itemId, itemName, p.iconImageUrl, winVal);
      }
    }
  }

  const sortDesc = (a: RewardItemCount, b: RewardItemCount) => b.amount - a.amount;
  return {
    neso,
    powerCrystal,
    totalNesoPc: neso + powerCrystal,
    nodestoneTotal,
    nodestones: Array.from(nodestoneMap.values()).sort(sortDesc),
    florinTotal,
    florins: Array.from(florinMap.values()).sort(sortDesc),
    coinTotal,
    coins: Array.from(coinMap.values()).sort(sortDesc),
  };
}

// Resolve item metadata helper
async function getItemMetadata(itemId: number, apiKey: string) {
  if (itemMetadataCache[itemId]) {
    return itemMetadataCache[itemId];
  }

  if (itemId === 1) {
    const neso = {
      itemId: 1,
      itemName: 'NESO',
      iconImageUrl: 'https://gamedatahub-static.msu.io/msu/platform/currency/neso.png',
      category: 'Currency',
    };
    itemMetadataCache[1] = neso;
    return neso;
  }

  try {
    const url = `https://openapi.msu.io/v1rc1/gamemeta/items/${encodeURIComponent(String(itemId))}`;
    const result = await fetchMsu(url, apiKey, {}, 2);
    if (result.ok && result.data && result.data.data?.item) {
      const it = result.data.data.item;
      const meta = {
        itemId,
        itemName: it.common?.itemName || `Item #${itemId}`,
        iconImageUrl: it.image?.iconImageUrl || '',
        category: it.category?.label || '',
      };
      itemMetadataCache[itemId] = meta;
      return meta;
    }
  } catch {
    // Ignore fetch error
  }

  const fallback = {
    itemId,
    itemName: `Item #${itemId}`,
    iconImageUrl: '',
    category: '',
  };
  itemMetadataCache[itemId] = fallback;
  return fallback;
}

// Load static layer dictionaries
async function ensureLayerCache(apiKey: string) {
  const now = Date.now();
  // Cache for 6 hours
  if (Object.keys(layerCache).length > 0 && now - layerCacheTime < 6 * 3600 * 1000) {
    return layerCache;
  }

  try {
    const types = ['LAYER_TYPE_FIELD', 'LAYER_TYPE_BOSS', 'LAYER_TYPE_CONTENTS'];
    for (const layerType of types) {
      const res = await fetchMsu(
        'https://openapi.msu.io/v1rc1/msn/layers/static',
        apiKey,
        {
          method: 'POST',
          body: JSON.stringify({ layerDescs: [{ layerType }] }),
        },
        2
      );

      if (res.ok && res.data && res.data.data?.staticDatas) {
        for (const item of res.data.data.staticDatas) {
          const layerId = item.layerId;
          if (item.boss) {
            layerCache[layerId] = {
              layerId,
              layerType: item.layerType || 'LAYER_TYPE_BOSS',
              layerName:
                item.boss.raffleLayerName ||
                `[${item.boss.difficulty?.replace('DIFFICULTY_', '') || ''}] ${item.boss.bossName}`,
              bossName: item.boss.bossName,
              difficulty: item.boss.difficulty,
              minLevel: item.boss.minLevel,
            };
          } else if (item.field) {
            layerCache[layerId] = {
              layerId,
              layerType: item.layerType || 'LAYER_TYPE_FIELD',
              layerName: item.field.layerName || `Field Layer #${layerId}`,
              groupName: item.field.groupName,
              minLevel: item.field.minRecommendedLevel,
            };
          } else if (item.contents) {
            layerCache[layerId] = {
              layerId,
              layerType: item.layerType || 'LAYER_TYPE_CONTENTS',
              layerName:
                item.contents.raffleLayerName ||
                item.contents.layerName ||
                `Contents Layer #${layerId}`,
              groupName: item.contents.groupName,
              minLevel: item.contents.minLevel,
            };
          }
        }
      }
    }
    layerCacheTime = now;
  } catch (err) {
    console.warn('Failed to populate layer cache:', err);
  }

  return layerCache;
}

// Map HTTP statuses that upstream reverse proxies (e.g. nginx proxy_intercept_errors)
// overwrite with HTML error pages (/forbidden.html, /warmup.html) to safe JSON-preserving statuses.
function getProxySafeErrorStatus(upstreamStatus: number): number {
  if (!upstreamStatus || upstreamStatus < 400) return 502;
  if (upstreamStatus === 403) return 401;
  if (upstreamStatus === 502 || upstreamStatus === 503 || upstreamStatus === 504) return 500;
  return upstreamStatus;
}

function sendMsuProxyResponse(
  res: Response,
  result: { status: number; ok: boolean; data: any; rawText?: string }
) {
  if (result.ok && result.data && typeof result.data === 'object') {
    return res.status(result.status).json(result.data);
  }

  const upstreamStatus = result.status || 502;
  const safeStatus = result.ok ? result.status : getProxySafeErrorStatus(upstreamStatus);

  if (result.data && typeof result.data === 'object') {
    if (upstreamStatus === 403) {
      const upstreamMsg = result.data?.error?.message || 'invalid api key';
      return res.status(safeStatus).json({
        ...result.data,
        success: false,
        error: {
          ...(result.data.error || {}),
          code: 403,
          message: `API Key MSU ditolak (HTTP 403: ${upstreamMsg}). Silakan periksa atau reset API Key ke default.`,
        },
      });
    }
    return res.status(safeStatus).json(result.data);
  }

  const trimmed = (result.rawText || '').trim();
  const isHtml = trimmed.startsWith('<');
  const message =
    upstreamStatus === 503 || upstreamStatus === 502 || upstreamStatus === 504
      ? `Server MSU OpenAPI sedang maintenance / tidak tersedia (HTTP ${upstreamStatus}). Silakan coba lagi setelah update MSU selesai.`
      : isHtml
        ? `MSU OpenAPI mengembalikan respon HTML non-JSON (HTTP ${upstreamStatus}).`
        : trimmed || `Permintaan ke MSU OpenAPI gagal (HTTP ${upstreamStatus}).`;

  return res.status(safeStatus).json({
    success: false,
    error: {
      code: upstreamStatus,
      message,
    },
  });
}

// 1. Get Server Info
app.get('/api/msu/server', async (req: Request, res: Response) => {
  try {
    const apiKey = getMsuApiKey(req);
    const worldIds = req.query.world_id;
    let queryString = '';
    if (Array.isArray(worldIds)) {
      queryString = worldIds.map((id) => `world_id=${encodeURIComponent(String(id))}`).join('&');
    } else if (worldIds) {
      queryString = `world_id=${encodeURIComponent(String(worldIds))}`;
    } else {
      queryString = 'world_id=0&world_id=1';
    }

    const result = await fetchMsu(`https://openapi.msu.io/v1rc1/msn/server?${queryString}`, apiKey);
    return sendMsuProxyResponse(res, result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

// 2. Get Characters by Wallet Address
app.get('/api/msu/characters', async (req: Request, res: Response) => {
  try {
    const apiKey = getMsuApiKey(req);
    const walletAddress = (req.query.walletAddress as string || '').trim();
    if (!walletAddress) {
      return res.status(400).json({ success: false, error: { message: 'walletAddress query parameter is required' } });
    }

    const query = new URLSearchParams();
    if (req.query.cursor) query.set('cursor', String(req.query.cursor));
    if (req.query.size) query.set('size', String(req.query.size));
    if (req.query.name) query.set('name', String(req.query.name));
    if (req.query.isTradable !== undefined) query.set('isTradable', String(req.query.isTradable));

    const url = `https://openapi.msu.io/v1rc1/accounts/${encodeURIComponent(walletAddress)}/characters?${query.toString()}`;
    const result = await fetchMsu(url, apiKey);
    return sendMsuProxyResponse(res, result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

// 3. Get Active Character Raffle Information (before draw)
app.get('/api/msu/characters/:characterAssetKey/raffles', async (req: Request, res: Response) => {
  try {
    const apiKey = getMsuApiKey(req);
    const { characterAssetKey } = req.params;
    const walletAddress = (req.query.walletAddress as string || '').trim();

    const url = `https://openapi.msu.io/v1rc1/msn/characters/${encodeURIComponent(characterAssetKey)}/raffles?walletAddress=${encodeURIComponent(walletAddress)}`;
    const result = await fetchMsu(url, apiKey);
    return sendMsuProxyResponse(res, result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

// 4. Get Character Raffle History (single timestamp)
app.get('/api/msu/characters/:characterAssetKey/raffles/history', async (req: Request, res: Response) => {
  try {
    const apiKey = getMsuApiKey(req);
    const { characterAssetKey } = req.params;
    const walletAddress = (req.query.walletAddress as string || req.query.wallet_address as string || '').trim();
    const raffledAt = (req.query.raffledAt as string || req.query.raffled_at as string || '').trim();

    const url = `https://openapi.msu.io/v1rc1/msn/characters/${encodeURIComponent(characterAssetKey)}/raffles/history?wallet_address=${encodeURIComponent(walletAddress)}&raffled_at=${encodeURIComponent(raffledAt)}`;
    const result = await fetchMsu(url, apiKey);
    return sendMsuProxyResponse(res, result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

// 5. Stream Character Raffle History (with date interval up to 30 days)
app.get('/api/msu/characters/:characterAssetKey/raffles/history/stream', async (req: Request, res: Response) => {
  try {
    const apiKey = getMsuApiKey(req);
    const { characterAssetKey } = req.params;
    const walletAddress = (req.query.walletAddress as string || '').trim();
    const from = (req.query.from as string || '').trim();
    const to = (req.query.to as string || '').trim();

    const query = new URLSearchParams();
    if (walletAddress) query.set('walletAddress', walletAddress);
    if (from) query.set('raffledAtInterval.from', from);
    if (to) query.set('raffledAtInterval.to', to);

    const url = `https://openapi.msu.io/v1rc1/msn/characters/${encodeURIComponent(characterAssetKey)}/raffles/history/stream?${query.toString()}`;
    const result = await fetchMsu(url, apiKey);

    let allHistories: any[] = [];
    if (result.ok) {
      if (typeof result.rawText === 'string') {
        const chunks = parseStreamChunks(result.rawText);
        for (const chunk of chunks) {
          if (chunk.result?.histories && Array.isArray(chunk.result.histories)) {
            allHistories.push(...chunk.result.histories);
          } else if (chunk.data?.histories && Array.isArray(chunk.data.histories)) {
            allHistories.push(...chunk.data.histories);
          }
        }
      } else if (result.data) {
        if (result.data.data?.histories) {
          allHistories = result.data.data.histories;
        } else if (result.data.result?.histories) {
          allHistories = result.data.result.histories;
        }
      }

      // Enrich with layer information
      const layerMap = await ensureLayerCache(apiKey);
      allHistories = allHistories.map((h) => {
        const layerInfo =
          layerMap[h.layerId] || {
            layerId: h.layerId,
            layerType: h.layerId >= 500000 ? 'LAYER_TYPE_SPECIAL' : 'LAYER_TYPE_CONTENTS',
            layerName:
              h.layerId >= 500000
                ? `Special Equipment Raffle #${h.layerId}`
                : `Raffle Stage #${h.layerId}`,
          };
        return {
          ...h,
          layerInfo,
        };
      });

      res.json({
        success: true,
        data: {
          walletAddress,
          characterAssetKey,
          histories: allHistories,
          total: allHistories.length,
          updatedAt: new Date().toISOString(),
        },
      });
    } else {
      return sendMsuProxyResponse(res, result);
    }
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

// 6. Get Item Metadata (Item Name, Icon, Description)
app.get('/api/msu/items/:itemId', async (req: Request, res: Response) => {
  try {
    const apiKey = getMsuApiKey(req);
    const itemId = Number(req.params.itemId);

    if (itemMetadataCache[itemId]) {
      return res.json({ success: true, data: itemMetadataCache[itemId] });
    }

    const meta = await getItemMetadata(itemId, apiKey);
    return res.json({ success: true, data: meta });
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

// 7. Get Layer Static Data
app.post('/api/msu/layers/static', async (req: Request, res: Response) => {
  try {
    const apiKey = getMsuApiKey(req);
    const layers = await ensureLayerCache(apiKey);
    res.json({ success: true, data: { layers: Object.values(layers) } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

// 8. Single Character Instant Refresh
app.get('/api/msu/characters/:characterAssetKey/refresh-single', async (req: Request, res: Response) => {
  try {
    const apiKey = getMsuApiKey(req);
    const { characterAssetKey } = req.params;
    const walletAddress = (req.query.walletAddress as string || '').trim();
    const days = Number(req.query.days) || 30;

    const now = new Date();
    const fromDate = new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
    const toDate = now.toISOString();

    const layerMap = await ensureLayerCache(apiKey);

    // 1. Fetch active
    let activeRaffles: any[] = [];
    const activeUrl = `https://openapi.msu.io/v1rc1/msn/characters/${encodeURIComponent(characterAssetKey)}/raffles?walletAddress=${encodeURIComponent(walletAddress)}`;
    const activeRes = await fetchMsu(activeUrl, apiKey, {}, 2);
    if (activeRes.ok && activeRes.data && activeRes.data.data?.informations) {
      activeRaffles = (activeRes.data.data.informations || []).map((info: any) => ({
        ...info,
        layerInfo: layerMap[info.layerId] || null,
      }));
    }

    // 2. Fetch history stream
    let raffleHistories: any[] = [];
    const query = new URLSearchParams({
      walletAddress,
      'raffledAtInterval.from': fromDate,
      'raffledAtInterval.to': toDate,
    });
    const streamUrl = `https://openapi.msu.io/v1rc1/msn/characters/${encodeURIComponent(characterAssetKey)}/raffles/history/stream?${query.toString()}`;
    const streamRes = await fetchMsu(streamUrl, apiKey, {}, 3);

    if (streamRes.ok) {
      let extracted: any[] = [];
      const textToParse = streamRes.rawText || '';
      const chunks = parseStreamChunks(textToParse);
      if (chunks.length > 0) {
        for (const ch of chunks) {
          if (ch.result?.histories && Array.isArray(ch.result.histories)) {
            extracted.push(...ch.result.histories);
          } else if (ch.data?.histories && Array.isArray(ch.data.histories)) {
            extracted.push(...ch.data.histories);
          }
        }
      } else if (streamRes.data?.data?.histories) {
        extracted = streamRes.data.data.histories;
      } else if (streamRes.data?.result?.histories) {
        extracted = streamRes.data.result.histories;
      }

      raffleHistories = extracted.map((h: any) => {
        const layerInfo =
          layerMap[h.layerId] || {
            layerId: h.layerId,
            layerType: h.layerId >= 500000 ? 'LAYER_TYPE_SPECIAL' : 'LAYER_TYPE_CONTENTS',
            layerName:
              h.layerId >= 500000
                ? `Special Equipment Raffle #${h.layerId}`
                : `Raffle Stage #${h.layerId}`,
          };
        return {
          ...h,
          characterAssetKey,
          layerInfo,
        };
      });
    }

    // Enrich prizes
    for (const h of raffleHistories) {
      if (Array.isArray(h.prizes)) {
        for (const p of h.prizes) {
          const itemId = p.rewardKey?.itemId;
          if (itemId) {
            const meta = await getItemMetadata(itemId, apiKey);
            p.itemName = meta.itemName;
            p.iconImageUrl = meta.iconImageUrl;
          }
        }
      }
    }

    // Calculate stats
    let totalWins = 0;
    let totalLosses = 0;
    let totalClaimed = 0;
    let totalClaimable = 0;
    let totalNesoWon = 0;
    let prizesWonCount = 0;

    for (const h of raffleHistories) {
      const state = (h.state || '').toUpperCase();
      const isWin = isWinState(state, h.prizes);

      if (isWin) {
        totalWins++;
        if (state.includes('CLAIMED')) totalClaimed++;
        if (state.includes('CLAIMABLE')) totalClaimable++;
      } else if (state.includes('LOSE')) {
        totalLosses++;
      }

      if (Array.isArray(h.prizes)) {
        for (const p of h.prizes) {
          const winVal = parseFloat(p.winCount?.value || '0');
          if (winVal > 0) {
            prizesWonCount++;
            if (p.rewardKey?.itemId === 1) {
              totalNesoWon += winVal;
            }
          }
        }
      }
    }

    const totalParticipations = raffleHistories.length;
    const winRatePercent = totalParticipations > 0 ? (totalWins / totalParticipations) * 100 : 0;
    const rewardSummary = computeServerRewardSummary(raffleHistories);

    res.json({
      success: true,
      data: {
        characterAssetKey,
        activeRaffles,
        raffleHistories,
        stats: {
          totalParticipations,
          totalWins,
          totalLosses,
          totalClaimed,
          totalClaimable,
          winRatePercent: Number(winRatePercent.toFixed(1)),
          totalNesoWon,
          prizesWonCount,
          activeRaffleCount: activeRaffles.length,
          rewardSummary,
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

// 9. Batch Aggregator for Entire Wallet with Pacing & 429 Prevention
app.post('/api/msu/batch-wallet-raffles', async (req: Request, res: Response) => {
  try {
    const apiKey = getMsuApiKey(req);
    const { walletAddress, characters = [], fromDate, toDate } = req.body;

    if (!walletAddress) {
      return res.status(400).json({ success: false, error: { message: 'walletAddress is required' } });
    }

    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const from = fromDate || thirtyDaysAgo.toISOString();
    const to = toDate || now.toISOString();

    const layerMap = await ensureLayerCache(apiKey);

    const results: Array<{
      characterAssetKey: string;
      characterName: string;
      characterData: any;
      tokenId?: string;
      categoryNo?: number;
      activeRaffles: any[];
      raffleHistories: any[];
      stats: {
        totalParticipations: number;
        totalWins: number;
        totalLosses: number;
        totalClaimed: number;
        totalClaimable: number;
        winRatePercent: number;
        totalNesoWon: number;
        prizesWonCount: number;
        activeRaffleCount: number;
      };
      error?: string;
    }> = [];

    const allAggregatedEvents: any[] = [];
    const uniqueItemIds = new Set<number>();

    // Process characters in paced batches of 2 at a time to strictly respect MSU RPS limits
    const chunkSize = 2;
    for (let i = 0; i < characters.length; i += chunkSize) {
      const chunk = characters.slice(i, i + chunkSize);
      const chunkPromises = chunk.map(async (char: any) => {
        const assetKey = char.assetKey;
        const charName = char.name;

        let activeRaffles: any[] = [];
        let raffleHistories: any[] = [];
        let charError: string | undefined;

        try {
          // 1. Fetch active raffle participation
          const activeUrl = `https://openapi.msu.io/v1rc1/msn/characters/${encodeURIComponent(assetKey)}/raffles?walletAddress=${encodeURIComponent(walletAddress)}`;
          const activeRes = await fetchMsu(activeUrl, apiKey, {}, 3);
          if (activeRes.ok && activeRes.data && activeRes.data.data?.informations) {
            activeRaffles = (activeRes.data.data.informations || []).map((info: any) => ({
              ...info,
              layerInfo: layerMap[info.layerId] || null,
            }));
          }

          // 2. Fetch history stream
          const query = new URLSearchParams({
            walletAddress,
            'raffledAtInterval.from': from,
            'raffledAtInterval.to': to,
          });
          const streamUrl = `https://openapi.msu.io/v1rc1/msn/characters/${encodeURIComponent(assetKey)}/raffles/history/stream?${query.toString()}`;
          const streamRes = await fetchMsu(streamUrl, apiKey, {}, 4);

          if (streamRes.ok) {
            let extracted: any[] = [];
            const textToParse = streamRes.rawText || '';
            const chunks = parseStreamChunks(textToParse);
            if (chunks.length > 0) {
              for (const ch of chunks) {
                if (ch.result?.histories && Array.isArray(ch.result.histories)) {
                  extracted.push(...ch.result.histories);
                } else if (ch.data?.histories && Array.isArray(ch.data.histories)) {
                  extracted.push(...ch.data.histories);
                }
              }
            } else if (streamRes.data?.data?.histories) {
              extracted = streamRes.data.data.histories;
            } else if (streamRes.data?.result?.histories) {
              extracted = streamRes.data.result.histories;
            }

            raffleHistories = extracted.map((h: any) => {
              const layerInfo =
                layerMap[h.layerId] || {
                  layerId: h.layerId,
                  layerType: h.layerId >= 500000 ? 'LAYER_TYPE_SPECIAL' : 'LAYER_TYPE_CONTENTS',
                  layerName:
                    h.layerId >= 500000
                      ? `Special Equipment Raffle #${h.layerId}`
                      : `Raffle Stage #${h.layerId}`,
                };
              return {
                ...h,
                characterAssetKey: assetKey,
                characterName: charName,
                layerInfo,
              };
            });

            // Collect item IDs for batch metadata enrichment
            for (const h of raffleHistories) {
              if (Array.isArray(h.prizes)) {
                for (const p of h.prizes) {
                  if (p.rewardKey?.itemId && p.rewardKey.itemId !== 1) {
                    uniqueItemIds.add(p.rewardKey.itemId);
                  }
                }
              }
            }
          }
          if (activeRes.status === 403 || streamRes.status === 403) {
            charError = 'API Key MSU ditolak (HTTP 403).';
          }
        } catch (e: any) {
          charError = e.message;
        }

        // Calculate statistics for this character
        let totalWins = 0;
        let totalLosses = 0;
        let totalClaimed = 0;
        let totalClaimable = 0;
        let totalNesoWon = 0;
        let prizesWonCount = 0;

        for (const h of raffleHistories) {
          const state = (h.state || '').toUpperCase();
          const isWin = isWinState(state, h.prizes);

          if (isWin) {
            totalWins++;
            if (state.includes('CLAIMED')) totalClaimed++;
            if (state.includes('CLAIMABLE')) totalClaimable++;
          } else if (state.includes('LOSE')) {
            totalLosses++;
          }

          if (Array.isArray(h.prizes)) {
            for (const p of h.prizes) {
              const winVal = parseFloat(p.winCount?.value || '0');
              if (winVal > 0) {
                prizesWonCount++;
                if (p.rewardKey?.itemId === 1) {
                  totalNesoWon += winVal;
                }
              }
            }
          }

          // Push into aggregated events flat list
          allAggregatedEvents.push({
            ...h,
            characterAssetKey: assetKey,
            characterName: charName,
            characterLevel: char.data?.level,
            characterJob: char.data?.jobCode,
            characterImage: char.data?.imageUrl,
          });
        }

        const totalParticipations = raffleHistories.length;
        const winRatePercent = totalParticipations > 0 ? (totalWins / totalParticipations) * 100 : 0;

        return {
          characterAssetKey: assetKey,
          characterName: charName,
          characterData: char.data || {},
          tokenId: char.tokenId,
          categoryNo: char.categoryNo,
          activeRaffles,
          raffleHistories,
          stats: {
            totalParticipations,
            totalWins,
            totalLosses,
            totalClaimed,
            totalClaimable,
            winRatePercent: Number(winRatePercent.toFixed(1)),
            totalNesoWon,
            prizesWonCount,
            activeRaffleCount: activeRaffles.length,
          },
          error: charError,
        };
      });

      const chunkResults = await Promise.all(chunkPromises);
      results.push(...chunkResults);

      // Pacing delay between character chunks
      if (i + chunkSize < characters.length) {
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
    }

    if (results.length > 0 && results.every((r) => r.error?.includes('403'))) {
      return res.status(401).json({
        success: false,
        error: {
          code: 403,
          message:
            'API Key MSU ditolak (HTTP 403). Silakan periksa atau reset API Key ke default.',
        },
      });
    }

    // Batch resolve all unique item IDs collected across all characters
    for (const itemId of Array.from(uniqueItemIds)) {
      await getItemMetadata(itemId, apiKey);
      // Small delay between item meta fetches to prevent bursts
      await new Promise((r) => setTimeout(r, 60));
    }

    // Enrich all prizes across events and characters with cached metadata
    const applyItemMeta = (itemPrize: any) => {
      const id = itemPrize.rewardKey?.itemId;
      if (id && itemMetadataCache[id]) {
        itemPrize.itemName = itemMetadataCache[id].itemName;
        itemPrize.iconImageUrl = itemMetadataCache[id].iconImageUrl;
      }
    };

    for (const char of results) {
      for (const h of char.raffleHistories) {
        if (Array.isArray(h.prizes)) {
          h.prizes.forEach(applyItemMeta);
        }
      }
      (char.stats as any).rewardSummary = computeServerRewardSummary(char.raffleHistories);
    }
    for (const evt of allAggregatedEvents) {
      if (Array.isArray(evt.prizes)) {
        evt.prizes.forEach(applyItemMeta);
      }
    }

    // Sort all aggregated events by raffledAt descending
    allAggregatedEvents.sort((a, b) => {
      const timeA = new Date(a.raffledAt || 0).getTime();
      const timeB = new Date(b.raffledAt || b.clearedAt || 0).getTime();
      return timeB - timeA;
    });

    // Compute wallet-wide aggregate stats
    const walletRewardSummary = computeServerRewardSummary(allAggregatedEvents);
    const walletStats = {
      totalCharacters: characters.length,
      charactersWithHistory: results.filter((r) => r.stats.totalParticipations > 0).length,
      totalParticipations: results.reduce((acc, r) => acc + r.stats.totalParticipations, 0),
      totalWins: results.reduce((acc, r) => acc + r.stats.totalWins, 0),
      totalLosses: results.reduce((acc, r) => acc + r.stats.totalLosses, 0),
      totalClaimed: results.reduce((acc, r) => acc + r.stats.totalClaimed, 0),
      totalClaimable: results.reduce((acc, r) => acc + r.stats.totalClaimable, 0),
      totalNesoWon: results.reduce((acc, r) => acc + r.stats.totalNesoWon, 0),
      totalActiveRaffles: results.reduce((acc, r) => acc + r.stats.activeRaffleCount, 0),
      overallWinRate: 0,
      rewardSummary: walletRewardSummary,
    };
    if (walletStats.totalParticipations > 0) {
      walletStats.overallWinRate = Number(
        ((walletStats.totalWins / walletStats.totalParticipations) * 100).toFixed(1)
      );
    }

    res.json({
      success: true,
      data: {
        walletAddress,
        interval: { from, to },
        walletStats,
        characters: results,
        events: allAggregatedEvents,
        aggregatedAt: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

// 10. Get Henesys L1 NXPC In/Out Flow & Live Balances (for Balik Modal / ROI)
const HENESYS_NESO_SWAP_CONTRACT = '0x07e49ad54fcd23f6e7b911c2068f0148d1827c08';

function weiStringToNumber(weiStr: string | bigint, decimals = 18): number {
  try {
    const val = typeof weiStr === 'bigint' ? weiStr : BigInt(weiStr || '0');
    if (val === 0n) return 0;
    const scaleDown = decimals > 6 ? BigInt(10) ** BigInt(decimals - 6) : 1n;
    const scaled = val / scaleDown;
    return Number(scaled) / (decimals > 6 ? 1_000_000 : 10 ** decimals);
  } catch {
    return 0;
  }
}

async function fetchRoutescanPages(action: 'txlist' | 'txlistinternal', address: string) {
  const all: any[] = [];
  const offset = 1000;
  for (let page = 1; page <= 5; page++) {
    const url = `https://api.routescan.io/v2/network/mainnet/evm/68414/etherscan/api?module=account&action=${action}&address=${encodeURIComponent(address)}&page=${page}&offset=${offset}&sort=desc`;
    const resp = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!resp.ok) break;
    const json: any = await resp.json();
    const list = Array.isArray(json?.result) ? json.result : [];
    all.push(...list);
    if (list.length < offset) break;
  }
  return all;
}

app.get('/api/msu/nxpc-flow', async (req: Request, res: Response) => {
  try {
    const walletAddress = ((req.query.walletAddress as string) || '').trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(walletAddress)) {
      return res.status(400).json({
        success: false,
        error: { message: 'Alamat wallet EVM tidak valid (harus format 0x... 40 hex).' },
      });
    }

    const fromRaw = ((req.query.from as string) || '').trim();
    const toRaw = ((req.query.to as string) || '').trim();
    const fromSec = fromRaw ? Math.floor(new Date(fromRaw).getTime() / 1000) : null;
    const toSec = toRaw ? Math.floor(new Date(toRaw).getTime() / 1000) : null;
    const addrLower = walletAddress.toLowerCase();
    const apiKey = getMsuApiKey(req);

    const [normalTxs, internalTxs, rpcBalRes, nesoBalRes] = await Promise.all([
      fetchRoutescanPages('txlist', walletAddress).catch(() => []),
      fetchRoutescanPages('txlistinternal', walletAddress).catch(() => []),
      fetch('https://henesys-rpc.msu.io', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          method: 'eth_getBalance',
          params: [walletAddress, 'latest'],
          id: 1,
        }),
      })
        .then((r) => r.json())
        .catch(() => null),
      fetchMsu(
        `https://openapi.msu.io/v1rc1/accounts/${encodeURIComponent(walletAddress)}/neso`,
        apiKey,
        {},
        2
      ).catch(() => null),
    ]);

    let minTs = Infinity;
    let maxTs = 0;

    let totalInWei = 0n;
    let totalOutWei = 0n;
    let totalGasWei = 0n;
    let contractInWei = 0n;
    let contractOutWei = 0n;
    let transferInWei = 0n;
    let transferOutWei = 0n;
    let swapInWei = 0n;
    let swapOutWei = 0n;
    let inCount = 0;
    let outCount = 0;

    const transactions: any[] = [];
    const seenInternalKeys = new Set<string>();

    const inRange = (ts: number) => {
      if (fromSec !== null && !Number.isNaN(fromSec) && ts < fromSec) return false;
      if (toSec !== null && !Number.isNaN(toSec) && ts > toSec) return false;
      return true;
    };

    for (const t of normalTxs) {
      const ts = Number(t.timeStamp || 0);
      if (ts > 0) {
        if (ts < minTs) minTs = ts;
        if (ts > maxTs) maxTs = ts;
      }
      if (!inRange(ts)) continue;

      const from = (t.from || '').toLowerCase();
      const to = (t.to || '').toLowerCase();
      const gasWei =
        from === addrLower ? BigInt(t.gasUsed || '0') * BigInt(t.gasPrice || '0') : 0n;
      totalGasWei += gasWei;

      if (t.isError === '1') continue;
      const valWei = BigInt(t.value || '0');
      if (valWei <= 0n || from === to) continue;

      const isIn = to === addrLower;
      const isOut = from === addrLower;
      if (!isIn && !isOut) continue;

      const counterparty = isIn ? from : to;
      // Do NOT count Swap NXPC <-> NESO as IN or OUT
      if (counterparty === HENESYS_NESO_SWAP_CONTRACT) {
        if (isIn) swapInWei += valWei;
        else swapOutWei += valWei;
        continue;
      }

      const isPlainTransfer = !t.input || t.input === '0x';
      const fnName = (t.functionName || '').split('(')[0] || undefined;

      let category = '';
      let activityLabel = '';
      if (isIn) {
        totalInWei += valWei;
        inCount++;
        if (isPlainTransfer) {
          transferInWei += valWei;
          category = 'TRANSFER_IN';
          activityLabel = 'Transfer Masuk';
        } else {
          contractInWei += valWei;
          category = 'CONTRACT_IN';
          activityLabel = 'Contract IN';
        }
      } else {
        totalOutWei += valWei;
        outCount++;
        if (isPlainTransfer) {
          transferOutWei += valWei;
          category = 'TRANSFER_OUT';
          activityLabel = 'Transfer Keluar';
        } else {
          contractOutWei += valWei;
          category = 'CONTRACT_OUT';
          activityLabel = fnName ? `Contract OUT (${fnName})` : 'Contract OUT';
        }
      }

      transactions.push({
        hash: t.hash,
        blockNumber: String(t.blockNumber || ''),
        timestamp: ts,
        isoTime: new Date(ts * 1000).toISOString(),
        direction: isIn ? 'IN' : 'OUT',
        category,
        activityLabel,
        amountNxpc: weiStringToNumber(valWei),
        gasFeeNxpc: weiStringToNumber(gasWei),
        from: t.from,
        to: t.to,
        counterparty,
        source: 'tx',
        functionName: fnName,
      });
    }

    for (const it of internalTxs) {
      const ts = Number(it.timeStamp || 0);
      if (ts > 0) {
        if (ts < minTs) minTs = ts;
        if (ts > maxTs) maxTs = ts;
      }
      if (!inRange(ts) || it.isError === '1') continue;

      const valWei = BigInt(it.value || '0');
      const from = (it.from || '').toLowerCase();
      const to = (it.to || '').toLowerCase();
      if (valWei <= 0n || from === to) continue;

      const dedupKey = `${it.hash}:${it.traceId || ''}:${from}:${to}:${valWei.toString()}`;
      if (seenInternalKeys.has(dedupKey)) continue;
      seenInternalKeys.add(dedupKey);

      const isIn = to === addrLower;
      const isOut = from === addrLower;
      if (!isIn && !isOut) continue;

      const counterparty = isIn ? from : to;
      // Do NOT count Swap NESO <-> NXPC internal withdrawals as IN or OUT
      if (counterparty === HENESYS_NESO_SWAP_CONTRACT) {
        if (isIn) swapInWei += valWei;
        else swapOutWei += valWei;
        continue;
      }

      let category = '';
      let activityLabel = '';
      if (isIn) {
        totalInWei += valWei;
        contractInWei += valWei;
        inCount++;
        category = 'CONTRACT_IN';
        activityLabel = 'Contract IN';
      } else {
        totalOutWei += valWei;
        contractOutWei += valWei;
        outCount++;
        category = 'CONTRACT_OUT';
        activityLabel = 'Contract OUT';
      }

      transactions.push({
        hash: it.hash,
        blockNumber: String(it.blockNumber || ''),
        timestamp: ts,
        isoTime: new Date(ts * 1000).toISOString(),
        direction: isIn ? 'IN' : 'OUT',
        category,
        activityLabel,
        amountNxpc: weiStringToNumber(valWei),
        gasFeeNxpc: 0,
        from: it.from,
        to: it.to,
        counterparty,
        source: 'internal',
      });
    }

    transactions.sort((a, b) => b.timestamp - a.timestamp);

    // Parse live balances
    let nxpcBalance = 0;
    if (rpcBalRes?.result) {
      nxpcBalance = weiStringToNumber(BigInt(rpcBalRes.result));
    }

    let onchainNeso = 0;
    let offchainNeso = 0;
    if (nesoBalRes?.ok && nesoBalRes?.data?.data) {
      onchainNeso = weiStringToNumber(nesoBalRes.data.data.onchainNeso || '0');
      offchainNeso = weiStringToNumber(nesoBalRes.data.data.offchainNeso || '0');
    }
    const totalNeso = onchainNeso + offchainNeso;
    const nesoEquivalentNxpc = totalNeso / 100_000;

    const totalIn = weiStringToNumber(totalInWei);
    const totalOut = weiStringToNumber(totalOutWei);

    return res.json({
      success: true,
      data: {
        walletAddress,
        interval: {
          from: fromRaw || null,
          to: toRaw || null,
        },
        summary: {
          totalIn,
          totalOut,
          netFlow: totalIn - totalOut,
          totalGasOut: weiStringToNumber(totalGasWei),
          contractIn: weiStringToNumber(contractInWei),
          contractOut: weiStringToNumber(contractOutWei),
          transferIn: weiStringToNumber(transferInWei),
          transferOut: weiStringToNumber(transferOutWei),
          swapIn: weiStringToNumber(swapInWei),
          swapOut: weiStringToNumber(swapOutWei),
          externalIn: totalIn,
          externalOut: totalOut,
          inCount,
          outCount,
          txCount: transactions.length,
        },
        balances: {
          nxpcBalance,
          onchainNeso,
          offchainNeso,
          totalNeso,
          nesoEquivalentNxpc,
          totalLiquidNxpc: nxpcBalance + nesoEquivalentNxpc,
        },
        meta: {
          totalRawNormalTxs: normalTxs.length,
          totalRawInternalTxs: internalTxs.length,
          earliestTxAt: minTs !== Infinity ? new Date(minTs * 1000).toISOString() : null,
          latestTxAt: maxTs > 0 ? new Date(maxTs * 1000).toISOString() : null,
        },
        transactions,
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: { message: err.message || 'Gagal mengambil data arus NXPC wallet.' },
    });
  }
});

// 11. Get Henesys L1 NESO Spend (Marketplace & Enhancement) for a Date Period
const HENESYS_TREASURY_CONTRACT = '0xcde2de9d407e0a7d07da78ca96184333d9fdc602';
const HENESYS_NESO_MINT_DISTRIBUTOR = '0x18dcf168258bd4794d99992581dd74677d4ff5bf';
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

// Verified Henesys L1 method selectors for NESO ERC-20 transfers
const MKT_NFT_METHOD = '0xa8c7e7e6'; // Marketplace v2 ERC-721 trade
const MKT_FT_METHOD = '0x73af965b'; // Marketplace v2 ERC-1155 batch/stackable trade
const MKT_OFFER_METHOD = '0x519557e6'; // Marketplace offer/order settlement
const ENHANCEMENT_METHOD = '0x443c7b07'; // 0x9f3bd14e... Enhancement / in-game system sink
const BATCH_EXEC_METHOD = '0xb7bfc7ae'; // Batch executor (enhancement sink OUT / game NESO mint IN)
const SWAP_WITHDRAW_METHOD = '0x2e1a7d4d'; // NextMeso withdraw (NESO -> NXPC)
const FORWARDER_EXEC_METHOD = '0x7c1cd2b0'; // NextForwarder execute (gasless NESO -> NXPC burn)
const ERC20_TRANSFER_METHOD = '0xa9059cbb'; // Plain ERC-20 transfer

async function fetchRoutescanTokenTxPages(
  address: string,
  stopBeforeSec: number | null,
  maxPages = 15
) {
  const all: any[] = [];
  const offset = 1000;
  let truncated = false;

  for (let page = 1; page <= maxPages; page++) {
    const url = `https://api.routescan.io/v2/network/mainnet/evm/68414/etherscan/api?module=account&action=tokentx&contractaddress=${HENESYS_NESO_SWAP_CONTRACT}&address=${encodeURIComponent(address)}&page=${page}&offset=${offset}&sort=desc`;
    const resp = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!resp.ok) break;
    const json: any = await resp.json();
    const list = Array.isArray(json?.result) ? json.result : [];
    if (list.length === 0) break;
    all.push(...list);

    if (list.length < offset) break;
    if (stopBeforeSec !== null && !Number.isNaN(stopBeforeSec)) {
      const oldestInPage = Number(list[list.length - 1]?.timeStamp || 0);
      if (oldestInPage > 0 && oldestInPage < stopBeforeSec) {
        break;
      }
    }
    if (page === maxPages) {
      truncated = true;
    }
  }
  return { transfers: all, truncated };
}

app.get('/api/msu/neso-spend', async (req: Request, res: Response) => {
  try {
    const walletAddress = ((req.query.walletAddress as string) || '').trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(walletAddress)) {
      return res.status(400).json({
        success: false,
        error: { message: 'Alamat wallet EVM tidak valid (harus format 0x... 40 hex).' },
      });
    }

    const fromRaw = ((req.query.from as string) || '').trim();
    const toRaw = ((req.query.to as string) || '').trim();
    const fromSec = fromRaw ? Math.floor(new Date(fromRaw).getTime() / 1000) : null;
    const toSec = toRaw ? Math.floor(new Date(toRaw).getTime() / 1000) : null;
    const includeAllTimeMint = req.query.allTimeMint !== 'false';
    const addrLower = walletAddress.toLowerCase();
    const apiKey = getMsuApiKey(req);

    const [{ transfers, truncated }, rpcBalRes, nesoBalRes] = await Promise.all([
      fetchRoutescanTokenTxPages(walletAddress, includeAllTimeMint ? null : fromSec, 15),
      fetch('https://henesys-rpc.msu.io', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          method: 'eth_getBalance',
          params: [walletAddress, 'latest'],
          id: 1,
        }),
      })
        .then((r) => r.json())
        .catch(() => null),
      fetchMsu(
        `https://openapi.msu.io/v1rc1/accounts/${encodeURIComponent(walletAddress)}/neso`,
        apiKey,
        {},
        2
      ).catch(() => null),
    ]);

    let nxpcBalance = 0;
    if (rpcBalRes?.result) {
      try {
        nxpcBalance = weiStringToNumber(BigInt(rpcBalRes.result));
      } catch {
        nxpcBalance = 0;
      }
    }
    let onchainNeso = 0;
    let offchainNeso = 0;
    if (nesoBalRes?.ok && nesoBalRes?.data?.data) {
      onchainNeso = weiStringToNumber(nesoBalRes.data.data.onchainNeso || '0');
      offchainNeso = weiStringToNumber(nesoBalRes.data.data.offchainNeso || '0');
    }
    const totalNesoBalance = onchainNeso + offchainNeso;
    const nesoEquivalentNxpc = totalNesoBalance / 100_000;

    let minTs = Infinity;
    let maxTs = 0;

    // All-time & period game-minted NESO accumulator
    // (0xb7bfc7ae IN from 0x18dcf168258bd4794d99992581dd74677d4ff5bf)
    // Excludes NXPC->NESO swaps (0xd0e30db0 from 0x0), marketplace sales, and plain transfers.
    let allTimeMintedWei = 0n;
    let allTimeMintedCount = 0;
    let firstMintTs = Infinity;
    let lastMintTs = 0;
    let periodMintedWei = 0n;
    let periodMintedCount = 0;
    const mintedTransactions: Array<{
      hash: string;
      timestamp: number;
      isoTime: string;
      amountNeso: number;
    }> = [];

    const inRange = (ts: number) => {
      if (fromSec !== null && !Number.isNaN(fromSec) && ts < fromSec) return false;
      if (toSec !== null && !Number.isNaN(toSec) && ts > toSec) return false;
      return true;
    };

    // Group NESO transfers in range by tx hash to properly account for
    // multi-recipient Marketplace batch buys (95% seller + 5% treasury fee)
    // and Marketplace sales (IN gross + 5% OUT seller fee).
    interface GroupedTx {
      hash: string;
      blockNumber: string;
      timestamp: number;
      methodId: string;
      functionName: string;
      inWei: bigint;
      outToTreasuryWei: bigint;
      outToBurnWei: bigint;
      outToOtherWei: bigint;
      counterparties: Set<string>;
      transferCount: number;
    }

    const groups = new Map<string, GroupedTx>();

    for (const t of transfers) {
      if ((t.contractAddress || '').toLowerCase() !== HENESYS_NESO_SWAP_CONTRACT) continue;
      const ts = Number(t.timeStamp || 0);
      if (ts > 0) {
        if (ts < minTs) minTs = ts;
        if (ts > maxTs) maxTs = ts;
      }

      const from = (t.from || '').toLowerCase();
      const to = (t.to || '').toLowerCase();
      const methodId = (t.methodId || '').toLowerCase();
      const valWei = BigInt(t.value || '0');
      if (valWei <= 0n || from === to) continue;

      const isInRange = inRange(ts);

      if (
        to === addrLower &&
        from === HENESYS_NESO_MINT_DISTRIBUTOR &&
        methodId === BATCH_EXEC_METHOD
      ) {
        allTimeMintedWei += valWei;
        allTimeMintedCount++;
        if (ts > 0) {
          if (ts < firstMintTs) firstMintTs = ts;
          if (ts > lastMintTs) lastMintTs = ts;
        }
        if (isInRange) {
          periodMintedWei += valWei;
          periodMintedCount++;
          mintedTransactions.push({
            hash: t.hash,
            timestamp: ts,
            isoTime: new Date(ts * 1000).toISOString(),
            amountNeso: weiStringToNumber(valWei),
          });
        }
      }

      if (!isInRange) continue;

      const hash = t.hash;
      let g = groups.get(hash);
      if (!g) {
        g = {
          hash,
          blockNumber: String(t.blockNumber || ''),
          timestamp: ts,
          methodId: (t.methodId || '').toLowerCase(),
          functionName: (t.functionName || '').split('(')[0] || '',
          inWei: 0n,
          outToTreasuryWei: 0n,
          outToBurnWei: 0n,
          outToOtherWei: 0n,
          counterparties: new Set<string>(),
          transferCount: 0,
        };
        groups.set(hash, g);
      }

      if (to === addrLower) {
        g.inWei += valWei;
      } else if (from === addrLower) {
        g.transferCount++;
        if (to === HENESYS_TREASURY_CONTRACT) {
          g.outToTreasuryWei += valWei;
        } else if (to === ZERO_ADDRESS) {
          g.outToBurnWei += valWei;
        } else {
          g.outToOtherWei += valWei;
          g.counterparties.add(to);
        }
      }
    }

    let marketplaceBuyNftWei = 0n;
    let marketplaceBuyFtWei = 0n;
    let marketplaceFeeWei = 0n;
    let marketplaceSalesGrossWei = 0n;
    let enhancementWei = 0n;
    let otherSpendWei = 0n;
    let excludedSwapWei = 0n;
    let excludedTransferWei = 0n;

    let marketplaceBuyCount = 0;
    let marketplaceFeeCount = 0;
    let marketplaceSalesCount = 0;
    let enhancementCount = 0;
    let otherSpendCount = 0;

    const dailyMap = new Map<
      string,
      { date: string; marketplace: bigint; enhancement: bigint; fee: bigint }
    >();

    const transactions: any[] = [];

    const addDaily = (ts: number, field: 'marketplace' | 'enhancement' | 'fee', wei: bigint) => {
      if (wei <= 0n) return;
      const date = new Date(ts * 1000).toISOString().slice(0, 10);
      let row = dailyMap.get(date);
      if (!row) {
        row = { date, marketplace: 0n, enhancement: 0n, fee: 0n };
        dailyMap.set(date, row);
      }
      row[field] += wei;
    };

    for (const g of groups.values()) {
      const totalOutWei = g.outToTreasuryWei + g.outToBurnWei + g.outToOtherWei;
      const m = g.methodId;

      // Track marketplace sales (IN) for seller context
      if (g.inWei > 0n && (m === MKT_NFT_METHOD || m === MKT_FT_METHOD || m === MKT_OFFER_METHOD)) {
        marketplaceSalesGrossWei += g.inWei;
        marketplaceSalesCount++;
      }

      if (totalOutWei <= 0n) continue;

      // Exclude Swap NESO -> NXPC (withdraw / NextForwarder burn to 0x0)
      if (
        m === SWAP_WITHDRAW_METHOD ||
        (m === FORWARDER_EXEC_METHOD && g.outToBurnWei === totalOutWei) ||
        g.outToBurnWei === totalOutWei
      ) {
        excludedSwapWei += totalOutWei;
        continue;
      }

      // Exclude plain wallet-to-wallet ERC-20 transfer
      if (m === ERC20_TRANSFER_METHOD && g.outToTreasuryWei === 0n) {
        excludedTransferWei += totalOutWei;
        continue;
      }

      let category: 'MARKETPLACE_BUY' | 'MARKETPLACE_FEE' | 'ENHANCEMENT' | 'OTHER' = 'OTHER';
      let subLabel = '';
      let spendWei = totalOutWei;
      let feeIncludedWei = 0n;

      if (m === ENHANCEMENT_METHOD || (m === BATCH_EXEC_METHOD && g.outToTreasuryWei > 0n && g.outToOtherWei === 0n)) {
        category = 'ENHANCEMENT';
        subLabel = m === BATCH_EXEC_METHOD ? 'Enhancement (Batch)' : 'Enhancement';
        spendWei = g.outToTreasuryWei > 0n ? g.outToTreasuryWei : totalOutWei;
        enhancementWei += spendWei;
        enhancementCount++;
        addDaily(g.timestamp, 'enhancement', spendWei);
      } else if (m === MKT_NFT_METHOD || m === MKT_OFFER_METHOD) {
        if (g.inWei > 0n && g.outToTreasuryWei > 0n && g.outToOtherWei === 0n) {
          category = 'MARKETPLACE_FEE';
          subLabel = 'Fee Penjualan Marketplace (5%)';
          spendWei = g.outToTreasuryWei;
          marketplaceFeeWei += spendWei;
          marketplaceFeeCount++;
          addDaily(g.timestamp, 'fee', spendWei);
        } else {
          category = 'MARKETPLACE_BUY';
          subLabel = m === MKT_OFFER_METHOD ? 'Marketplace (Offer / Order)' : 'Marketplace (Beli NFT)';
          spendWei = g.outToOtherWei + g.outToTreasuryWei;
          feeIncludedWei = g.outToTreasuryWei;
          marketplaceBuyNftWei += spendWei;
          marketplaceBuyCount++;
          addDaily(g.timestamp, 'marketplace', spendWei);
        }
      } else if (m === MKT_FT_METHOD) {
        if (g.inWei > 0n && g.outToTreasuryWei > 0n && g.outToOtherWei === 0n) {
          category = 'MARKETPLACE_FEE';
          subLabel = 'Fee Penjualan Marketplace (5%)';
          spendWei = g.outToTreasuryWei;
          marketplaceFeeWei += spendWei;
          marketplaceFeeCount++;
          addDaily(g.timestamp, 'fee', spendWei);
        } else {
          category = 'MARKETPLACE_BUY';
          subLabel =
            g.counterparties.size > 1
              ? `Marketplace (Beli ${g.counterparties.size} Item)`
              : 'Marketplace (Beli Item)';
          spendWei = g.outToOtherWei + g.outToTreasuryWei;
          feeIncludedWei = g.outToTreasuryWei;
          marketplaceBuyFtWei += spendWei;
          marketplaceBuyCount++;
          addDaily(g.timestamp, 'marketplace', spendWei);
        }
      } else if (g.outToTreasuryWei > 0n && g.outToOtherWei === 0n) {
        // Fallback: direct spend to MSU treasury contract
        category = 'ENHANCEMENT';
        subLabel = g.functionName ? `Enhancement / Sink (${g.functionName})` : 'Enhancement / Sink';
        spendWei = g.outToTreasuryWei;
        enhancementWei += spendWei;
        enhancementCount++;
        addDaily(g.timestamp, 'enhancement', spendWei);
      } else {
        category = 'OTHER';
        subLabel = g.functionName ? `Kontrak Lain (${g.functionName})` : 'Pengeluaran Kontrak Lain';
        otherSpendWei += spendWei;
        otherSpendCount++;
      }

      const firstCounterparty = Array.from(g.counterparties)[0] || HENESYS_TREASURY_CONTRACT;

      transactions.push({
        hash: g.hash,
        blockNumber: g.blockNumber,
        timestamp: g.timestamp,
        isoTime: new Date(g.timestamp * 1000).toISOString(),
        category,
        activityLabel: subLabel,
        amountNeso: weiStringToNumber(spendWei),
        amountNxpcEq: weiStringToNumber(spendWei) / 100_000,
        feeNeso: weiStringToNumber(feeIncludedWei),
        counterparty: firstCounterparty,
        recipientCount: g.counterparties.size || 1,
        methodId: g.methodId,
      });
    }

    transactions.sort((a, b) => b.timestamp - a.timestamp);

    const marketplaceBuyTotalWei = marketplaceBuyNftWei + marketplaceBuyFtWei;
    const marketplaceTotalWithFeeWei = marketplaceBuyTotalWei + marketplaceFeeWei;
    const totalSpendWei = marketplaceBuyTotalWei + enhancementWei;
    const totalSpendWithFeeWei = marketplaceTotalWithFeeWei + enhancementWei;

    const dailyBreakdown = Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({
        date: d.date,
        marketplaceNeso: weiStringToNumber(d.marketplace),
        enhancementNeso: weiStringToNumber(d.enhancement),
        feeNeso: weiStringToNumber(d.fee),
        totalNeso: weiStringToNumber(d.marketplace + d.enhancement),
      }));

    mintedTransactions.sort((a, b) => b.timestamp - a.timestamp);

    return res.json({
      success: true,
      data: {
        walletAddress,
        interval: {
          from: fromRaw || null,
          to: toRaw || null,
        },
        summary: {
          totalSpendNeso: weiStringToNumber(totalSpendWei),
          totalSpendWithFeeNeso: weiStringToNumber(totalSpendWithFeeWei),
          totalSpendNxpcEq: weiStringToNumber(totalSpendWei) / 100_000,
          marketplaceBuyNeso: weiStringToNumber(marketplaceBuyTotalWei),
          marketplaceBuyNftNeso: weiStringToNumber(marketplaceBuyNftWei),
          marketplaceBuyFtNeso: weiStringToNumber(marketplaceBuyFtWei),
          marketplaceFeeNeso: weiStringToNumber(marketplaceFeeWei),
          marketplaceTotalNeso: weiStringToNumber(marketplaceTotalWithFeeWei),
          marketplaceSalesGrossNeso: weiStringToNumber(marketplaceSalesGrossWei),
          enhancementNeso: weiStringToNumber(enhancementWei),
          otherSpendNeso: weiStringToNumber(otherSpendWei),
          excludedSwapNeso: weiStringToNumber(excludedSwapWei),
          excludedTransferNeso: weiStringToNumber(excludedTransferWei),
          marketplaceBuyCount,
          marketplaceFeeCount,
          marketplaceSalesCount,
          enhancementCount,
          otherSpendCount,
          txCount: transactions.length,
        },
        balances: {
          nxpcBalance,
          onchainNeso,
          offchainNeso,
          totalNeso: totalNesoBalance,
          nesoEquivalentNxpc,
          totalLiquidNxpc: nxpcBalance + nesoEquivalentNxpc,
        },
        minted: {
          distributorAddress: HENESYS_NESO_MINT_DISTRIBUTOR,
          allTimeNeso: weiStringToNumber(allTimeMintedWei),
          allTimeNxpcEq: weiStringToNumber(allTimeMintedWei) / 100_000,
          allTimeCount: allTimeMintedCount,
          firstMintAt: firstMintTs !== Infinity ? new Date(firstMintTs * 1000).toISOString() : null,
          lastMintAt: lastMintTs > 0 ? new Date(lastMintTs * 1000).toISOString() : null,
          periodNeso: weiStringToNumber(periodMintedWei),
          periodNxpcEq: weiStringToNumber(periodMintedWei) / 100_000,
          periodCount: periodMintedCount,
          allTimeTruncated: truncated,
          transactions: mintedTransactions,
        },
        dailyBreakdown,
        meta: {
          totalRawTokenTxs: transfers.length,
          truncated,
          earliestTxAt: minTs !== Infinity ? new Date(minTs * 1000).toISOString() : null,
          latestTxAt: maxTs > 0 ? new Date(maxTs * 1000).toISOString() : null,
        },
        transactions,
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: { message: err.message || 'Gagal mengambil data NESO spend wallet.' },
    });
  }
});

// Ensure unmatched /api routes always return JSON instead of HTML fallback
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    error: { code: 404, message: 'API route not found' },
  });
});

export default app;
