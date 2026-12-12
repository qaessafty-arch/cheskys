import React, { useMemo, useState } from 'react';
import { Coins, Search, ShoppingBag } from 'lucide-react';
import { PRODUCTS, SECTIONS, productById, type Product, type ProductOverride } from '../../../shop/catalog';
import { shopAdminApi, type ShopOverview } from '../../../shop/client';
import { Empty, ErrorNote, SkeletonRows, ago, fmtTime, useAsync, useConfirm } from '../kit';
import { freshIdToken } from '../../reauth';

const SOLD = PRODUCTS.filter(p => p.access === 'sold');

/**
 * Shop management. Everything here goes through the game server, which checks the role on
 * each call: admins can look, super admins can change prices and sales, and only the owner
 * can add or remove KÛRO. Every change is written to the audit log with a reason.
 */
const ShopAdmin: React.FC = () => {
  const data = useAsync(() => shopAdminApi.overview(), []);
  const o = data.data;
  return (
    <>
      <div className="cc-head">
        <div>
          <h2 tabIndex={-1}>Shop</h2>
          <p>Prices, sales and featured items for the CHESKYS Shop, what sells, and purchases that failed. Included looks are free for everyone and have no price.</p>
        </div>
        {o && <span className="cc-badge" data-tone="info">{o.you.founder ? 'Owner' : o.you.role === 'super_admin' ? 'Super admin' : 'View only'}</span>}
      </div>
      {data.error ? <ErrorNote error={data.error} retry={data.reload} /> : !o ? <SkeletonRows rows={6} /> : (
        <>
          <Totals o={o} />
          <Products o={o} reload={data.reload} />
          <Popular o={o} />
          <Failures o={o} />
          <TopUps o={o} />
          {o.you.founder ? <Grant /> : (
            <div className="cc-note" data-tone="info">Adding or removing a player’s KÛRO is kept for the owner.</div>
          )}
        </>
      )}
    </>
  );
};

function Totals({ o }: { o: ShopOverview }) {
  const sales = o.stats.reduce((n, s) => n + s.count, 0);
  const kuro = o.stats.reduce((n, s) => n + s.kuro, 0);
  const onSale = Object.values(o.catalog.prices).filter(p => p.onSale).length;
  const hidden = Object.values(o.catalog.prices).filter(p => !p.available).length;
  return (
    <div className="cc-grid cc-grid-4" style={{ marginBottom: 16 }}>
      <div className="cc-panel cc-stat"><span>Items sold</span><b data-testid="shop-admin-sales">{sales.toLocaleString()}</b><small>All time</small></div>
      <div className="cc-panel cc-stat"><span>KÛRO spent</span><b>{kuro.toLocaleString()}</b><small>In the shop, all time</small></div>
      <div className="cc-panel cc-stat"><span>On sale now</span><b>{onSale}</b><small>of {SOLD.length} items for sale</small></div>
      <div className="cc-panel cc-stat"><span>Taken off sale</span><b>{hidden}</b><small>Hidden from buying</small></div>
    </div>
  );
}

function Products({ o, reload }: { o: ShopOverview; reload: () => void }) {
  const confirm = useConfirm();
  const editable = o.you.role === 'super_admin';
  const [term, setTerm] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const shown = useMemo(() => SOLD.filter(p => !term.trim() || `${p.name} ${p.id}`.toLowerCase().includes(term.trim().toLowerCase())), [term]);

  const save = (p: Product, patch: ProductOverride, lines: string[]) => confirm({
    title: `Change ${p.name}?`,
    impact: 'Players see the new price or status within about 15 seconds. Anyone who already confirmed the old price is asked to confirm again.',
    changes: lines,
    confirmLabel: 'Save',
    requireReason: true,
    danger: patch.published === false,
    run: async reason => { await shopAdminApi.setProduct(p.id, patch, reason, await freshIdToken()); setEditing(null); reload(); },
    done: 'Saved.',
  });

  return (
    <section className="cc-panel" aria-labelledby="shop-products">
      <h3 id="shop-products"><ShoppingBag size={16} /> Items for sale</h3>
      {!editable && <div className="cc-note" data-tone="warning">You can see the shop; only super admins can change it.</div>}
      <label className="cc-label" style={{ marginBottom: 10 }}>Find an item
        <span style={{ position: 'relative', display: 'block' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 11 }} aria-hidden />
          <input className="cc-input" style={{ paddingLeft: 30 }} value={term} onChange={e => setTerm(e.target.value)} placeholder="Name or id" data-testid="shop-admin-search" />
        </span>
      </label>
      <div className="cc-table-wrap"><table className="cc-table">
        <thead><tr><th>Item</th><th>Section</th><th>Price</th><th>Status</th><th /></tr></thead>
        <tbody>{shown.map(p => {
          const q = o.catalog.prices[p.id];
          const ov = o.overrides[p.id] ?? {};
          return (
            <React.Fragment key={p.id}>
              <tr data-testid={`shop-admin-row-${p.id}`}>
                <td><b>{p.name}</b><div className="faint mono" style={{ fontSize: 11 }}>{p.id}</div></td>
                <td>{SECTIONS.find(s => s.id === p.section)?.label}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {q?.price ?? p.price}{q?.onSale && <> <s className="faint">{q.regular}</s></>}
                  {ov.price !== undefined && ov.price !== p.price && <div className="faint" style={{ fontSize: 11 }}>Catalogue {p.price}</div>}
                </td>
                <td>
                  {q && !q.available ? <span className="cc-badge" data-tone="off">Off sale</span> : <span className="cc-badge" data-tone="ok">On sale</span>}{' '}
                  {q?.onSale && <span className="cc-badge" data-tone="warning">Discount until {fmtTime(q.saleEndsAt)}</span>}{' '}
                  {o.catalog.featured.includes(p.id) && <span className="cc-badge" data-tone="info">Featured</span>}
                </td>
                <td><button type="button" className="cc-btn" data-size="sm" disabled={!editable} onClick={() => setEditing(editing === p.id ? null : p.id)} aria-expanded={editing === p.id}>{editing === p.id ? 'Close' : 'Edit'}</button></td>
              </tr>
              {editing === p.id && (
                <tr><td colSpan={5}>
                  <Editor p={p} ov={ov} featured={o.catalog.featured.includes(p.id)} onSave={(patch, lines) => save(p, patch, lines)} />
                </td></tr>
              )}
            </React.Fragment>
          );
        })}</tbody>
      </table></div>
    </section>
  );
}

function Editor({ p, ov, featured, onSave }: { p: Product; ov: ProductOverride; featured: boolean; onSave: (patch: ProductOverride, lines: string[]) => void }) {
  const [price, setPrice] = useState(String(ov.price ?? p.price));
  const [published, setPublished] = useState(ov.published !== false);
  const [feat, setFeat] = useState(featured);
  const [salePrice, setSalePrice] = useState(ov.salePrice != null ? String(ov.salePrice) : '');
  const [saleEnds, setSaleEnds] = useState(ov.saleEndsAt ? new Date(ov.saleEndsAt).toISOString().slice(0, 16) : '');
  const patch: ProductOverride = {};
  const lines: string[] = [];
  const n = Number(price);
  const priceOk = /^\d+$/.test(price) && n <= 100000;
  if (priceOk && n !== (ov.price ?? p.price)) { patch.price = n; lines.push(`Price: ${ov.price ?? p.price} → ${n}`); }
  if (published !== (ov.published !== false)) { patch.published = published; lines.push(published ? 'Put back on sale' : 'Taken off sale'); }
  if (feat !== featured) { patch.featured = feat; lines.push(feat ? 'Featured' : 'No longer featured'); }
  const sp = salePrice.trim();
  const saleOk = !sp || (/^\d+$/.test(sp) && Number(sp) < (priceOk ? n : p.price) && !!saleEnds && Date.parse(saleEnds) > Date.now());
  if (sp && saleOk && (Number(sp) !== ov.salePrice || Date.parse(saleEnds) !== ov.saleEndsAt)) {
    patch.salePrice = Number(sp); patch.saleEndsAt = Date.parse(saleEnds);
    lines.push(`Discount: ${sp} until ${new Date(Date.parse(saleEnds)).toLocaleString()}`);
  }
  if (!sp && ov.salePrice != null) { patch.salePrice = null; lines.push('Discount ended'); }
  return (
    <div className="cc-grid cc-grid-3" style={{ gap: 10 }}>
      <label className="cc-label">Regular price (KÛRO)<input className="cc-input" inputMode="numeric" value={price} onChange={e => setPrice(e.target.value)} aria-invalid={!priceOk} data-testid="shop-admin-price" /></label>
      <label className="cc-label">Discount price (optional)<input className="cc-input" inputMode="numeric" value={salePrice} onChange={e => setSalePrice(e.target.value)} aria-invalid={!saleOk} /></label>
      <label className="cc-label">Discount ends<input className="cc-input" type="datetime-local" value={saleEnds} onChange={e => setSaleEnds(e.target.value)} /></label>
      <label className="cc-row" style={{ gap: 6 }}><input type="checkbox" checked={published} onChange={e => setPublished(e.target.checked)} /> On sale</label>
      <label className="cc-row" style={{ gap: 6 }}><input type="checkbox" checked={feat} onChange={e => setFeat(e.target.checked)} /> Featured</label>
      <div className="cc-row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="cc-btn" data-v="primary" disabled={!priceOk || !saleOk || !lines.length} onClick={() => onSave(patch, lines)} data-testid="shop-admin-save">Review and save</button>
      </div>
      {!priceOk && <div className="cc-note" data-tone="danger">The price must be a whole number from 0 to 100000.</div>}
      {!saleOk && <div className="cc-note" data-tone="danger">A discount must be lower than the price and end in the future.</div>}
    </div>
  );
}

function Popular({ o }: { o: ShopOverview }) {
  return (
    <section className="cc-panel" aria-labelledby="shop-popular">
      <h3 id="shop-popular">Best sellers</h3>
      {!o.stats.length ? <Empty>Nothing has been sold yet.</Empty> : (
        <div className="cc-table-wrap"><table className="cc-table">
          <thead><tr><th>Item</th><th>Sold</th><th>KÛRO</th><th>Last sale</th></tr></thead>
          <tbody>{o.stats.slice(0, 15).map(s => (
            <tr key={s.id}><td>{productById(s.id)?.name ?? s.id}</td><td>{s.count}</td><td>{s.kuro.toLocaleString()}</td><td>{s.lastAt ? ago(s.lastAt) : '—'}</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </section>
  );
}

const FAILURE_LABEL: Record<number, string> = { 402: 'Not enough KÛRO', 403: 'Level not mastered', 404: 'Unknown item', 409: 'Price changed', 410: 'Off sale', 400: 'Bad request' };

function Failures({ o }: { o: ShopOverview }) {
  return (
    <section className="cc-panel" aria-labelledby="shop-failures">
      <h3 id="shop-failures">Failed purchases</h3>
      <p className="muted" style={{ marginTop: 0 }}>Purchases the server refused. Nothing was charged for any of these.</p>
      {!o.failures.length ? <Empty>No failed purchases.</Empty> : (
        <div className="cc-table-wrap"><table className="cc-table">
          <thead><tr><th>When</th><th>Player</th><th>Item</th><th>Why</th></tr></thead>
          <tbody>{o.failures.map(f => (
            <tr key={f.id}><td style={{ whiteSpace: 'nowrap' }}>{fmtTime(f.at)}</td><td className="mono">{f.uid ?? '—'}</td><td>{productById(f.productId)?.name ?? f.productId}</td><td>{FAILURE_LABEL[f.status] ?? f.error}</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </section>
  );
}

function TopUps({ o }: { o: ShopOverview }) {
  return (
    <section className="cc-panel" aria-labelledby="shop-topups">
      <h3 id="shop-topups"><Coins size={16} /> KÛRO bought with money</h3>
      <p className="muted" style={{ marginTop: 0 }}>Stripe payments the server credited. Refunds are made in the Stripe dashboard; they are not handled here yet.</p>
      {!o.topUps.length ? <Empty>No payments yet.</Empty> : (
        <div className="cc-table-wrap"><table className="cc-table">
          <thead><tr><th>When</th><th>Player</th><th>KÛRO</th><th>Payment</th></tr></thead>
          <tbody>{o.topUps.map(t => (
            <tr key={t.id}><td style={{ whiteSpace: 'nowrap' }}>{t.at ? fmtTime(t.at) : '—'}</td><td className="mono">{t.uid}</td><td>{t.kuro.toLocaleString()}</td><td className="mono faint" style={{ fontSize: 11 }}>{t.id.slice(0, 18)}…</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </section>
  );
}

function Grant() {
  const confirm = useConfirm();
  const [uid, setUid] = useState('');
  const [amount, setAmount] = useState('');
  const n = Number(amount);
  const ok = /^[A-Za-z0-9_-]{6,128}$/.test(uid.trim()) && /^-?\d+$/.test(amount.trim()) && n !== 0 && Math.abs(n) <= 100000;
  const go = () => confirm({
    title: n > 0 ? `Add ${n} KÛRO?` : `Remove ${-n} KÛRO?`,
    impact: n > 0 ? 'The player’s balance goes up at once. It shows in their history as added by CHESKYS support.' : 'The player’s balance goes down at once. It cannot go below zero.',
    changes: [`Player: ${uid.trim()}`, `Amount: ${n > 0 ? '+' : ''}${n} KÛRO`],
    confirmLabel: n > 0 ? 'Add KÛRO' : 'Remove KÛRO',
    danger: n < 0,
    typeToConfirm: n < 0 ? 'REMOVE' : undefined,
    requireReason: true,
    run: async reason => { await shopAdminApi.grant(uid.trim(), n, reason, await freshIdToken()); setAmount(''); },
    done: 'Done. The player’s balance has changed.',
  });
  return (
    <section className="cc-panel" aria-labelledby="shop-grant">
      <h3 id="shop-grant">Add or remove KÛRO</h3>
      <p className="muted" style={{ marginTop: 0 }}>For support cases. Owner only. Use a minus sign to remove.</p>
      <div className="cc-grid cc-grid-3" style={{ gap: 10 }}>
        <label className="cc-label">Player id<input className="cc-input mono" value={uid} onChange={e => setUid(e.target.value)} placeholder="User id" data-testid="shop-grant-uid" /></label>
        <label className="cc-label">Amount<input className="cc-input" inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} placeholder="100 or -100" data-testid="shop-grant-amount" /></label>
        <div className="cc-row" style={{ alignItems: 'flex-end' }}><button type="button" className="cc-btn" data-v="primary" disabled={!ok} onClick={go} data-testid="shop-grant-go">Review</button></div>
      </div>
    </section>
  );
}

export default ShopAdmin;
