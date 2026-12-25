// Real couches to put in the store. Each is added to the database once, when the server first sees it;
// after that, edit or delete it in the admin like any other couch. A price of 0 shows "Ask for price".
const fs = require('node:fs');
const path = require('node:path');

const photo = (file) => 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, 'listings', file)).toString('base64');

module.exports = [{
  name: 'Aiden & Ivy Paige 6-Piece Modular Sectional with Ottoman',
  category: 'Sectional', condition: 'Good', color: 'Light gray', color_hex: '#cccccc', dimensions: '',
  description: 'Six-piece modular sectional with a matching tufted ottoman, in light gray fabric. Brown wrap-around trays sit on both end arms.',
  price_cents: 110000, cost_cents: 0, prep_cents: 0, qty: 1, featured: 1, is_new: 1, is_deal: 0,
  image: photo('aiden-ivy-front.jpg'), image2: photo('aiden-ivy-back.jpg'),
}, {
  name: 'Ashley Wilcot 4-Piece Beige Oversized Sectional',
  category: 'Sectional', condition: 'Good', color: 'Beige', color_hex: '#cfc4b2', dimensions: '',
  description: 'Oversized four-piece sectional in beige fabric with rolled arms, loose back pillows and a rounded cuddler end.',
  price_cents: 40000, cost_cents: 0, prep_cents: 0, qty: 1, featured: 1, is_new: 1, is_deal: 0,
  image: photo('ashley-wilcot-front.jpg'), image2: photo('ashley-wilcot-back.jpg'),
}, {
  name: 'Beige Oversized Deep-Seating Sofa',
  category: 'Sofa', condition: 'Good', color: 'Beige', color_hex: '#d8d0c2', dimensions: '',
  description: 'Oversized two-cushion sofa with deep seats, slim arms and loose pillows, in beige fabric.',
  price_cents: 37500, cost_cents: 0, prep_cents: 0, qty: 1, featured: 1, is_new: 1, is_deal: 0,
  image: photo('beige-deep-sofa.jpg'),
}];
