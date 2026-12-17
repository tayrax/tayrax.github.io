// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

export const BINANCE_SYMBOL: Record<string, string> = {
  bitcoin: 'BTCUSDT',
  ethereum: 'ETHUSDT',
  'binance-coin': 'BNBUSDT',
  solana: 'SOLUSDT',
  xrp: 'XRPUSDT',
  dogecoin: 'DOGEUSDT',
  tron: 'TRXUSDT',
  cardano: 'ADAUSDT',
  avalanche: 'AVAXUSDT',
  'shiba-inu': 'SHIBUSDT',
  chainlink: 'LINKUSDT',
  polkadot: 'DOTUSDT',
  'bitcoin-cash': 'BCHUSDT',
  litecoin: 'LTCUSDT',
  'near-protocol': 'NEARUSDT',
  uniswap: 'UNIUSDT',
  stellar: 'XLMUSDT',
  cosmos: 'ATOMUSDT',
  'internet-computer': 'ICPUSDT',
  'ethereum-classic': 'ETCUSDT',
  filecoin: 'FILUSDT',
  'hedera-hashgraph': 'HBARUSDT',
  aptos: 'APTUSDT',
  sui: 'SUIUSDT',
  arbitrum: 'ARBUSDT',
  vechain: 'VETUSDT',
  optimism: 'OPUSDT',
  injective: 'INJUSDT',
  polygon: 'POLUSDT', // MATIC → POL migration (1:1)
  algorand: 'ALGOUSDT',
  theta: 'THETAUSDT',
  aave: 'AAVEUSDT',
  'the-graph': 'GRTUSDT',
  flow: 'FLOWUSDT',
  'immutable-x': 'IMXUSDT',
  decentraland: 'MANAUSDT',
  'lido-dao': 'LDOUSDT',
  'sei-network': 'SEIUSDT',
  celestia: 'TIAUSDT',
  stacks: 'STXUSDT',
  'render-token': 'RENDERUSDT',
  'fetch-ai': 'FETUSDT',
  fantom: 'SUSDT', // Fantom → Sonic (S) migration (1:1)
  eos: 'AUSDT', // EOS → Vaulta (A) rebrand (1:1)
  sandbox: 'SANDUSDT',
  gala: 'GALAUSDT',
  worldcoin: 'WLDUSDT',
  'usd-coin': 'USDCUSDT', // quoted in USDT: >1 can mean USDT weakness, <1 USDC weakness
};

export const toBinanceSymbol = (asset: string): string | null =>
  BINANCE_SYMBOL[asset] ?? null;

export const fromBinanceSymbol = (symbol: string): string | null => {
  const upper = symbol.toUpperCase();
  for (const [asset, sym] of Object.entries(BINANCE_SYMBOL)) {
    if (sym === upper) return asset;
  }
  return null;
};
