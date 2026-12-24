// Example listings so you can see the site filled in. Edit or delete them in the admin.
const s = (name, category, condition, color, color_hex, price, cost, prep, featured, dimensions, description) => ({
  name, category, condition, color, color_hex, dimensions, description,
  price_cents: price * 100, cost_cents: cost * 100, prep_cents: prep * 100, qty: 1, featured,
});
module.exports = [
  s('The Windsor (sample)', 'Sofa', 'Excellent', 'Gray velvet', '#838383', 649, 220, 45, 1, '86" W × 38" D × 34" H', 'Deep-seated three-cushion sofa in gray velvet.'),
  s('The Monroe (sample)', 'Sectional', 'Like new', 'Light gray linen', '#bbbbbb', 1150, 500, 80, 1, '112" W × 84" D × 35" H', 'L-shaped sectional with a chaise.'),
  s('The Hudson (sample)', 'Loveseat', 'Very good', 'Gray leather', '#9d9d9d', 425, 140, 30, 0, '62" W × 36" D × 33" H', 'Compact two-seater that suits an apartment.'),
  s('The Sterling (sample)', 'Recliner', 'Good', 'Charcoal', '#3d3d3d', 299, 90, 35, 0, '40" W × 39" D × 41" H', 'Manual recliner with padded arms.'),
  s('The Carlton (sample)', 'Sleeper', 'Very good', 'Ash gray', '#9e9e9e', 575, 210, 60, 0, '80" W × 38" D × 35" H', 'Sofa with a fold-out queen mattress.'),
  s('The Ashford (sample)', 'Chair', 'Excellent', 'Black', '#2a2a2a', 225, 70, 20, 0, '34" W × 35" D × 36" H', 'Accent armchair.'),
].map((c, i) => ({ ...c, is_new: i < 3 ? 1 : 0, is_deal: i > 2 ? 1 : 0 }));
