import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';

const COLUMNS = [
  { direction: 'my_action', title: '📥 לטיפולי', done: 'בוצע', empty: 'אין כרגע משהו לטיפולך' },
  { direction: 'waiting_on_them', title: '📤 ממתין מהם', done: 'התקבל', empty: 'אין כרגע משהו שממתין מהם' }
];
const EMPTY_FORM = { person: '', task: '', direction: 'my_action', deadline: '' };

const dayStart = (d) => new Date(d).setHours(0, 0, 0, 0);
const daysSince = (date) => Math.round((dayStart(Date.now()) - dayStart(date)) / 86400000);
const isOverdue = (i) => !!i.deadline && dayStart(`${i.deadline}T00:00:00`) < dayStart(Date.now());
const isOpen = (i) => !i.completed && (!i.saved_for_later || (i.snoozed_until && new Date(i.snoozed_until) <= new Date()));
const age = (days) => (days <= 0 ? 'מהיום' : days === 1 ? 'מאתמול' : `${days} ימים`);

export default function FollowUpPage() {
  const [items, setItems] = useState([]);
  const [chats, setChats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [quoteId, setQuoteId] = useState(null);
  const [lastClosed, setLastClosed] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const toast = useToast();

  async function load() {
    try {
      const [a, c] = await Promise.all([api.getActionItems(), api.getChats()]);
      setItems(a);
      setChats(c);
    } catch (err) { toast(err.message, 'error'); } finally { setLoading(false); }
  }

  useEffect(() => {
    load();
    const interval = setInterval(load, 60000);
    return () => clearInterval(interval);
  }, []);

  async function run(action) {
    setBusy(true);
    try { await action(); await load(); } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }

  const personOf = (i) => i.person || (String(i.chat_id).endsWith('@g.us') ? chats.find(c => c.chat_id === i.chat_id)?.name : i.assignee) || i.assignee || 'לא ידוע';
  const groupOf = (i) => (String(i.chat_id).endsWith('@g.us') ? chats.find(c => c.chat_id === i.chat_id)?.name : '');

  const complete = (item) => run(async () => { await api.toggleActionItem(item.id, true); setLastClosed(item); });
  const undo = () => run(async () => { await api.toggleActionItem(lastClosed.id, false); setLastClosed(null); });
  const snooze = (item) => run(async () => {
    await api.toggleActionItemSaved(item.id, true, 1);
    toast('נדחה למחר', 'info');
  });

  const addItem = (e) => {
    e.preventDefault();
    if (!form.person.trim() || !form.task.trim()) { toast('מלא שם ותיאור', 'error'); return; }
    run(async () => { await api.addActionItem(form); setForm(EMPTY_FORM); });
  };

  const sync = () => run(async () => {
    const r = await api.syncMessagesNow();
    toast(r.insightsAdded ? `נוספו ${r.insightsAdded} משימות` : 'אין משימות חדשות', 'info');
  });

  // Person cards, the most urgent first: overdue, then longest waiting.
  function clusters(direction) {
    const term = search.trim();
    const map = new Map();
    for (const i of items) {
      if (!isOpen(i) || (i.direction || 'my_action') !== direction) continue;
      const person = personOf(i);
      if (term && !`${person} ${i.task}`.includes(term)) continue;
      if (!map.has(person)) map.set(person, []);
      map.get(person).push(i);
    }
    const urgency = (list) => (list.some(isOverdue) ? 100000 : 0) + Math.max(...list.map(i => daysSince(i.created_at)));
    return [...map]
      .map(([person, list]) => [person, list.sort((a, b) => new Date(a.created_at) - new Date(b.created_at))])
      .sort((a, b) => urgency(b[1]) - urgency(a[1]));
  }

  if (loading) return <div className="empty-state">טוען...</div>;

  return (
    <>
      <div className="page-header">
        <div className="page-title">
          <h2>🎯 מעקב</h2>
          <p>מה לטיפולי, ומה ממתין מאחרים</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input className="form-input" style={{ width: 220 }} placeholder="חיפוש לפי שם או נושא" value={search} onChange={e => setSearch(e.target.value)} />
          <button className="btn" onClick={sync} disabled={busy}>🔄 בדוק עכשיו</button>
        </div>
      </div>

      <form className="glass-card" onSubmit={addItem} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', padding: 14, marginBottom: 18 }}>
        <input className="form-input" style={{ width: 170 }} placeholder="שם" value={form.person} onChange={e => setForm({ ...form, person: e.target.value })} />
        <input className="form-input" style={{ flex: 1, minWidth: 220 }} placeholder="מה צריך לקרות" value={form.task} onChange={e => setForm({ ...form, task: e.target.value })} />
        <select className="form-select" style={{ width: 130 }} value={form.direction} onChange={e => setForm({ ...form, direction: e.target.value })}>
          <option value="my_action">לטיפולי</option>
          <option value="waiting_on_them">ממתין מהם</option>
        </select>
        <input className="form-input" type="date" style={{ width: 160 }} title="תאריך יעד" value={form.deadline} onChange={e => setForm({ ...form, deadline: e.target.value })} />
        <button className="btn btn-primary" disabled={busy}>הוסף</button>
      </form>

      {lastClosed && (
        <div className="glass-card" style={{ padding: 10, marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <span>נסגר: {lastClosed.task}</span>
          <button className="btn btn-sm" onClick={undo} disabled={busy}>בטל</button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18, alignItems: 'start' }}>
        {COLUMNS.map(col => {
          const groups = clusters(col.direction);
          return (
            <section key={col.direction}>
              <h3 style={{ marginBottom: 10 }}>{col.title} ({groups.reduce((n, [, list]) => n + list.length, 0)})</h3>
              {!groups.length && <div className="glass-card empty-state">{col.empty}</div>}
              {groups.map(([person, list]) => (
                <div key={person} className="glass-card" style={{ padding: 14, marginBottom: 12 }}>
                  <strong>
                    {col.direction === 'waiting_on_them' ? `ממתין מ־${person}` : person}
                    {[...new Set(list.map(groupOf))].filter(g => g && g !== person).map(g => ` · ${g}`)}
                  </strong>
                  {list.map(item => (
                    <div key={item.id} style={{ borderTop: '1px solid var(--border-color)', marginTop: 10, paddingTop: 10 }}>
                      <div>{item.task}</div>
                      <div style={{ fontSize: '0.8rem', color: isOverdue(item) ? 'var(--accent-danger)' : 'var(--text-secondary)', margin: '4px 0 8px' }}>
                        {age(daysSince(item.created_at))}
                        {item.deadline && ` · יעד ${new Date(`${item.deadline}T00:00:00`).toLocaleDateString('he-IL')}${isOverdue(item) ? ' (באיחור)' : ''}`}
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button className="btn btn-sm btn-success" onClick={() => complete(item)} disabled={busy}>{col.done}</button>
                        <button className="btn btn-sm" onClick={() => snooze(item)} disabled={busy}>דחה למחר</button>
                        {item.quote && <button className="btn btn-sm" onClick={() => setQuoteId(quoteId === item.id ? null : item.id)}>ההודעה</button>}
                      </div>
                      {quoteId === item.id && <div className="queue-reply-box" style={{ whiteSpace: 'pre-wrap' }}>{item.quote}</div>}
                    </div>
                  ))}
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}
