// Real couches to put in the store. Each is added to the database once, when the server first sees it;
// after that, edit or delete it in the admin like any other couch. A price of 0 shows "Ask for price".
const fs = require('node:fs');
const path = require('node:path');

const photo = (file) => 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, 'listings', file)).toString('base64');

module.exports = [{
  name: 'Aiden & Ivy Paige 6-Piece Modular Sectional with Ottoman',
  category: 'Sectional', condition: 'Good', color: 'Light gray', color_hex: '#cccccc', dimensions: '',
  description: 'Room for the whole family. This six-piece modular sectional wraps around in an L shape and comes with a matching tufted ottoman to put your feet up on or pull in as extra seating. The light gray woven fabric goes with almost any room, the deep cushioned seats are made for lounging, and a brown tray on each end arm gives you a spot for drinks and remotes. Because it is modular, you can arrange the pieces to fit your space.',
  price_cents: 110000, cost_cents: 0, prep_cents: 0, qty: 1, featured: 1, is_new: 1, is_deal: 0,
  image: photo('aiden-ivy-front.jpg'), image2: photo('aiden-ivy-back.jpg'),
}, {
  name: 'Ashley Wilcot 4-Piece Beige Oversized Sectional',
  category: 'Sectional', condition: 'Good', color: 'Beige', color_hex: '#cfc4b2', dimensions: '',
  description: 'A big, comfortable sectional for movie nights and full houses. This four-piece Ashley Wilcot has a rounded cuddler end for stretching out, a long run of seats and a corner that fits everyone in. Loose back pillows, rolled arms and dark block feet give it a classic look, and the warm beige fabric is easy to decorate around.',
  price_cents: 40000, cost_cents: 0, prep_cents: 0, qty: 1, featured: 1, is_new: 1, is_deal: 0,
  image: photo('ashley-wilcot-front.jpg'), image2: photo('ashley-wilcot-back.jpg'),
}, {
  name: 'Beige Oversized Deep-Seating Sofa',
  category: 'Sofa', condition: 'Good', color: 'Beige', color_hex: '#d8d0c2', dimensions: '',
  description: 'A relaxed, deep-seating sofa with a clean, modern shape. Two wide seat cushions give you room to sink in or lie back, slim track arms keep the look light, and loose pillows in mixed textures finish it off. The soft beige fabric brightens a living room and pairs easily with other colors.',
  price_cents: 37500, cost_cents: 0, prep_cents: 0, qty: 1, featured: 1, is_new: 1, is_deal: 0,
  image: photo('beige-deep-sofa.jpg'),
}];
