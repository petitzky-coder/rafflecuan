import { Character, BatchScanResponse, ServerInfoItem, LayerInfo } from '../types';

const STORAGE_API_KEY = 'msu_custom_api_key';

const LEGACY_REVOKED_PREFIX = 'gw_134122cebf';

export function getCustomApiKey(): string {
  try {
    const key = localStorage.getItem(STORAGE_API_KEY) || '';
    if (key.trim().startsWith(LEGACY_REVOKED_PREFIX)) {
      localStorage.removeItem(STORAGE_API_KEY);
      return '';
    }
    return key;
  } catch {
    return '';
  }
}

export function setCustomApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed && !trimmed.startsWith(LEGACY_REVOKED_PREFIX)) {
      localStorage.setItem(STORAGE_API_KEY, trimmed);
    } else {
      localStorage.removeItem(STORAGE_API_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function getHeaders(hasJsonBody = false): HeadersInit {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (hasJsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  const customKey = getCustomApiKey();
  if (customKey) {
    headers['x-nxopen-api-key'] = customKey;
  }
  return headers;
}

async function safeParseJson(res: Response, fallbackContext: string): Promise<any> {
  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (!trimmed) {
    if (!res.ok) {
      throw new Error(`${fallbackContext} (HTTP ${res.status})`);
    }
    return {};
  }

  if (trimmed.startsWith('<')) {
    if (res.status === 503 || res.status === 502 || res.status === 504) {
      throw new Error(
        `Server MSU OpenAPI sedang maintenance / tidak tersedia (HTTP ${res.status}). Silakan coba lagi setelah update MSU selesai.`
      );
    }
    const titleMatch = trimmed.match(/<title[^>]*>([^<]+)<\/title>/i);
    const titleInfo = titleMatch?.[1]?.trim() ? ` [${titleMatch[1].trim()}]` : '';
    throw new Error(
      `Respon server berupa HTML, bukan JSON (HTTP ${res.status}${titleInfo}). Pastikan backend proxy aktif atau MSU OpenAPI sudah selesai maintenance.`
    );
  }

  try {
    const parsed = JSON.parse(trimmed);
    if (parsed === null || typeof parsed !== 'object') {
      if (!res.ok) {
        throw new Error(`${fallbackContext} (HTTP ${res.status})`);
      }
      return {};
    }
    return parsed;
  } catch {
    throw new Error(`${fallbackContext}: format respon tidak valid (HTTP ${res.status})`);
  }
}

export async function fetchServerInfo(): Promise<ServerInfoItem[]> {
  try {
    const res = await fetch('/api/msu/server?world_id=0&world_id=1', {
      headers: getHeaders(false),
    });
    const json = await safeParseJson(res, 'Gagal memuat status server');
    if (json.success && json.data?.informations) {
      return json.data.informations;
    }
    return [];
  } catch (err) {
    console.error('Failed to fetch server info:', err);
    return [];
  }
}

export async function fetchAllCharacters(
  walletAddress: string,
  onProgress?: (count: number) => void
): Promise<Character[]> {
  const allCharacters: Character[] = [];
  let cursor = '';
  let hasMore = true;
  let safetyLimit = 15; // up to 1500 characters max

  while (hasMore && safetyLimit > 0) {
    safetyLimit--;
    const query = new URLSearchParams({
      walletAddress,
      size: '100',
    });
    if (cursor) {
      query.set('cursor', cursor);
    }

    const res = await fetch(`/api/msu/characters?${query.toString()}`, {
      headers: getHeaders(false),
    });

    const json = await safeParseJson(res, 'Gagal mengambil daftar karakter');

    if (!res.ok) {
      throw new Error(json?.error?.message || `Gagal mengambil karakter (HTTP ${res.status})`);
    }

    if (json.success && json.data) {
      const chars = json.data.characters || [];
      allCharacters.push(...chars);
      if (onProgress) {
        onProgress(allCharacters.length);
      }
      hasMore = Boolean(json.data.hasMore && json.data.nextCursor);
      cursor = json.data.nextCursor || '';
    } else {
      if (json?.error?.message) {
        throw new Error(json.error.message);
      }
      hasMore = false;
    }
  }

  return allCharacters;
}

export async function runBatchScan(
  walletAddress: string,
  characters: Character[],
  fromDate?: string,
  toDate?: string
): Promise<BatchScanResponse> {
  const res = await fetch('/api/msu/batch-wallet-raffles', {
    method: 'POST',
    headers: getHeaders(true),
    body: JSON.stringify({
      walletAddress,
      characters,
      fromDate,
      toDate,
    }),
  });

  const json = await safeParseJson(res, 'Gagal mengumpulkan data raffle');

  if (!res.ok) {
    throw new Error(json?.error?.message || `Gagal mengumpulkan data raffle (HTTP ${res.status})`);
  }

  if (!json.success || !json.data) {
    throw new Error(json?.error?.message || 'Gagal memproses batch raffle');
  }

  return json.data;
}

export async function fetchLayerStatic(): Promise<LayerInfo[]> {
  try {
    const res = await fetch('/api/msu/layers/static', {
      method: 'POST',
      headers: getHeaders(false),
    });
    const json = await safeParseJson(res, 'Gagal memuat katalog layer');
    if (json.success && json.data?.layers) {
      return json.data.layers;
    }
    return [];
  } catch (err) {
    console.error('Failed to fetch layer static:', err);
    return [];
  }
}

export async function refreshSingleCharacter(
  characterAssetKey: string,
  walletAddress: string,
  days = 30
): Promise<any> {
  const query = new URLSearchParams({
    walletAddress,
    days: String(days),
  });
  const res = await fetch(
    `/api/msu/characters/${encodeURIComponent(characterAssetKey)}/refresh-single?${query.toString()}`,
    {
      headers: getHeaders(false),
    }
  );

  const json = await safeParseJson(res, 'Gagal memuat ulang karakter');

  if (!res.ok) {
    throw new Error(json?.error?.message || `Gagal memuat ulang karakter (HTTP ${res.status})`);
  }

  if (!json.success || !json.data) {
    throw new Error(json?.error?.message || 'Gagal memuat ulang data karakter');
  }

  return json.data;
}

export async function fetchNxpcFlow(
  walletAddress: string,
  fromIso?: string,
  toIso?: string
): Promise<import('../types').NxpcFlowResponse> {
  const query = new URLSearchParams({ walletAddress: walletAddress.trim() });
  if (fromIso) query.set('from', fromIso);
  if (toIso) query.set('to', toIso);

  const res = await fetch(`/api/msu/nxpc-flow?${query.toString()}`, {
    headers: getHeaders(false),
  });

  const json = await safeParseJson(res, 'Gagal memuat arus NXPC wallet');

  if (!res.ok) {
    throw new Error(json?.error?.message || `Gagal memuat arus NXPC wallet (HTTP ${res.status})`);
  }

  if (!json.success || !json.data) {
    throw new Error(json?.error?.message || 'Gagal memuat arus NXPC wallet');
  }

  return json.data;
}

export async function fetchNesoSpend(
  walletAddress: string,
  fromIso?: string,
  toIso?: string
): Promise<import('../types').NesoSpendResponse> {
  const query = new URLSearchParams({ walletAddress: walletAddress.trim() });
  if (fromIso) query.set('from', fromIso);
  if (toIso) query.set('to', toIso);

  const res = await fetch(`/api/msu/neso-spend?${query.toString()}`, {
    headers: getHeaders(false),
  });

  const json = await safeParseJson(res, 'Gagal memuat data NESO spend');

  if (!res.ok) {
    throw new Error(json?.error?.message || `Gagal memuat data NESO spend (HTTP ${res.status})`);
  }

  if (!json.success || !json.data) {
    throw new Error(json?.error?.message || 'Gagal memuat data NESO spend');
  }

  return json.data;
}

