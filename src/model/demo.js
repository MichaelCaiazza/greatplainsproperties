// Sample deals, offered on an empty local copy so the app can be tried before any real lead goes in.
// Addresses are made up. Lookups are shaped like real ones so every panel has something to show.
import { normalizeDeal } from './schema.js'

const day = (n) => new Date(Date.now() - n * 86400_000).toISOString()
const lk = (value, rent, property = {}) => ({
  address: null, fetchedAt: Date.now() - 3 * 86400_000, cached: false,
  property: { beds: 3, baths: 1, sqft: 1150, yearBuilt: 1956, propertyType: 'Single Family', lastSalePrice: Math.round(value * 0.55), lastSaleDate: '2014-06-12', propertyTaxes: Math.round(value * 0.012), ownerOccupied: false, ...property },
  value: { estimate: value, low: Math.round(value * 0.88), high: Math.round(value * 1.12), comps: [
    { address: '1418 N Sample Ave, Wichita, KS', price: Math.round(value * 1.04), beds: 3, baths: 1.5, sqft: 1210, distance: 0.31, date: '2026-09-18' },
    { address: '1502 N Example St, Wichita, KS', price: Math.round(value * 0.97), beds: 3, baths: 1, sqft: 1100, distance: 0.44, date: '2026-08-02' },
    { address: '1311 N Placeholder Ct, Wichita, KS', price: Math.round(value * 1.01), beds: 2, baths: 1, sqft: 980, distance: 0.58, date: '2026-10-21' },
    { address: '1520 N Sample Ave, Wichita, KS', price: Math.round(value * 1.12), beds: 3, baths: 2, sqft: 1180, distance: 0.36, date: '2026-10-02' },
    { address: '1233 N Example St, Wichita, KS', price: Math.round(value * 1.1), beds: 3, baths: 2, sqft: 1150, distance: 0.62, date: '2026-07-14' },
    { address: '1607 N Placeholder Ct, Wichita, KS', price: Math.round(value * 0.93), beds: 3, baths: 1, sqft: 1120, distance: 0.7, date: '2026-09-30' },
  ] },
  rent: { estimate: rent, low: Math.round(rent * 0.9), high: Math.round(rent * 1.1), comps: [
    { address: '1440 N Sample Ave, Wichita, KS', price: rent + 50, beds: 3, baths: 1, sqft: 1180, distance: 0.22 },
    { address: '1620 N Example St, Wichita, KS', price: rent - 25, beds: 3, baths: 1, sqft: 1090, distance: 0.51 },
  ] },
})
const hist = (...steps) => steps.map(([stage, ago]) => ({ stage, at: day(ago) }))

const demoPhotos = [
  { id: 'demo-kitchen', name: 'kitchen.jpg', at: day(1), tags: { room: 'kitchen', items: [{ item: 'cabinets', condition: 'refresh', note: 'Solid oak, dated finish' }, { item: 'counters', condition: 'replace', note: 'Laminate, burn marks' }, { item: 'flooring', condition: 'replace', note: 'Peeling vinyl' }, { item: 'appliances', condition: 'replace', note: '1990s range' }], concerns: ['Water stain on ceiling by sink'] } },
  { id: 'demo-bath', name: 'bath.jpg', at: day(1), tags: { room: 'bathroom', items: [{ item: 'bath', condition: 'replace', note: 'Cracked tub, rotted vanity' }], concerns: ['Soft floor near toilet'] } },
  { id: 'demo-living', name: 'living.jpg', at: day(1), tags: { room: 'living', items: [{ item: 'paint', condition: 'refresh', note: 'Scuffed walls' }, { item: 'flooring', condition: 'refresh', note: 'Hardwood under carpet' }, { item: 'lighting', condition: 'good', note: '' }], concerns: [] } },
  { id: 'demo-exterior', name: 'front.jpg', at: day(1), tags: { room: 'exterior', items: [{ item: 'siding', condition: 'refresh', note: 'Peeling paint' }, { item: 'roof', condition: 'refresh', note: 'Some lifted shingles' }, { item: 'windows', condition: 'good', note: 'Vinyl, newer' }], concerns: [] } },
]

export function demoDeals() {
  return [
    { address: '1427 N Sample Ave, Wichita, KS 67203', source: 'Driving for dollars', asking: 79000, inputs: { rehab: 28000 }, photos: demoPhotos, lookup: lk(162000, 1425), stage: 'lead', stageHistory: hist(['lead', 1]), createdAt: day(1) },
    { address: '908 S Example Blvd, Wichita, KS 67211', source: 'Wholesaler', asking: 118000, inputs: { rehab: 15000 }, lookup: lk(149000, 1250, { yearBuilt: 1948 }), stage: 'lead', stageHistory: hist(['lead', 2]), createdAt: day(2) },
    { address: '3315 E Placeholder St, Wichita, KS 67218', source: 'Direct mail', asking: 64000, inputs: { rehab: 41000 }, lookup: lk(171000, 1350, { yearBuilt: 1924, beds: 4 }), stage: 'lead', stageHistory: hist(['lead', 4]), createdAt: day(4) },
    { address: '215 W Sample Rd, Derby, KS 67037', source: 'MLS / agent', asking: 152000, inputs: {}, lookup: null, stage: 'lead', stageHistory: hist(['lead', 0]), createdAt: day(0) },
    { address: '1739 N Example Ave, Wichita, KS 67214', source: 'Probate', asking: 72000, inputs: { rehab: 32000, purchase: 70000 }, lookup: lk(168000, 1500), stage: 'analyzing', stageHistory: hist(['lead', 9], ['analyzing', 6]), createdAt: day(9), flagged: true },
    { address: '4410 W Placeholder Dr, Wichita, KS 67212', source: 'FSBO', asking: 95000, inputs: { rehab: 22000, purchase: 88000 }, lookup: lk(176000, 1795), strategy: 'brrrr', stage: 'offer', stageHistory: hist(['lead', 16], ['analyzing', 14], ['offer', 3]), createdAt: day(16), offer: { price: 88000, at: day(3).slice(0, 10), status: 'open' } },
    { address: '622 S Sample St, Andover, KS 67002', source: 'Referral', asking: 84000, inputs: { rehab: 38000, purchase: 79000 }, lookup: lk(185000, 1475, { yearBuilt: 1972 }), strategy: 'flip', stage: 'contract', stageHistory: hist(['lead', 30], ['analyzing', 28], ['offer', 24], ['contract', 12]), createdAt: day(30), offer: { price: 76000, at: day(24).slice(0, 10), status: 'accepted' }, contract: { price: 79000, closeOn: day(-9).slice(0, 10), closedOn: null } },
    { address: '1105 N Example Ct, Wichita, KS 67208', source: 'Direct mail', asking: 68000, inputs: { rehab: 30000, purchase: 66000 }, lookup: lk(158000, 1650), strategy: 'brrrr', stage: 'rehab', stageHistory: hist(['lead', 75], ['analyzing', 72], ['offer', 70], ['contract', 64], ['rehab', 40]), createdAt: day(75), actuals: { purchase: 66000 } },
    { address: '1104 S Example Ct, Derby, KS 67037', source: 'MLS / agent', asking: 118000, inputs: { rehab: 9000, purchase: 112000 }, lookup: lk(139000, 1375), strategy: 'hold', stage: 'owned', stageHistory: hist(['lead', 300], ['contract', 280], ['rehab', 255], ['rented', 230], ['owned', 225]), createdAt: day(300), actuals: { purchase: 112000, rehab: 10400, rent: 1395 } },
    { address: '2716 E Sample Pl, Wichita, KS 67214', source: 'Auction', asking: 61000, inputs: { rehab: 27000, purchase: 61000 }, lookup: lk(142000, 1300), strategy: 'brrrr', stage: 'owned', stageHistory: hist(['lead', 220], ['contract', 200], ['rehab', 180], ['rented', 120], ['refinanced', 70], ['owned', 60]), createdAt: day(220), actuals: { purchase: 61000, rehab: 31500, rent: 1595, arv: 147000 } },
    { address: '88 N Placeholder Way, Wichita, KS 67206', source: 'Wholesaler', asking: 99000, inputs: { rehab: 20000 }, lookup: lk(132000, 1150), stage: 'killed', killedReason: 'Seller wouldn’t come down', stageHistory: hist(['lead', 20], ['killed', 18]), createdAt: day(20) },
  ].map(normalizeDeal)
}
