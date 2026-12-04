/** A small disc that marks a side (white or black), used instead of the ⚪ ⚫ emoji. */
export default function SideDot({ color, className = '' }: { color: 'w' | 'b'; className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block w-3 h-3 rounded-full flex-shrink-0 border ${
        color === 'w' ? 'bg-[#E8EDF4] border-white/70' : 'bg-[#0A0F1A] border-white/40'
      } ${className}`}
    />
  );
}
