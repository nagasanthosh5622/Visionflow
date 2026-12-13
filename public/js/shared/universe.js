// Static symbol universe: used by search, the overview API and the labelled fallback data.
// px = rough reference price (only used when live data is unavailable), mc = rough market cap in INR crore.
export const INDICES = [
  { sym: "SENSEX", name: "SENSEX", y: "^BSESN", px: 80650 }, { sym: "NIFTY", name: "NIFTY 50", y: "^NSEI", px: 24512 },
  { sym: "BANKNIFTY", name: "BANK NIFTY", y: "^NSEBANK", px: 52840 }, { sym: "INDIAVIX", name: "INDIA VIX", y: "^INDIAVIX", px: 14.2 },
];
export const STOCKS = [
  ["RELIANCE", "Reliance Industries", 1292, "Energy", 1750000], ["ONGC", "Oil & Natural Gas Corp", 248, "Energy", 312000],
  ["HDFCBANK", "HDFC Bank", 1768, "Finance", 1350000], ["ICICIBANK", "ICICI Bank", 1290, "Finance", 920000], ["SBIN", "State Bank of India", 812, "Finance", 725000],
  ["KOTAKBANK", "Kotak Mahindra Bank", 1840, "Finance", 365000], ["AXISBANK", "Axis Bank", 1160, "Finance", 358000], ["BAJFINANCE", "Bajaj Finance", 6900, "Finance", 428000],
  ["TCS", "Tata Consultancy Services", 4120, "IT", 1490000], ["INFY", "Infosys", 1890, "IT", 785000], ["HCLTECH", "HCL Technologies", 1920, "IT", 520000], ["WIPRO", "Wipro", 305, "IT", 320000], ["TECHM", "Tech Mahindra", 1690, "IT", 165000],
  ["MARUTI", "Maruti Suzuki", 11800, "Auto", 370000], ["M&M", "Mahindra & Mahindra", 2960, "Auto", 368000], ["BAJAJ-AUTO", "Bajaj Auto", 9100, "Auto", 255000], ["EICHERMOT", "Eicher Motors", 5200, "Auto", 143000],
  ["NTPC", "NTPC", 352, "Power", 341000], ["POWERGRID", "Power Grid Corp", 318, "Power", 296000], ["TATAPOWER", "Tata Power", 392, "Power", 125000], ["ADANIPOWER", "Adani Power", 560, "Power", 216000],
  ["SUNPHARMA", "Sun Pharmaceutical", 1780, "Pharma", 427000], ["CIPLA", "Cipla", 1490, "Pharma", 120000], ["DRREDDY", "Dr. Reddy's Labs", 1290, "Pharma", 107000], ["DIVISLAB", "Divi's Laboratories", 5900, "Pharma", 157000],
  ["TATASTEEL", "Tata Steel", 148, "Metal", 185000], ["JSWSTEEL", "JSW Steel", 960, "Metal", 235000], ["HINDALCO", "Hindalco Industries", 650, "Metal", 146000], ["VEDL", "Vedanta", 440, "Metal", 172000],
  ["HINDUNILVR", "Hindustan Unilever", 2380, "FMCG", 560000], ["ITC", "ITC", 470, "FMCG", 587000], ["NESTLEIND", "Nestle India", 2250, "FMCG", 217000],
  ["LT", "Larsen & Toubro", 3650, "Capital Goods", 502000], ["BHARTIARTL", "Bharti Airtel", 1640, "Telecom", 985000], ["ADANIENT", "Adani Enterprises", 2400, "Conglomerate", 277000], ["ASIANPAINT", "Asian Paints", 2350, "Consumer", 225000],
].map(([sym, name, px, sector, mc]) => ({ sym, name, px, sector, mc }));
export const SECTORS = ["Auto", "Finance", "IT", "Power", "Pharma", "Metal"];
export const PEERS = { TATAPOWER: ["ADANIPOWER", "NTPC", "POWERGRID"] };
export const bySym = (s) => STOCKS.find((x) => x.sym === String(s).toUpperCase());
export const peersOf = (s) => PEERS[s] || STOCKS.filter((x) => x.sector === bySym(s)?.sector && x.sym !== s).slice(0, 3).map((x) => x.sym);
// Yahoo ticker for a symbol + exchange.
export const yahooSym = (sym, exch = "NSE") => { const i = INDICES.find((x) => x.sym === sym); return i ? i.y : sym + (exch === "BSE" ? ".BO" : ".NS"); };
// Search list: EQ stocks, INDEX, and a few FUT entries (futures are shown in Market Lab, not on the stock page).
export const SEARCH = [...STOCKS.map((s) => ({ sym: s.sym, name: s.name, type: "EQ", ex: "NSE" })), ...INDICES.filter((i) => i.sym !== "INDIAVIX").map((i) => ({ sym: i.sym, name: i.name, type: "INDEX", ex: "NSE" })),
  { sym: "NIFTY-FUT", name: "NIFTY Futures", type: "FUT", ex: "NFO" }, { sym: "BANKNIFTY-FUT", name: "BANK NIFTY Futures", type: "FUT", ex: "NFO" }, { sym: "RELIANCE-FUT", name: "Reliance Futures", type: "FUT", ex: "NFO" }, { sym: "HDFCBANK-FUT", name: "HDFC Bank Futures", type: "FUT", ex: "NFO" }];
