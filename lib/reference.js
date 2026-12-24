// Price ranges researched and compared by hand, for cities people ask about most. They give the same
// answer every time and need no AI or search call. Living costs come from the pages named, which are
// not official. Update the ranges and CHECKED together.
export const CHECKED = '2026-12-24';

const s = (url, note) => ({ url, note, title: new URL(url).hostname.replace(/^www\./, '') });
const r = (low, high, ...sources) => ({ low, high, sources });

const CITIES = {
  GB: {
    london: {
      currency: 'GBP',
      rent: r(1700, 2250,
        s('https://www.worldcostofliving.com/news/london-rent-1774-one-bed-ons-october-160-cities', 'ONS average, one-bedroom home: £1,774 a month (October 2026)'),
        s('https://blog.moneyfarm.com/en/financial-planning/cost-of-living-in-london/', 'One-bedroom flat: £1,700 to £2,200 a month'),
        s('https://www.expatica.com/uk/cost-of-living/london/', 'One-bedroom, city centre: £2,244 a month (Numbeo, June 2026)')),
      food: r(200, 300,
        s('https://housinganywhere.com/blog/finance/cost-of-living-in-london', 'Groceries, one person: £200 to £300 a month'),
        s('https://www.expatica.com/uk/cost-of-living/london/', 'Groceries: £242 a month')),
      transport: r(185, 205,
        s('https://blog.moneyfarm.com/en/investing/cost-of-living-in-london/', 'Monthly public transport pass: £186'),
        s('https://www.expatica.com/uk/cost-of-living/london/', 'Transport: £202 a month')),
      utilities: r(200, 230,
        s('https://www.lifeindexed.com/cost/europe/united-kingdom/london/2026/', 'Utilities: £198 a month'),
        s('https://www.expatica.com/uk/cost-of-living/london/', 'Utilities: £231 a month')),
      internet: r(31, 31, s('https://blog.moneyfarm.com/en/financial-planning/cost-of-living-in-london/', 'Internet: about £31 a month')),
      deposit: r(1.15, 1.15, s('https://www.gov.uk/private-renting/deposits', 'At most 5 weeks’ rent when the yearly rent is under £50,000')),
      hotel: r(80, 180,
        s('https://www.klook.com/blog/london-travel-cost/', 'Mid-range hotel: £100 to £180 a night'),
        s('https://radicalstorage.com/travel/?p=64726', 'Budget hotels: £80 to £150 a night')),
      daily_food: r(20, 70,
        s('https://www.klook.com/blog/london-travel-cost/', 'Food: £20 to £35 a day on a budget, £40 to £70 mid-range'),
        s('https://alike.io/blog/how-much-does-a-trip-to-london-cost-budget-breakdown', 'Food and drink: £20 to £55 a day')),
      daily_transport: r(8, 15,
        s('https://alike.io/blog/how-much-does-a-trip-to-london-cost-budget-breakdown', 'Tube and bus: £8 to £15 a day'),
        s('https://www.lonelyplanet.com/articles/london-on-a-budget', 'One-day ticket, zones 1 and 2: £8.90')),
    },
  },
  US: {
    boston: {
      currency: 'USD',
      rent: r(2650, 3500,
        s('https://www.trulia.com/average-rent-market-trends/boston-ma/', 'One-bedroom: $2,650 a month (May 2026)'),
        s('https://www.padmapper.com/apartments/boston-ma/1-beds', 'One-bedroom median: $3,100 a month (December 2026)'),
        s('https://www.expatica.com/us/cost-of-living/boston-ma/', 'One-bedroom, city centre: $3,477 a month')),
      food: r(485, 690,
        s('https://www.expatica.com/us/cost-of-living/boston-ma/', 'Groceries: $486 a month'),
        s('https://askdoss.com/cost-of-living-in-boston/', 'Groceries, one person: $690 a month')),
      transport: r(90, 90,
        s('https://wise.com/us/cost-of-living/united-states/boston', 'Monthly transit pass: $90'),
        s('https://www.expatica.com/us/cost-of-living/boston-ma/', 'Transport: $90 a month')),
      utilities: r(235, 310,
        s('https://wise.com/us/cost-of-living/united-states/boston', 'Basic utilities: $236 a month'),
        s('https://www.expatica.com/us/cost-of-living/boston-ma/', 'Utilities: $311 a month')),
      internet: r(60, 86,
        s('https://amberstudent.com/blog/post/cost-of-living-in-boston-as-a-student', 'Internet: $60 to $80 a month'),
        s('https://wise.com/us/cost-of-living/united-states/boston', 'Internet: about $86 a month')),
      deposit: r(1, 1, s('https://www.nolo.com/legal-encyclopedia/utah-security-deposits-36235.html', 'Massachusetts limit: one month’s rent')),
      hotel: r(180, 320,
        s('https://gotripzi.com/destinations/boston-us/cost', 'Mid-range: $177 to $235 a night'),
        s('https://www.budgetyourtrip.com/united-states-of-america/boston/trip-cost-4930956', 'Average hotel room: $233 a night'),
        s('https://www.machupicchu.org/boston-budget-guide-2026-complete-cost-breakdown.htm', 'Average hotel rate: $320 a night')),
      daily_food: r(46, 86,
        s('https://www.whereandwhen.net/budget/united-states/boston-ma/', 'Meals: $46 a day'),
        s('https://www.budgetyourtrip.com/united-states-of-america/boston', 'Meals: $86 a day, traveller average')),
      daily_transport: r(11, 13,
        s('https://www.movingwaldo.com/?p=1302943', 'Day pass, subway and bus: $11'),
        s('https://www.hostelz.com/is-boston-usa-worth-visiting', 'Local transport: $13 a day')),
    },
  },
  FR: {
    paris: {
      currency: 'EUR',
      rent: r(1300, 2000,
        s('https://www.expatica.com/fr/cost-of-living/paris/', 'One-bedroom, city centre: €1,394 a month (Numbeo, June 2026)'),
        s('https://www.uniplaces.com/city-explorer/cost-of-living-in-paris-2026/', 'One-bedroom: €1,300 to €2,000 a month')),
      food: r(350, 450,
        s('https://www.expatica.com/fr/cost-of-living/paris/', 'Groceries: €389 a month'),
        s('https://affordwhere.com/blog/paris-cost-of-living-2026', 'Groceries: €350 to €500 a month')),
      transport: r(86, 94,
        s('https://www.bootsnall.com/data/cost-of-living/cost-of-living-france', 'Monthly transit pass: €86'),
        s('https://www.expatica.com/fr/cost-of-living/paris/', 'Transport: €93.70 a month')),
      utilities: r(100, 200,
        s('https://affordwhere.com/blog/paris-cost-of-living-2026', 'Utilities: €100 to €150 a month'),
        s('https://www.expatica.com/fr/cost-of-living/paris/', 'Utilities: €202 a month')),
      internet: r(30, 40, s('https://affordwhere.com/blog/paris-cost-of-living-2026', 'Internet: €30 to €40 a month')),
      hotel: r(140, 220,
        s('https://radicalstorage.com/travel/is-paris-expensive/', 'Mid-range hotels: €150 to €220 a night'),
        s('https://www.jetsetteralerts.com/cost-to-visit-paris-travel-budget-guide/', 'Mid-range: €140 to €250 a night'),
        s('https://www.thetraveler.org/how-much-does-a-trip-to-france-cost/', 'Average hotel rate: €170 to €210 a night')),
      daily_food: r(35, 85, s('https://www.civitatis.com/blog/en/?p=150872', 'Food: €35 to €85 a day')),
    },
  },
  AE: {
    dubai: {
      currency: 'AED',
      rent: r(5300, 8700,
        s('https://engelvoelkers.com/ae/en/resources/cost-of-living-in-dubai', 'One-bedroom average: AED 5,345 a month'),
        s('https://dmcc.ae/blog/cost-of-living-in-dubai-for-expats?hsLang=en', 'One-bedroom, city centre: AED 8,700 a month'),
        s('https://www.expatica.com/ae/cost-of-living/dubai/', 'One-bedroom, city centre: AED 8,600 a month')),
      food: r(800, 1500,
        s('https://dubaivibesmagazine.ae/the-real-cost-of-living-in-dubai-updated-breakdown-for-2026/', 'Groceries, one person: AED 800 to 1,500 a month'),
        s('https://www.remitly.com/blog/en-ae/finance/cost-of-living', 'Groceries: up to AED 800 a month')),
      transport: r(300, 350,
        s('https://www.bayut.com/mybayut/cost-of-living-dubai/', 'Monthly Nol pass, all zones: AED 350'),
        s('https://www.propertyfinder.ae/blog/?p=48359', 'Monthly metro card: AED 300 to 350')),
      utilities: r(600, 900,
        s('https://www.bayut.com/mybayut/cost-of-living-dubai/', 'Utilities: AED 650 to 750 a month'),
        s('https://shuraa.com/cost-of-living-in-dubai', 'DEWA: AED 600 to 900 a month')),
      internet: r(200, 390,
        s('https://www.remitly.com/blog/en-ae/finance/cost-of-living', 'Home internet: AED 199 to 299 a month'),
        s('https://www.bayut.com/mybayut/cost-of-living-dubai/', 'Internet and TV: AED 389 a month')),
      insurance: r(54, 69, s('https://www.april-international.com/en/long-term-international-health-insurance/guide/cost-of-health-insurance-for-expats-in-dubai', 'Basic plan index: AED 643 to 826 a year. Fuller cover costs much more')),
      deposit: r(0.6, 1.2, s('https://realestateclubdubai.com/blog/renting/security-deposit-rules-dubai-2026-landlord-deductions-tenant-rights', 'Usually 5% to 10% of the yearly rent')),
      hotel: r(300, 650,
        s('https://thebettervacation.com/dubai/dubai-trip-cost/', 'AED 150 to 300 budget, AED 350 to 750 four-star, a night'),
        s('https://www.gotripzi.com/destinations/dubai-ae/cost', 'Mid-range hotel: AED 644 a night')),
      daily_food: r(60, 150,
        s('https://www.thetraveler.org/how-much-does-a-trip-to-the-uae-cost-per-day/', 'Food: AED 60 to 100 a day on a budget'),
        s('https://thebettervacation.com/dubai/dubai-trip-cost/', 'Mid-range meal: AED 80 to 150 per person')),
      daily_transport: r(20, 40,
        s('https://thebettervacation.com/dubai/dubai-trip-cost/', 'Metro: AED 20 to 50 a day'),
        s('https://www.thetraveler.org/how-much-does-a-trip-to-the-uae-cost-per-day/', 'Local transport: AED 15 to 40 a day')),
    },
  },
  QA: {
    doha: {
      currency: 'QAR',
      rent: r(5900, 7600,
        s('https://www.propertyfinder.qa/blog/?p=9015', 'One-bedroom, city centre: QAR 5,938 a month'),
        s('https://www.expatarrivals.com/middle-east/qatar/cost-living-qatar', 'One-bedroom: QAR 7,100 a month'),
        s('https://www.expatica.com/qa/cost-of-living/doha/', 'One-bedroom, city centre: QAR 7,606 a month')),
      food: r(800, 1600,
        s('https://lifeindexed.com/cost/middle-east/qatar/doha/2026/', 'Groceries: QAR 1,636 a month'),
        s('https://esim.holafly.com/finance/cost-living-in-qatar/', 'Groceries: from QAR 800 a month')),
      transport: r(100, 220,
        s('https://www.propertyfinder.ae/blog/?p=181736', 'Monthly public transport: QAR 100'),
        s('https://lifeindexed.com/cost/middle-east/qatar/doha/2026/', 'Transport pass: QAR 217 a month')),
      utilities: r(320, 540,
        s('https://www.propertyfinder.ae/blog/?p=181736', 'Utilities: about QAR 317 a month'),
        s('https://lifeindexed.com/cost/middle-east/qatar/doha/2026/', 'Utilities: QAR 538 a month')),
      internet: r(315, 315, s('https://www.expatarrivals.com/middle-east/qatar/cost-living-qatar', 'Internet: QAR 315 a month')),
      hotel: r(220, 450,
        s('https://www.whereandwhen.net/budget/qatar/doha/', 'One-star QAR 217, two-star QAR 434 a night'),
        s('https://www.budgetyourtrip.com/qatar', 'Hotel room, Qatar average: QAR 435 a night')),
      daily_food: r(387, 387, s('https://www.budgetyourtrip.com/qatar/doha', 'Meals: QAR 387 a day, traveller average')),
      daily_transport: r(6, 6, s('https://gotripzi.com/destinations/doha-qa/cost', 'Metro day pass: QAR 6')),
    },
  },
};

const PERIOD = { rent: 'month', food: 'month', transport: 'month', utilities: 'month', internet: 'month', insurance: 'month', deposit: 'months_of_rent', hotel: 'night', daily_food: 'day', daily_transport: 'day' };

const simple = (city) => String(city).toLowerCase().replace(/[^a-z]+/g, ' ').trim().replace(/ city$/, '');

/** The researched figures for this city and purpose, shaped like a live search, or null. */
export function referenceFor(destination, city, categories) {
  const entry = CITIES[destination]?.[simple(city)];
  if (!entry) return null;
  const figures = categories
    .filter((c) => entry[c])
    .flatMap((category) => entry[category].sources.map((source) => ({
      category,
      period: PERIOD[category],
      low: entry[category].low,
      high: entry[category].high,
      currency: category === 'deposit' ? null : entry.currency,
      url: source.url,
      title: source.title,
      quote: source.note,
    })));
  if (!figures.length) return null;
  return { checkedAt: `${CHECKED}T00:00:00.000Z`, figures, fees: [], failed: 0, seen: { pages: 0, copied: 0, rejected: {} } };
}

export const REFERENCE_CITIES = Object.entries(CITIES).flatMap(([destination, cities]) => Object.keys(cities).map((city) => ({ destination, city })));
