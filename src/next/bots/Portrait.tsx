import { ChessPiece } from '../../components/ChessPiece';
import type { Bot } from './cast';

/** The bot's piece, under the sky of its home world. */
export function Portrait({ bot, className = 'size-14' }: { bot: Bot; className?: string }) {
  const { sky, edge } = bot.world;
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-md p-1.5 ${className}`} style={{ background: `linear-gradient(${sky.glow}, ${sky.low})`, boxShadow: `inset 0 -3px 0 ${edge}` }}>
      <ChessPiece type={bot.piece} color="w" theme="classic" />
    </span>
  );
}
