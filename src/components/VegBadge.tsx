import React from 'react';

export const VegBadge: React.FC<{ veg: boolean; size?: 'sm' | 'md' }> = ({ veg, size = 'sm' }) => {
  const boxClass = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';
  const color = veg ? '#1b7a43' : '#b83227';

  return (
    <span
      className={`inline-flex items-center justify-center rounded-[2px] border shrink-0 ${boxClass}`}
      style={{ borderColor: color }}
      aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'}
      title={veg ? 'Vegetarian' : 'Non-vegetarian'}
    >
      {veg ? (
        <span
          className="w-1.5 h-1.5 rounded-full"
          style={{ backgroundColor: color }}
        />
      ) : (
        <span
          className="w-0 h-0 border-l-[3.5px] border-r-[3.5px] border-b-[6px] border-l-transparent border-r-transparent"
          style={{ borderBottomColor: color }}
        />
      )}
    </span>
  );
};
