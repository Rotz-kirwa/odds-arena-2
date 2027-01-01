// Sample content (MOCK) — replace with live data later
export const IMG = {
  hero: "/assets/hero.webp",
  footballer: "/assets/footballer.jpg",
  basketballer: "/assets/basketballer.jpg",
  ball: "/assets/card-football.jpg",
  bball: "/assets/card-basketball.jpg",
  trophy: "/assets/card-trophy.jpg",
  lock: "/assets/lock.jpg",
};

export const TEAM_COLORS = {
  "Man City": ["#6CABDD", "#fff"], Arsenal: ["#EF0107", "#fff"], "Real Madrid": ["#FEBE10", "#fff"],
  Villarreal: ["#FFE667", "#005187"], "AC Milan": ["#FB090B", "#000"], Atalanta: ["#1E71B8", "#000"],
  "Bayern Munich": ["#DC052D", "#fff"], "RB Leipzig": ["#DD0741", "#fff"], PSG: ["#004170", "#DA291C"],
  Lille: ["#E01E13", "#fff"], Ajax: ["#D2122E", "#fff"], PSV: ["#ED1C24", "#fff"],
  "Sporting CP": ["#008057", "#fff"], Porto: ["#00428C", "#fff"], "LA Galaxy": ["#00245D", "#FFD200"],
  "Inter Miami": ["#F7B5CD", "#231F20"], Lakers: ["#552583", "#FDB927"], Celtics: ["#007A33", "#fff"],
  Warriors: ["#1D428A", "#FFC72C"], Nuggets: ["#0E2240", "#FEC524"], Bucks: ["#00471B", "#EEE1C6"],
  Knicks: ["#006BB6", "#F58426"], Heat: ["#98002E", "#F9A01B"], Suns: ["#1D1160", "#E56020"],
  "Real Madrid BC": ["#FEBE10", "#fff"], Olympiacos: ["#E2001A", "#fff"], Chelsea: ["#034694", "#fff"],
  Liverpool: ["#C8102E", "#F6EB61"], Barcelona: ["#A50044", "#004D98"], Juventus: ["#111", "#fff"],
  Napoli: ["#12A0D7", "#fff"], Dortmund: ["#FDE100", "#000"], Tottenham: ["#132257", "#fff"],
  "Man United": ["#DA291C", "#FBE122"], Newcastle: ["#241F20", "#fff"], Sevilla: ["#F43333", "#fff"],
  Inter: ["#0068A8", "#000"], Roma: ["#8E1F2F", "#F0BC42"], Marseille: ["#2FAEE0", "#fff"],
  Benfica: ["#E83030", "#fff"], Feyenoord: ["#E1000F", "#fff"], Gor_Mahia: ["#0B7A3B", "#fff"],
};

export const LEAGUES = [
  { name: "Premier League", flag: "eng", acc: 90 },
  { name: "La Liga", flag: "es", acc: 89 },
  { name: "Serie A", flag: "it", acc: 88 },
  { name: "Bundesliga", flag: "de", acc: 87 },
  { name: "Ligue 1", flag: "fr", acc: 86 },
];

export const FOOTBALL = [
  { id: "f1", league: "Premier League", flag: "eng", home: "Man City", away: "Arsenal", time: "18:30", pick: "1", score: "2 - 1", conf: 84, odds: 1.72 },
  { id: "f2", league: "La Liga", flag: "es", home: "Real Madrid", away: "Villarreal", time: "17:15", pick: "1", score: "3 - 0", conf: 81, odds: 1.85 },
  { id: "f3", league: "Serie A", flag: "it", home: "AC Milan", away: "Atalanta", time: "19:45", pick: "X", score: "1 - 1", conf: 72, odds: 2.1 },
  { id: "f4", league: "Bundesliga", flag: "de", home: "Bayern Munich", away: "RB Leipzig", time: "16:30", pick: "1", score: "2 - 0", conf: 86, odds: 1.55 },
  { id: "f5", league: "Ligue 1", flag: "fr", home: "PSG", away: "Lille", time: "21:00", pick: "1", score: "3 - 1", conf: 83, odds: 1.6 },
  { id: "f6", league: "Eredivisie", flag: "nl", home: "Ajax", away: "PSV", time: "15:30", pick: "X2", score: "1 - 2", conf: 78, odds: 1.68 },
  { id: "f7", league: "Primeira Liga", flag: "pt", home: "Sporting CP", away: "Porto", time: "20:15", pick: "1", score: "2 - 0", conf: 76, odds: 2.05 },
  { id: "f8", league: "MLS", flag: "us", home: "LA Galaxy", away: "Inter Miami", time: "03:30", pick: "2", score: "1 - 2", conf: 75, odds: 2.3 },
  { id: "f9", league: "Premier League", flag: "eng", home: "Chelsea", away: "Liverpool", time: "14:00", pick: "GG", score: "2 - 2", conf: 74, odds: 1.7 },
  { id: "f10", league: "La Liga", flag: "es", home: "Barcelona", away: "Sevilla", time: "22:00", pick: "1", score: "3 - 1", conf: 82, odds: 1.45 },
  { id: "f11", league: "Serie A", flag: "it", home: "Juventus", away: "Napoli", time: "19:00", pick: "U2.5", score: "1 - 0", conf: 71, odds: 1.8 },
  { id: "f12", league: "Bundesliga", flag: "de", home: "Dortmund", away: "Bayern Munich", time: "18:30", pick: "2", score: "1 - 2", conf: 70, odds: 2.25 },
];

export const BASKETBALL = [
  { id: "b1", league: "NBA", flag: "us", home: "Lakers", away: "Celtics", time: "02:30", pick: "2", score: "108 - 115", conf: 79, odds: 1.82 },
  { id: "b2", league: "NBA", flag: "us", home: "Warriors", away: "Nuggets", time: "04:00", pick: "1", score: "121 - 112", conf: 77, odds: 1.9 },
  { id: "b3", league: "NBA", flag: "us", home: "Bucks", away: "Knicks", time: "01:30", pick: "1", score: "118 - 109", conf: 81, odds: 1.65 },
  { id: "b4", league: "NBA", flag: "us", home: "Heat", away: "Suns", time: "03:00", pick: "O220", score: "114 - 111", conf: 73, odds: 1.88 },
  { id: "b5", league: "EuroLeague", flag: "eu", home: "Real Madrid BC", away: "Olympiacos", time: "21:00", pick: "1", score: "86 - 79", conf: 80, odds: 1.58 },
];

export const JACKPOT_TIPS = [
  { id: "j1", league: "Premier League", flag: "eng", home: "Tottenham", away: "Man United", time: "17:00", pick: "1X", score: "2 - 1", conf: 69, odds: 1.4 },
  { id: "j2", league: "Serie A", flag: "it", home: "Inter", away: "Roma", time: "19:45", pick: "1", score: "2 - 0", conf: 74, odds: 1.7 },
  { id: "j3", league: "Ligue 1", flag: "fr", home: "Marseille", away: "Lille", time: "21:00", pick: "X", score: "1 - 1", conf: 62, odds: 3.2 },
  { id: "j4", league: "Primeira Liga", flag: "pt", home: "Benfica", away: "Porto", time: "20:30", pick: "1", score: "2 - 1", conf: 66, odds: 2.15 },
];

export const SPORT_DATA = { football: FOOTBALL, basketball: BASKETBALL, jackpots: JACKPOT_TIPS };

export const JACKPOTS = [
  {
    id: "mega", name: "Mega Jackpot", games: 17, prize: "KSh 420,000,000", closes: "Sat 15:00", odds: 15.8, accent: "gold",
    fixtures: [
      ["Man City", "Arsenal", "1"], ["Chelsea", "Liverpool", "X"], ["Real Madrid", "Villarreal", "1"],
      ["Barcelona", "Sevilla", "1"], ["AC Milan", "Atalanta", "X"], ["Inter", "Roma", "1"],
      ["Juventus", "Napoli", "2"], ["Bayern Munich", "RB Leipzig", "1"], ["Dortmund", "Newcastle", "1"],
      ["PSG", "Lille", "1"], ["Marseille", "Benfica", "X"], ["Ajax", "PSV", "2"],
      ["Feyenoord", "Porto", "X"], ["Sporting CP", "Tottenham", "1"], ["LA Galaxy", "Inter Miami", "2"],
      ["Man United", "Newcastle", "1"], ["Roma", "Napoli", "X"],
    ],
  },
  {
    id: "mid", name: "Midweek Jackpot", games: 13, prize: "KSh 25,000,000", closes: "Wed 18:00", odds: 9.4, accent: "green",
    fixtures: [
      ["Tottenham", "Man United", "1"], ["Inter", "Roma", "1"], ["Marseille", "Lille", "X"],
      ["Benfica", "Porto", "1"], ["Napoli", "Juventus", "X"], ["Newcastle", "Chelsea", "2"],
      ["Sevilla", "Villarreal", "X"], ["PSV", "Feyenoord", "1"], ["Atalanta", "AC Milan", "2"],
      ["RB Leipzig", "Dortmund", "X"], ["Lille", "PSG", "2"], ["Porto", "Sporting CP", "1"], ["Arsenal", "Liverpool", "X"],
    ],
  },
];

export const RESULTS = [
  { id: "r1", date: "18 May", league: "Premier League", flag: "eng", home: "Liverpool", away: "Tottenham", ft: "3 - 1", pick: "1", odds: 1.62, status: "won", sport: "football" },
  { id: "r2", date: "18 May", league: "La Liga", flag: "es", home: "Barcelona", away: "Sevilla", ft: "2 - 0", pick: "1", odds: 1.45, status: "won", sport: "football" },
  { id: "r3", date: "18 May", league: "NBA", flag: "us", home: "Celtics", away: "Heat", ft: "112 - 104", pick: "1", odds: 1.7, status: "won", sport: "basketball" },
  { id: "r4", date: "18 May", league: "Serie A", flag: "it", home: "Napoli", away: "Inter", ft: "1 - 2", pick: "1X", odds: 1.5, status: "lost", sport: "football" },
  { id: "r5", date: "17 May", league: "Bundesliga", flag: "de", home: "Dortmund", away: "Bayern Munich", ft: "1 - 3", pick: "2", odds: 1.95, status: "won", sport: "football" },
  { id: "r6", date: "17 May", league: "NBA", flag: "us", home: "Nuggets", away: "Lakers", ft: "119 - 108", pick: "1", odds: 1.6, status: "won", sport: "basketball" },
  { id: "r7", date: "17 May", league: "Mega Jackpot", flag: "eu", home: "Jackpot", away: "17 Games", ft: "15/17", pick: "Bonus", odds: 15.8, status: "won", sport: "jackpots" },
  { id: "r8", date: "17 May", league: "Ligue 1", flag: "fr", home: "Marseille", away: "PSG", ft: "2 - 2", pick: "GG", odds: 1.72, status: "won", sport: "football" },
  { id: "r9", date: "16 May", league: "Eredivisie", flag: "nl", home: "Feyenoord", away: "Ajax", ft: "0 - 1", pick: "1", odds: 1.85, status: "lost", sport: "football" },
  { id: "r10", date: "16 May", league: "NBA", flag: "us", home: "Suns", away: "Warriors", ft: "121 - 117", pick: "O220", odds: 1.88, status: "won", sport: "basketball" },
];

export const ACCURACY_TREND = [78, 81, 80, 84, 83, 86, 85, 88, 87, 89, 88, 90, 89, 91, 90].map((v, i) => ({ day: `D${i + 1}`, acc: v }));

export const PLANS = [
  { id: "football", title: "Football", sub: "All matches worldwide", price: 50, per: "/day", tone: "green", icon: "football", group: "daily",
    features: ["Daily football predictions", "All major leagues", "Expert analysis", "Win rate tracking"] },
  { id: "basketball", title: "Basketball", sub: "NBA & International", price: 40, per: "/day", tone: "orange", icon: "basketball", group: "daily",
    features: ["Daily basketball predictions", "NBA & International games", "Real-time updates", "Performance stats"] },
  { id: "jackpot", title: "Jackpot", sub: "High-odds opportunities", price: 30, per: "/day", tone: "gold", icon: "trophy", group: "daily",
    features: ["Exclusive jackpot tips", "High-odds combinations", "Multi-bet strategies", "Expert jackpot analysis"] },
  { id: "weekly", title: "Weekly", subTitle: "All-Access", sub: "Everything included", price: 500, per: "/7 days", save: "Save 30%", tone: "solid", icon: "gem", badge: "BEST VALUE", group: "all",
    features: ["All predictions included", "Football + Basketball + Jackpots", "Priority support", "Unlimited access", "Mobile app included"] },
  { id: "monthly", title: "Monthly", subTitle: "All-Access", sub: "The ultimate experience", price: 1000, per: "/30 days", save: "Save 45%", tone: "solid", icon: "crown", group: "all",
    features: ["All predictions included", "Football + Basketball + Jackpots", "VIP support", "Unlimited access", "Mobile app + Web access", "Exclusive tips"] },
];

export const POSTS = [
  { id: "p1", cat: "Football", title: "How our AI reads expected goals before kick-off", excerpt: "A look inside the xG, form and lineup signals that shape every football prediction we publish.", date: "18 May", read: "6 min", img: IMG.footballer },
  { id: "p2", cat: "Jackpot", title: "Building a smarter 17-game jackpot slip", excerpt: "Why double chances and smart bankers matter more than chasing every upset.", date: "16 May", read: "8 min", img: IMG.trophy },
  { id: "p3", cat: "Basketball", title: "NBA totals: pace, rest days and the over/under", excerpt: "The three numbers we check first when predicting points in an NBA game.", date: "14 May", read: "5 min", img: IMG.basketballer },
  { id: "p4", cat: "Strategy", title: "Bankroll basics every smart bettor should know", excerpt: "Stake sizing, staying disciplined and why a 90% model still needs patience.", date: "12 May", read: "7 min", img: IMG.lock },
  { id: "p5", cat: "Football", title: "Derby day: when form goes out of the window", excerpt: "Rivalry fixtures break the usual patterns. Here is how our model adjusts.", date: "10 May", read: "4 min", img: IMG.ball },
  { id: "p6", cat: "Basketball", title: "EuroLeague edges the market keeps missing", excerpt: "Home-court advantage in Europe is bigger than you think — and it shows in the odds.", date: "08 May", read: "6 min", img: IMG.bball },
];

export const DATES = [
  ["Yesterday", "18 May"], ["Today", "19 May"], ["Tomorrow", "20 May"], ["Tue", "21 May"], ["Wed", "22 May"], ["Thu", "23 May"], ["Fri", "24 May"],
];
