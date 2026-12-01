'use client'

import { photoUrl } from '@/lib/photos'
import type { MenuItem } from '@/lib/store'

export const picture = (id: string, w: number, h = w) => photoUrl(id).replace('w=320&h=320', `w=${w}&h=${h}`)

// a dish without a photo gets a letter plate, so the menu never looks broken
export const DishPlate = ({ dish, size }: { dish: MenuItem; size: number }) => (
  <span className="plate">{photoUrl(dish.id) ? <img src={picture(dish.id, size)} alt="" draggable={false} /> : <span>{dish.name[0]}</span>}</span>
)

export const Veg = ({ veg }: { veg: boolean }) => <i className={veg ? 'veg' : 'veg no'} role="img" aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'} />
