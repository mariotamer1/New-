'use strict';
// Customer information and policy pages, shown at #faq, #payment, #shipping, #privacy, #cookies, #terms and #refunds.
// Anything in todo() is a business decision that has not been made yet. Fill each one in, and have the
// policies reviewed by someone qualified, before the store goes live.
const todo = (what) => `<mark>To confirm: ${what}</mark>`;
const draft = '<p class="draft">Draft. Parts marked “To confirm” still need a business decision, and this page should get a legal review before the store goes live.</p>';

const PAGE_TEXT = {
  faq: ['Frequently Asked Questions', `
    <h2>Are the couches used?</h2><p>Yes. Couch Outlet by Jack buys and sells pre-owned couches. Read the listing and ask us about anything you want to know.</p>
    <h2>Are the photos of the real couch?</h2><p>Listing photos show the couch for sale.</p>
    <h2>How do I buy one?</h2><p>Add it to your cart and check out, or send us a message from its product page. We call you to confirm.</p>
    <h2>Do I pay online?</h2><p>No. Checkout reserves the couch. See <a href="#payment">Payment Information</a>.</p>
    <h2>Do you deliver?</h2><p>Delivery can be requested at checkout. See <a href="#shipping">Shipping &amp; Pickup</a>.</p>
    <h2>Can I return a couch?</h2><p>See the <a href="#refunds">Refund &amp; Return Policy</a>.</p>
    <h2>Will you buy my couch?</h2><p><a href="#sell">Send us the details</a>. Sending them does not guarantee an offer or a purchase.</p>`],
  payment: ['Payment Information', `
    <p>This website does not take card or bank details. When you check out, you reserve the couch and pay when you pick it up or receive it.</p>
    <h2>Accepted payment methods</h2><p>${todo('cash, card, payment apps or others')}</p>
    <h2>Deposits and holds</h2><p>${todo('whether a deposit is needed and how long a reserved couch is held')}</p>
    <h2>Sales tax</h2><p>${todo('whether prices include tax')}</p>
    <p>Questions? <a href="#contact">Contact us</a>.</p>`],
  shipping: ['Shipping & Pickup Policy', `${draft}
    <h2>Pickup</h2><p>You can choose to pick up your couch at checkout. Pickup is free. We contact you to arrange the time and place.</p><p>${todo('pickup location, days and hours, and who helps load')}</p>
    <h2>Delivery</h2><p>You can ask for delivery at checkout and give us the address. We confirm with you whether we can deliver there, when, and what it costs, before anything is delivered.</p>
    <p>${todo('delivery area, fee, typical timing, and whether delivery includes carrying inside, stairs or removing an old couch')}</p>
    <h2>Before delivery or pickup</h2><p>Please measure your doors, halls and stairs, and make sure the couch will fit. If you pick up, bring a vehicle large enough for it.</p>
    <h2>Changes and missed times</h2><p>${todo('how to reschedule and what happens after a missed pickup or delivery')}</p>`],
  privacy: ['Privacy Policy', `${draft}
    <p>Effective date: ${todo('date')}. This policy is from Couch Outlet by Jack. ${todo('legal business name and address')}</p>
    <h2>What we collect</h2>
    <ul><li><b>Orders:</b> your name, phone number, optional email, pickup or delivery choice, delivery address and any note.</li>
    <li><b>Messages and couch offers:</b> your name, phone number, optional email, message and any photos you attach.</li>
    <li><b>Technical data:</b> your IP address is held briefly in memory to limit repeated submissions. Our hosting provider may keep server logs. ${todo('hosting provider and how long it keeps logs')}</li></ul>
    <h2>How we use it</h2><p>To reserve and hand over your couch, answer your messages, consider couches offered to us, keep business records and prevent abuse of the site.</p>
    <h2>Where it is kept and for how long</h2><p>Orders and messages are stored in the store's database, which only the store's administrator can sign in to view. ${todo('how long records are kept')}</p>
    <h2>Sharing</h2><p>We do not sell your information. Fonts on this site load from Google Fonts, which receives your IP address. If you allow maps, Google Maps also receives information from your browser. Our hosting provider processes data to run the site. We may disclose information if the law requires it. ${todo('any payment, delivery or messaging services you use')}</p>
    <h2>Your choices and rights</h2><p>You may ask to see, correct or delete the information we hold about you. Depending on where you live, you may have further rights. <a href="#contact">Contact us</a> to make a request. ${todo('email address for privacy requests')}</p>
    <h2>Children</h2><p>This site is not directed at children under 13.</p>
    <h2>Changes</h2><p>We will post updates on this page with a new effective date.</p>`],
  cookies: ['Cookie Policy', `${draft}
    <p>Cookies and browser storage are small pieces of information a website keeps on your device.</p>
    <h2>Essential</h2><p>These keep the site working and are always on.</p>
    <ul><li><b>co-cart</b> (browser storage): remembers what is in your cart.</li>
    <li><b>co-consent</b> (browser storage): remembers your cookie choices.</li>
    <li><b>co_session</b> (cookie): used only when the store owner signs in to the admin page. Lasts up to 12 hours.</li></ul>
    <h2>Maps and embedded content</h2><p>If you allow this, a Google map is shown on the contact page. Google may set its own cookies.</p>
    <h2>Analytics and marketing</h2><p>None are used today. If they are added, they will stay off unless you allow them, and this page will be updated.</p>
    <h2>Fonts</h2><p>Fonts load from Google Fonts. They set no cookies, but Google receives your IP address.</p>
    <h2>Change your choice</h2><p><button class="tlink" data-consent="settings">Open cookie settings</button></p>`],
  terms: ['Terms of Service', `${draft}
    <p>Effective date: ${todo('date')}. By using this website you agree to these terms.</p>
    <h2>Using the site</h2><p>Use the site lawfully and give accurate information. Do not interfere with it, attempt to access private areas, or submit content you have no right to share.</p>
    <h2>Products</h2><p>Couches are pre-owned and may show signs of earlier use. Descriptions, colors and measurements are given as accurately as we can, and screens can show color differently. Ask us before you buy if something matters to you.</p>
    <h2>Price and availability</h2><p>Each couch is usually one of a kind. Prices and availability can change. We may correct errors and may cancel a reservation affected by one.</p>
    <h2>Orders and payment</h2><p>Checking out is a request to reserve a couch. We confirm it with you. Payment is made at pickup or delivery. See <a href="#payment">Payment Information</a>.</p>
    <h2>Your responsibilities</h2><p>Check that the couch suits your space and will fit through your doors, inspect it when you receive it, and arrange a suitable vehicle if you collect it.</p>
    <h2>Selling to us</h2><p>Submitting a couch does not oblige us to make an offer or buy it. You confirm that you own it and may sell it.</p>
    <h2>Limitation of liability</h2><p>${todo('warranty disclaimer and liability wording from a qualified reviewer')}</p>
    <h2>Governing law</h2><p>${todo('state or country')}</p>
    <h2>Contact</h2><p><a href="#contact">Contact us</a> with questions about these terms.</p>`],
  refunds: ['Refund & Return Policy', `${draft}
    <p>Couches are pre-owned. No refund, return, exchange or warranty is promised unless it is stated below or agreed with you in writing. This does not limit any rights the law gives you.</p>
    <h2>Before you pay</h2><p>You can see and sit on the couch before paying. If it is not right, you do not have to take it.</p>
    <h2>Returns and refunds</h2><p>${todo('whether returns are accepted at all, the time limit, the condition required, and who pays to move the couch')}</p>
    <h2>Cancelling a reservation</h2><p>Contact us as soon as possible. ${todo('any cancellation deadline or deposit rule')}</p>
    <h2>A problem with your couch</h2><p>${todo('how soon to report it and what you will do')}</p>
    <h2>How to ask for help</h2><p>Send your order number and a description, with photos if useful, through our <a href="#contact">contact page</a>.</p>`],
};
