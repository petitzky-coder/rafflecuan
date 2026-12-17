import { RaffleHistoryEvent, RewardItemCount, RewardSummary } from '../types';

const FLORIN_ITEM_IDS = new Set([4310401, 4310402, 4310403, 4310404]);
const COIN_ITEM_IDS = new Set([4310199, 4310156]);
const NODESTONE_ITEM_IDS = new Set([2358005]);
const POWER_CRYSTAL_ITEM_IDS = new Set([1000]);

export function createEmptyRewardSummary(): RewardSummary {
  return {
    neso: 0,
    powerCrystal: 0,
    totalNesoPc: 0,
    nodestoneTotal: 0,
    nodestones: [],
    florinTotal: 0,
    florins: [],
    coinTotal: 0,
    coins: [],
  };
}

export function classifyRewardCategory(
  itemId: number,
  itemName?: string
): 'neso' | 'power_crystal' | 'nodestone' | 'florin' | 'coin' | 'other' {
  const lower = (itemName || '').trim().toLowerCase();
  if (itemId === 1 || lower === 'neso') return 'neso';
  if (POWER_CRYSTAL_ITEM_IDS.has(itemId) || lower === 'power crystal') return 'power_crystal';
  if (NODESTONE_ITEM_IDS.has(itemId) || lower.includes('nodestone')) return 'nodestone';
  if (FLORIN_ITEM_IDS.has(itemId) || lower.includes('florin')) return 'florin';
  if (COIN_ITEM_IDS.has(itemId) || /\bcoin\b/.test(lower) || lower.includes('coin')) return 'coin';
  return 'other';
}

export function computeRewardSummary(histories: Pick<RaffleHistoryEvent, 'prizes'>[]): RewardSummary {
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
      if (!existing.iconImageUrl && iconImageUrl) {
        existing.iconImageUrl = iconImageUrl;
      }
    } else {
      map.set(itemId, {
        itemId,
        itemName,
        iconImageUrl,
        amount,
      });
    }
  };

  for (const h of histories) {
    if (!Array.isArray(h.prizes)) continue;
    for (const p of h.prizes) {
      const winVal = parseFloat(p.winCount?.value || '0');
      if (winVal <= 0) continue;

      const itemId = p.rewardKey?.itemId || 0;
      const itemName = (p.itemName || (itemId ? `Item #${itemId}` : 'Unknown')).trim();
      const cat = classifyRewardCategory(itemId, itemName);

      if (cat === 'neso') {
        neso += winVal;
      } else if (cat === 'power_crystal') {
        powerCrystal += winVal;
      } else if (cat === 'nodestone') {
        nodestoneTotal += winVal;
        addToMap(nodestoneMap, itemId, itemName, p.iconImageUrl, winVal);
      } else if (cat === 'florin') {
        florinTotal += winVal;
        addToMap(florinMap, itemId, itemName, p.iconImageUrl, winVal);
      } else if (cat === 'coin') {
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
