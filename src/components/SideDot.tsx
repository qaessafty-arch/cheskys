/** A small disc that marks a side (white or black), used instead of the ⚪ ⚫ emoji. The same in every theme. */
export default function SideDot({ color, className = '' }: { color: 'w' | 'b'; className?: string }) {
  return <span aria-hidden className={`side-dot side-dot--${color} inline-block w-3 h-3 rounded-full flex-shrink-0 ${className}`} />;
}
