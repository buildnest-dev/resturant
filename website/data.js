// Everything a restaurant changes lives here. The page builds itself from this.
// Later this data will come from the restaurant's menu in the app.
// photo = Unsplash id (sample photos). Leave it out and the dish still shows, with a letter plate.
// signature: true puts the dish on the turning table. soldOut: true greys it out.
window.RESTAURANTS = {
  spice: {
    label: 'Indian kitchen',
    name: 'Neel Rasoi',
    tagline: 'North Indian cooking, slow on the flame.',
    address: '14 Hauz Market, New Delhi',
    hours: 'Every day, 12 noon to 11 pm',
    times: ['12:30', '13:30', '19:00', '20:00', '21:00'],
    // the seat map: col runs 1 to 4, tables for 5 or more take two columns
    floor: {
      top: 'Windows on the market side',
      bottom: 'Entrance',
      tables: [
        { id: 1, seats: 2, col: 1, row: 1 }, { id: 2, seats: 2, col: 2, row: 1 }, { id: 3, seats: 2, col: 3, row: 1 }, { id: 4, seats: 2, col: 4, row: 1 },
        { id: 5, seats: 4, col: 1, row: 2 }, { id: 6, seats: 6, col: 2, row: 2 }, { id: 7, seats: 4, col: 4, row: 2 },
        { id: 8, seats: 4, col: 1, row: 3 }, { id: 9, seats: 4, col: 2, row: 3 }, { id: 10, seats: 4, col: 3, row: 3 }, { id: 11, seats: 4, col: 4, row: 3 },
        { id: 12, seats: 8, col: 1, row: 4 }, { id: 13, seats: 6, col: 3, row: 4 },
      ],
    },
    theme: {
      '--bg': '#0d3b3c', '--bg-deep': '#072728', '--ink': '#fbf2df', '--accent': '#f0b23e', '--accent-ink': '#2a1a02',
      '--paper': '#f6ecd8', '--paper-ink': '#16302f', '--hot': '#b3245a',
      '--tray': 'repeating-radial-gradient(circle, #0000 0 13px, #6d470a14 14px 15px), radial-gradient(circle, #0000 0 54%, #8a5d1466 54.6%, #fff1c266 56%, #0000 57% 88%, #7a500f99 89.5%, #ffe9ae 92.5%, #84560f 100%), conic-gradient(from 20deg, #e8bd5e, #b9852a, #f3d58c, #c38f31, #e9c168, #a8761f, #f1d083, #bd8a2d, #e8bd5e)',
      '--display': "'Rozha One', serif", '--body': "'Hind', sans-serif",
    },
    categories: ['Starters', 'Mains', 'Rice', 'Drinks', 'Sweets'],
    // offers and nights are optional: leave a list out and that section disappears
    offers: [
      { title: 'Weekday thali lunch', when: 'Monday to Friday, 12 to 3 pm', text: 'A full plate, quick to the table.', dish: 'thali' },
      { title: 'Sunday biryani handi', when: 'Sundays, all day', text: 'Sealed handi, opened at your table.', dish: 'biryani' },
      { title: 'Evening pav bhaji', when: 'Every day, 4 to 7 pm', text: 'Hot off the tawa with extra pav.', dish: 'pavbhaji' },
    ],
    dishes: [
      { id: 'makhani', cat: 'Mains', name: 'Murgh makhani', text: 'Tandoor chicken in a tomato and butter gravy, finished with cream.', price: 420, veg: false, signature: true, photo: '1603894584373-5ac82b2ae398' },
      { id: 'paneer', cat: 'Mains', name: 'Paneer lababdar', text: 'Soft paneer in an onion, tomato and cashew masala.', price: 360, veg: true, signature: true, photo: '1631452180519-c014fe946bc7' },
      { id: 'biryani', cat: 'Rice', name: 'Dum biryani', text: 'Long grain rice and chicken sealed and cooked on a low flame.', price: 390, veg: false, signature: true, photo: '1589302168068-964664d93dc0' },
      { id: 'pavbhaji', cat: 'Starters', name: 'Pav bhaji', text: 'Buttered pav with a slow mashed vegetable bhaji.', price: 220, veg: true, signature: true, photo: '1606491956689-2ea866880c84' },
      { id: 'kadai', cat: 'Mains', name: 'Kadai chicken', text: 'Chicken, crushed coriander and dried chilli from an iron kadai.', price: 440, veg: false, signature: true, photo: '1596797038530-2c107229654b' },
      { id: 'idli', cat: 'Starters', name: 'Idli sambar', text: 'Steamed rice cakes, sambar and two chutneys.', price: 160, veg: true, signature: true, photo: '1630383249896-424e482df921' },
      { id: 'keema', cat: 'Mains', name: 'Keema matar', text: 'Minced mutton and green peas, served with roti.', price: 480, veg: false, signature: true, photo: '1505253758473-96b7015fcd40' },
      { id: 'ragda', cat: 'Starters', name: 'Ragda patties', text: 'Potato patties, white pea curry, onion and sev.', price: 190, veg: true, signature: true, photo: '1610192244261-3f33de3f55e4' },
      { id: 'samosa', cat: 'Starters', name: 'Punjabi samosa', text: 'Two pieces with green chutney.', price: 90, veg: true, photo: '1601050690597-df0568f70950' },
      { id: 'thali', cat: 'Mains', name: 'Ghar ki thali', text: 'Sabzi, dal, rice, two rotis and pickle.', price: 280, veg: true, photo: '1546833999-b9f581a1996d' },
      { id: 'nimbu', cat: 'Drinks', name: 'Mint nimbu soda', text: 'Fresh lime, mint and black salt.', price: 110, veg: true, photo: '1551538827-9c037cb4f32a' },
      { id: 'coffee', cat: 'Drinks', name: 'Cold coffee', text: 'Thick and chilled.', price: 150, veg: true, photo: '1461023058943-07fcbe16d735' },
      { id: 'jamun', cat: 'Sweets', name: 'Gulab jamun', text: 'Two warm jamuns in cardamom syrup.', price: 100, veg: true },
      { id: 'rasmalai', cat: 'Sweets', name: 'Rasmalai', text: 'Chilled chenna in saffron milk.', price: 130, veg: true, soldOut: true },
    ],
  },
}
