'use client'

import { TurningTable, type Plate } from './TurningTable'

// sample dishes, only to show the table turning
const plates: Plate[] = [
  { key: 'm4', dish: 'm4', emoji: '🍛', title: 'Paneer Butter Masala', text: 'Table 2 ordered it from their phone.', figure: '₹260' },
  { key: 'm5', dish: 'm5', emoji: '🍚', title: 'Chicken Biryani', text: 'The kitchen is cooking it now.', figure: '₹320' },
  { key: 'm7', dish: 'm7', emoji: '🍕', title: 'Margherita Pizza', text: 'Ready to be served.', figure: '₹280' },
  { key: 'm1', dish: 'm1', emoji: '🍹', title: 'Fresh Mint Mojito', text: 'Added to the bill.', figure: '₹140' },
  { key: 'm10', dish: 'm10', emoji: '🍫', title: 'Chocolate Brownie', text: 'Suggested with cold coffee.', figure: '₹150' },
  { key: 'm2', dish: 'm2', emoji: '🧋', title: 'Cold Coffee with Ice Cream', text: 'A guest favourite.', figure: '₹140' },
]

export const LandingTable = () => <TurningTable whole plates={plates} kicker="Sample orders" />
