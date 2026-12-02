import React from 'react';
import { collection, doc, getDocs, limit, orderBy, query, updateDoc } from 'firebase/firestore';
import { db } from '../../../utils/firebase';
import { listOpenInvestigations, listPendingAppeals, listRecentModeration } from '../../moderation';
import { useCC } from '../context';
import { Empty, ErrorNote, fmtTime, SkeletonRows, useAsync, useToast, describeError, ago } from '../kit';

interface Report { id: string; title: string; category: string; status: string; userName: string; userId: string; description: string; createdAt: Date | null }

async function listReports(): Promise<Report[]> {
  const snap = await getDocs(query(collection(db, 'feedbacks'), orderBy('createdAt', 'desc'), limit(60)));
  return snap.docs.map(d => {
    const x = d.data();
    return { id: d.id, title: x.title || x.category || 'Report', category: x.category || '', status: x.status || 'pending', userName: x.userName || 'Unknown', userId: x.userId || '', description: x.description || x.message || '', createdAt: x.createdAt?.toDate?.() ?? null };
  });
}

const Moderation: React.FC = () => {
  const { go } = useCC();
  const toast = useToast();
  const appeals = useAsync(() => listPendingAppeals(), []);
  const reports = useAsync(listReports, []);
  const investigations = useAsync(() => listOpenInvestigations(), []);
  const recent = useAsync(() => listRecentModeration(30), []);

  const setStatus = async (r: Report, status: string) => {
    try { await updateDoc(doc(db, 'feedbacks', r.id), { status }); toast(`Report marked ${status}.`); reports.reload(); }
    catch (e) { toast(describeError(e), 'error'); }
  };

  return (
    <>
      <div className="cc-head">
        <div><h2 tabIndex={-1}>Moderation</h2><p>Appeals, player reports and investigations in one place. Open a player to act on them.</p></div>
      </div>
      <div className="cc-grid cc-grid-2">
        <section className="cc-panel" aria-labelledby="mod-appeals">
          <h3 id="mod-appeals">Appeals waiting {appeals.data && <span className="cc-badge" data-tone={appeals.data.length ? 'off' : 'ok'}>{appeals.data.length}</span>}</h3>
          {appeals.error ? <ErrorNote error={appeals.error} retry={appeals.reload} /> : appeals.loading && !appeals.data ? <SkeletonRows /> : !appeals.data?.length ? <Empty>No appeals waiting.</Empty> : (
            <div className="cc-stack">{appeals.data.map(p => (
              <button key={p.uid} type="button" className="cc-btn" style={{ justifyContent: 'flex-start', textAlign: 'left', whiteSpace: 'normal', height: 'auto', padding: 10 }} onClick={() => go('users', { uid: p.uid })}>
                <span><b>{p.displayName}</b> · {p.restriction?.type} · {ago(p.restrictionAppeal ? new Date(p.restrictionAppeal.submittedAt) : null)}<br /><span className="muted">“{p.restrictionAppeal?.message.slice(0, 160)}”</span></span>
              </button>
            ))}</div>
          )}
        </section>
        <section className="cc-panel" aria-labelledby="mod-inv">
          <h3 id="mod-inv">Open investigations</h3>
          {investigations.error ? <ErrorNote error={investigations.error} retry={investigations.reload} /> : investigations.loading && !investigations.data ? <SkeletonRows /> : !investigations.data?.length ? <Empty>No accounts under investigation.</Empty> : (
            <ul style={{ margin: 0, paddingLeft: 18 }}>{investigations.data.map(i => <li key={i.uid}><button type="button" className="cc-btn" data-v="ghost" data-size="sm" onClick={() => go('users', { uid: i.uid })}>{i.displayName}</button> <span className="muted">{i.note}</span></li>)}</ul>
          )}
        </section>
      </div>

      <section className="cc-panel" aria-labelledby="mod-reports">
        <h3 id="mod-reports">Player reports and feedback</h3>
        {reports.error ? <ErrorNote error={reports.error} retry={reports.reload} /> : reports.loading && !reports.data ? <SkeletonRows rows={6} /> : !reports.data?.length ? <Empty>No reports.</Empty> : (
          <div className="cc-table-wrap"><table className="cc-table">
            <thead><tr><th>When</th><th>From</th><th>Report</th><th>Status</th><th /></tr></thead>
            <tbody>{reports.data.map(r => (
              <tr key={r.id}>
                <td>{fmtTime(r.createdAt)}</td>
                <td>{r.userId && r.userId !== 'guest' ? <button type="button" className="cc-btn" data-v="ghost" data-size="sm" onClick={() => go('users', { uid: r.userId })}>{r.userName}</button> : r.userName}</td>
                <td><b>{r.title}</b>{r.description && <div className="muted" style={{ fontSize: 12 }}>{r.description.slice(0, 200)}</div>}</td>
                <td><span className="cc-badge" data-tone={r.status === 'resolved' ? 'ok' : r.status === 'reviewed' ? 'info' : 'off'}>{r.status}</span></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {r.status !== 'reviewed' && <button type="button" className="cc-btn" data-size="sm" onClick={() => setStatus(r, 'reviewed')}>Reviewed</button>}{' '}
                  {r.status !== 'resolved' && <button type="button" className="cc-btn" data-size="sm" onClick={() => setStatus(r, 'resolved')}>Resolved</button>}
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>

      <section className="cc-panel" aria-labelledby="mod-recent">
        <h3 id="mod-recent">Recent moderation actions</h3>
        {recent.error ? <ErrorNote error={recent.error} retry={recent.reload} /> : recent.loading && !recent.data ? <SkeletonRows /> : !recent.data?.length ? <Empty>No moderation actions yet.</Empty> : (
          <div className="cc-table-wrap"><table className="cc-table"><thead><tr><th>When</th><th>Action</th><th>Player</th><th>By</th><th>Reason</th></tr></thead><tbody>
            {recent.data.map(e => <tr key={e.id}><td>{fmtTime(e.at)}</td><td className="mono">{e.action}</td>
              <td><button type="button" className="cc-btn" data-v="ghost" data-size="sm" onClick={() => go('users', { uid: e.targetUid })}>{e.targetUid.slice(0, 10)}…</button></td>
              <td>{e.actorEmail || e.actorUid}</td><td>{e.reason || e.note || ''}</td></tr>)}
          </tbody></table></div>
        )}
      </section>
    </>
  );
};

export default Moderation;
