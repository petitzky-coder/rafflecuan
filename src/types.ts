export interface CharacterJob {
  classCode?: number;
  className?: string;
  jobCode?: number;
  jobName?: string;
}

export interface CharacterData {
  classCode?: number;
  jobCode?: number;
  level?: number;
  combatPower?: string;
  expr?: string;
  imageUrl?: string;
  world?: number;
  worldCode?: number;
  job?: CharacterJob;
}

export interface Character {
  assetKey: string;
  name: string;
  tokenId?: string;
  categoryNo?: number;
  data: CharacterData;
}

export interface LayerInfo {
  layerId: number;
  layerType: string;
  layerName: string;
  groupName?: string;
  bossName?: string;
  difficulty?: string;
  minLevel?: number;
}

export interface PrizeItem {
  rewardKey?: {
    idx?: number;
    itemId: number;
    rotationId?: number;
  };
  winCount?: {
    value: string;
  };
  receivedCount?: {
    value: string;
  };
  tokenCount?: number;
  itemName?: string;
  iconImageUrl?: string;
}

export interface ClearInfo {
  clearedAt?: string;
  clearTokenCount?: number;
  partyCount?: number;
  rewardKeys?: Array<{
    idx?: number;
    itemId?: number;
    rotationId?: number;
  }>;
}

export interface RaffleHistoryEvent {
  characterAssetKey: string;
  characterName: string;
  characterLevel?: number;
  characterJob?: number;
  characterImage?: string;
  layerId: number;
  state: string; // e.g., 'RAFFLE_STATE_CLAIMED', 'RAFFLE_STATE_LOSE', 'RAFFLE_STATE_WIN'
  raffledAt: string;
  claimStartAt?: string;
  expireAt?: string;
  isHidden?: boolean;
  clearInformations?: ClearInfo[];
  prizes?: PrizeItem[];
  layerInfo?: LayerInfo | null;
}

export interface RewardItemCount {
  itemId: number;
  itemName: string;
  iconImageUrl?: string;
  amount: number;
}

export interface RewardSummary {
  neso: number;
  powerCrystal: number;
  totalNesoPc: number;
  nodestoneTotal: number;
  nodestones: RewardItemCount[];
  florinTotal: number;
  florins: RewardItemCount[];
  coinTotal: number;
  coins: RewardItemCount[];
}

export interface CharacterScanResult {
  characterAssetKey: string;
  characterName: string;
  characterData: CharacterData;
  tokenId?: string;
  categoryNo?: number;
  activeRaffles: any[];
  raffleHistories: RaffleHistoryEvent[];
  stats: {
    totalParticipations: number;
    totalWins: number;
    totalLosses: number;
    totalClaimed: number;
    totalClaimable?: number;
    winRatePercent: number;
    totalNesoWon: number;
    prizesWonCount: number;
    activeRaffleCount: number;
    rewardSummary?: RewardSummary;
  };
  error?: string;
}

export interface WalletStats {
  totalCharacters: number;
  charactersWithHistory: number;
  totalParticipations: number;
  totalWins: number;
  totalLosses: number;
  totalClaimed: number;
  totalClaimable?: number;
  totalNesoWon: number;
  totalActiveRaffles: number;
  overallWinRate: number;
  rewardSummary?: RewardSummary;
}

export interface BatchScanResponse {
  walletAddress: string;
  interval: {
    from: string;
    to: string;
  };
  walletStats: WalletStats;
  characters: CharacterScanResult[];
  events: RaffleHistoryEvent[];
  aggregatedAt: string;
}

export interface ServerInfoItem {
  worldId: number;
  worldName: string;
  state: string;
}

export interface NxpcTransaction {
  hash: string;
  blockNumber: string;
  timestamp: number;
  isoTime: string;
  direction: 'IN' | 'OUT';
  category: 'SWAP_IN' | 'SWAP_OUT' | 'TRANSFER_IN' | 'TRANSFER_OUT' | 'CONTRACT_IN' | 'CONTRACT_OUT';
  activityLabel: string;
  amountNxpc: number;
  gasFeeNxpc: number;
  from: string;
  to: string;
  counterparty: string;
  source: 'tx' | 'internal';
  functionName?: string;
}

export interface NxpcFlowSummary {
  totalIn: number;
  totalOut: number;
  netFlow: number;
  totalGasOut: number;
  contractIn?: number;
  contractOut?: number;
  transferIn?: number;
  transferOut?: number;
  swapIn: number;
  swapOut: number;
  externalIn: number;
  externalOut: number;
  inCount: number;
  outCount: number;
  txCount: number;
}

export interface NxpcFlowResponse {
  walletAddress: string;
  interval: {
    from: string | null;
    to: string | null;
  };
  summary: NxpcFlowSummary;
  balances: {
    nxpcBalance: number;
    onchainNeso: number;
    offchainNeso: number;
    totalNeso: number;
    nesoEquivalentNxpc: number;
    totalLiquidNxpc: number;
  };
  meta: {
    totalRawNormalTxs: number;
    totalRawInternalTxs: number;
    earliestTxAt: string | null;
    latestTxAt: string | null;
  };
  transactions: NxpcTransaction[];
}

export type NesoSpendCategory =
  | 'MARKETPLACE_BUY'
  | 'MARKETPLACE_FEE'
  | 'ENHANCEMENT'
  | 'OTHER';

export interface NesoSpendTransaction {
  hash: string;
  blockNumber: string;
  timestamp: number;
  isoTime: string;
  category: NesoSpendCategory;
  activityLabel: string;
  amountNeso: number;
  amountNxpcEq: number;
  feeNeso: number;
  counterparty: string;
  recipientCount: number;
  methodId: string;
}

export interface NesoSpendSummary {
  totalSpendNeso: number;
  totalSpendWithFeeNeso: number;
  totalSpendNxpcEq: number;
  marketplaceBuyNeso: number;
  marketplaceBuyNftNeso: number;
  marketplaceBuyFtNeso: number;
  marketplaceFeeNeso: number;
  marketplaceTotalNeso: number;
  marketplaceSalesGrossNeso: number;
  enhancementNeso: number;
  otherSpendNeso: number;
  excludedSwapNeso: number;
  excludedTransferNeso: number;
  marketplaceBuyCount: number;
  marketplaceFeeCount: number;
  marketplaceSalesCount: number;
  enhancementCount: number;
  otherSpendCount: number;
  txCount: number;
}

export interface NesoSpendDailyPoint {
  date: string;
  marketplaceNeso: number;
  enhancementNeso: number;
  feeNeso: number;
  totalNeso: number;
}

export interface NesoMintTransaction {
  hash: string;
  timestamp: number;
  isoTime: string;
  amountNeso: number;
}

export interface NesoMintSummary {
  distributorAddress: string;
  allTimeNeso: number;
  allTimeNxpcEq: number;
  allTimeCount: number;
  firstMintAt: string | null;
  lastMintAt: string | null;
  periodNeso: number;
  periodNxpcEq: number;
  periodCount: number;
  allTimeTruncated: boolean;
  transactions: NesoMintTransaction[];
}

export interface NesoSpendResponse {
  walletAddress: string;
  interval: {
    from: string | null;
    to: string | null;
  };
  summary: NesoSpendSummary;
  balances?: {
    nxpcBalance: number;
    onchainNeso: number;
    offchainNeso: number;
    totalNeso: number;
    nesoEquivalentNxpc: number;
    totalLiquidNxpc: number;
  };
  minted?: NesoMintSummary;
  dailyBreakdown: NesoSpendDailyPoint[];
  meta: {
    totalRawTokenTxs: number;
    truncated: boolean;
    earliestTxAt: string | null;
    latestTxAt: string | null;
  };
  transactions: NesoSpendTransaction[];
}

