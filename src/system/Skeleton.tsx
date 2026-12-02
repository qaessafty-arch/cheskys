import React, { useEffect, useState } from 'react';
import '../styles/system-shared.css';

/**
 * Loading placeholders shaped like the real screens, so nothing jumps when content
 * arrives. They appear only after a short delay: fast loads show nothing at all
 * instead of a flash of grey.
 */
export function useDelayedFlag(delayMs = 180): boolean {
  const [show, setShow] = useState(delayMs <= 0);
  useEffect(() => {
    if (delayMs <= 0) return;
    const t = window.setTimeout(() => setShow(true), delayMs);
    return () => window.clearTimeout(t);
  }, [delayMs]);
  return show;
}

export const Sk: React.FC<{ w?: number | string; h?: number | string; r?: number | string; circle?: boolean; style?: React.CSSProperties; className?: string }> = ({ w = '100%', h = 14, r, circle, style, className }) => (
  <div className={`sys-sk${circle ? ' sys-sk-circle' : ''} ${className ?? ''}`} style={{ width: w, height: h, borderRadius: r, flex: 'none', ...style }} />
);

const Row: React.FC<{ children: React.ReactNode; gap?: number; style?: React.CSSProperties }> = ({ children, gap = 12, style }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap, ...style }}>{children}</div>
);

const Card: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <div style={{ border: '1px solid var(--ds-border, rgba(255,255,255,0.08))', borderRadius: 16, padding: 16, display: 'grid', gap: 12, ...style }}>{children}</div>
);

/** An 8x8 board placeholder with faint piece silhouettes on the home ranks. */
export const BoardSkeleton: React.FC<{ size?: string }> = ({ size = 'min(100%, 560px)' }) => (
  <div style={{ width: size, position: 'relative' }}>
    <div className="sys-sk-board" aria-hidden="true">{Array.from({ length: 64 }, (_, i) => <i key={i} />)}</div>
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gridTemplateRows: 'repeat(8, 1fr)', pointerEvents: 'none' }}>
      {Array.from({ length: 64 }, (_, i) => {
        const rank = Math.floor(i / 8);
        const piece = rank <= 1 || rank >= 6;
        return <span key={i} style={{ display: 'grid', placeItems: 'center' }}>{piece && <Sk w="46%" h="58%" r="40% 40% 12% 12%" style={{ opacity: 0.6 }} />}</span>;
      })}
    </div>
  </div>
);

const MatchSkeleton = () => (
  <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'minmax(0, 1fr)', width: '100%' }} className="lg:!grid-cols-[minmax(0,1fr)_340px]">
    <div style={{ display: 'grid', gap: 10, justifyItems: 'center' }}>
      <Row style={{ width: 'min(100%, 560px)', justifyContent: 'space-between' }}><Row><Sk w={36} h={36} circle /><Sk w={120} /></Row><Sk w={72} h={30} r={8} /></Row>
      <BoardSkeleton />
      <Row style={{ width: 'min(100%, 560px)', justifyContent: 'space-between' }}><Row><Sk w={36} h={36} circle /><Sk w={100} /></Row><Sk w={72} h={30} r={8} /></Row>
    </div>
    <Card><Sk w="40%" h={16} />{Array.from({ length: 7 }, (_, i) => <Row key={i}><Sk w={24} h={12} /><Sk w="30%" h={12} /><Sk w="30%" h={12} /></Row>)}</Card>
  </div>
);

const ProfileSkeleton = () => (
  <div style={{ display: 'grid', gap: 16, width: '100%' }}>
    <Card>
      <Row gap={16}><Sk w={88} h={88} r={20} /><div style={{ display: 'grid', gap: 8, flex: 1 }}><Sk w="45%" h={22} /><Sk w="30%" /><Sk w={110} h={26} r={999} /></div></Row>
      <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(3, 1fr)' }}>{[0, 1, 2].map(i => <Sk key={i} h={64} r={12} />)}</div>
      <Row>{[0, 1, 2, 3].map(i => <Sk key={i} w={96} h={40} r={12} />)}</Row>
    </Card>
    <Row>{[0, 1, 2, 3, 4].map(i => <Sk key={i} w={44} h={44} r={999} />)}</Row>
    <Card>{Array.from({ length: 4 }, (_, i) => <Sk key={i} h={18} />)}</Card>
  </div>
);

export const TableRowsSkeleton: React.FC<{ rows?: number; columns?: number }> = ({ rows = 8, columns = 5 }) => (
  <>{Array.from({ length: rows }, (_, i) => (
    <Row key={i} style={{ padding: '12px 0' }}>
      <Sk w={28} />
      <Row gap={8} style={{ flex: 2 }}><Sk w={32} h={32} circle /><Sk w="55%" /></Row>
      {Array.from({ length: columns - 2 }, (_, c) => <Sk key={c} w={`${Math.max(8, 14 - c * 2)}%`} />)}
    </Row>
  ))}</>
);

const LeaderboardSkeleton = () => (
  <div style={{ display: 'grid', gap: 16, width: '100%' }}>
    <Card><Row style={{ justifyContent: 'space-between' }}><Row><Sk w={56} h={56} r={14} /><div style={{ display: 'grid', gap: 8 }}><Sk w={180} h={22} /><Sk w={240} /></div></Row><Sk w={220} h={40} r={12} /></Row></Card>
    <Row>{[0, 1, 2, 3, 4].map(i => <Sk key={i} w={90} h={40} r={12} />)}</Row>
    <Card><TableRowsSkeleton rows={8} columns={6} /></Card>
  </div>
);

const ListSkeleton: React.FC<{ rows?: number; avatar?: boolean }> = ({ rows = 6, avatar = true }) => (
  <Card>{Array.from({ length: rows }, (_, i) => (
    <Row key={i}>{avatar && <Sk w={40} h={40} circle />}<div style={{ display: 'grid', gap: 6, flex: 1 }}><Sk w={`${55 - (i % 3) * 10}%`} /><Sk w="30%" h={10} /></div><Sk w={64} h={30} r={10} /></Row>
  ))}</Card>
);

const ChatSkeleton = () => (
  <Card style={{ minHeight: 320 }}>
    {Array.from({ length: 6 }, (_, i) => (
      <Row key={i} style={{ justifyContent: i % 2 ? 'flex-end' : 'flex-start' }}><Sk w={`${40 + ((i * 17) % 30)}%`} h={34} r={14} /></Row>
    ))}
    <Sk h={44} r={12} style={{ marginTop: 'auto' }} />
  </Card>
);

const DashboardSkeleton = () => (
  <div style={{ display: 'grid', gap: 16, width: '100%' }}>
    <Card><Row><Sk w={48} h={48} r={12} /><div style={{ display: 'grid', gap: 8, flex: 1 }}><Sk w="35%" h={20} /><Sk w="55%" /></div></Row></Card>
    <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))' }}>{Array.from({ length: 6 }, (_, i) => <Sk key={i} h={84} r={14} />)}</div>
    <ListSkeleton rows={4} />
  </div>
);

const SearchSkeleton = () => (
  <div style={{ display: 'grid', gap: 12, width: '100%' }}><Sk h={44} r={12} /><ListSkeleton rows={5} /></div>
);

export type SkeletonVariant = 'match' | 'home' | 'profile' | 'leaderboard' | 'history' | 'tournament' | 'friends' | 'chat' | 'dashboard' | 'search';

const VARIANTS: Record<SkeletonVariant, React.FC> = {
  match: MatchSkeleton,
  home: MatchSkeleton,
  profile: ProfileSkeleton,
  leaderboard: LeaderboardSkeleton,
  history: () => <ListSkeleton rows={7} avatar={false} />,
  tournament: DashboardSkeleton,
  friends: () => <ListSkeleton rows={6} />,
  chat: ChatSkeleton,
  dashboard: DashboardSkeleton,
  search: SearchSkeleton,
};

/** A page-shaped placeholder, announced as busy, shown after `delayMs`. */
export const PageSkeleton: React.FC<{ variant: SkeletonVariant; label?: string; delayMs?: number }> = ({ variant, label = 'Loading', delayMs = 180 }) => {
  const show = useDelayedFlag(delayMs);
  const Variant = VARIANTS[variant];
  return (
    <div role="status" aria-busy="true" aria-live="polite" className="sys-skeleton" style={{ padding: 16, maxWidth: 1180, margin: '0 auto' }}>
      <span className="sr-only">{label}…</span>
      {show && <Variant />}
    </div>
  );
};
