// Sample content for the guest's website. A real restaurant would enter its own.
export const SITE = {
  tagline: 'Fresh food, ordered from your table.',
  hours: 'Every day, 12 noon to 11 pm',
  times: ['12:30', '13:30', '19:00', '20:00', '21:00'],
  about: {
    m1: 'Lime, mint and soda over ice.',
    m2: 'Chilled coffee topped with a scoop of ice cream.',
    m3: 'Milk tea simmered with whole spices.',
    m4: 'Soft paneer in a buttery tomato gravy.',
    m5: 'Long grain rice and chicken cooked on a low flame.',
    m6: 'Grilled bread with fresh vegetables.',
    m7: 'Tomato, mozzarella and basil.',
    m8: 'Tandoor bread brushed with butter.',
    m9: 'Warm jamuns in cardamom syrup.',
    m10: 'Dense chocolate brownie.',
    m11: 'Two scoops of vanilla.',
  } as Record<string, string>,
  offers: [
    { title: 'Weekday lunch', when: 'Monday to Friday, 12 to 3 pm', text: 'Paneer butter masala, quick to the table.', dish: 'm4' },
    { title: 'Sunday biryani', when: 'Sundays, all day', text: 'Cooked sealed and opened at your table.', dish: 'm5' },
    { title: 'Evening coffee', when: 'Every day, 4 to 7 pm', text: 'Cold coffee with a scoop on top.', dish: 'm2' },
  ],
  nights: [
    { day: 'Tuesday', title: 'Pizza night', text: 'Margherita straight from the oven.', dish: 'm7' },
    { day: 'Thursday', title: 'Biryani table', text: 'A large pot to share.', dish: 'm5' },
    { day: 'Saturday', title: 'Sweet hour', text: 'Brownie and ice cream after dinner.', dish: 'm10' },
    { day: 'Sunday', title: 'Family lunch', text: 'Gravies and hot naan for the whole table.', dish: 'm4' },
  ],
  // the booking plan: col runs 1 to 4, tables for 5 or more take two columns
  floor: {
    top: 'Window side',
    bottom: 'Entrance',
    tables: [
      { id: 1, seats: 2, col: 1, row: 1 }, { id: 2, seats: 2, col: 2, row: 1 }, { id: 3, seats: 2, col: 3, row: 1 }, { id: 4, seats: 2, col: 4, row: 1 },
      { id: 5, seats: 4, col: 1, row: 2 }, { id: 6, seats: 6, col: 2, row: 2 }, { id: 7, seats: 4, col: 4, row: 2 },
      { id: 8, seats: 4, col: 1, row: 3 }, { id: 9, seats: 4, col: 2, row: 3 }, { id: 10, seats: 4, col: 3, row: 3 }, { id: 11, seats: 4, col: 4, row: 3 },
      { id: 12, seats: 8, col: 1, row: 4 }, { id: 13, seats: 6, col: 3, row: 4 },
    ],
  },
}
