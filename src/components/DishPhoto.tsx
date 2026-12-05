import React, { useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import { Category } from '../lib/store';

interface DishPhotoProps {
  src?: string;
  alt: string;
  category?: Category;
  className?: string;
  rounded?: string;
}

const CATEGORY_GRADIENTS: Record<Category, string> = {
  Drinks: 'from-[#d7ece6] via-[#ebf3ee] to-[#f4efe4]',
  Meals: 'from-[#f4dfc8] via-[#f6e9d8] to-[#efe3cf]',
  Desserts: 'from-[#ead8cf] via-[#f3e8e2] to-[#f6efe6]',
};

export const DishPhoto: React.FC<DishPhotoProps> = ({
  src,
  alt,
  category = 'Meals',
  className = '',
  rounded = 'rounded-xl',
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br ${CATEGORY_GRADIENTS[category]} text-[#07292a]/70 border border-[#07292a]/10 ${rounded} ${className}`}
        role="img"
        aria-label={alt}
      >
        <UtensilsCrossed className="w-6 h-6 mb-1.5 opacity-60" strokeWidth={1.5} />
        <span className="font-display text-xs text-center px-3 line-clamp-1 opacity-80">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${rounded} ${className}`}
    />
  );
};
