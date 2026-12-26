import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { resolvePerson } from '../utils/people.js';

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
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [quoteId, setQuoteId] = useState(null);
  const [checked, setChecked] = useState(new Set()); // marked, waiting for the overall approval
  const [lastClosed, setLastClosed] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const toast = useToast();
  // Card order stays as first shown, so closing old items doesn't send the rest of a card far down.
  const cardOrder = useRef({ my_action: [], waiting_on_them: [] });

  async function load() {
    try {
      const [a, c, p] = await Promise.all([api.getActionItems(), api.getChats(), api.getPeople().catch(() => [])]);
      setPeople(p);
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

  const rawName = (i) => i.person || (String(i.chat_id).endsWith('@g.us') ? chats.find(c => c.chat_id === i.chat_id)?.name : i.assignee) || i.assignee || 'לא ידוע';
  const whoIs = (i) => resolvePerson(i, rawName(i), people);
  const personOf = (i) => whoIs(i).title;
  const groupOf = (i) => (String(i.chat_id).endsWith('@g.us') ? chats.find(c => c.chat_id === i.chat_id)?.name : '');

  const toggle = (id) => setChecked(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  // Marks a whole card, or clears it when everything in it is already marked.
  const toggleAll = (list) => setChecked(prev => {
    const next = new Set(prev);
    const all = list.every(i => next.has(i.id));
    for (const i of list) { if (all) next.delete(i.id); else next.add(i.id); }
    return next;
  });
  // Only what is still open counts: an item may have been closed elsewhere meanwhile.
  const marked = items.filter(i => checked.has(i.id) && isOpen(i)).map(i => i.id);
  // Sequential: parallel writes to the JSON store overwrite each other.
  const approve = () => run(async () => {
    for (const id of marked) await api.toggleActionItem(id, true);
    setChecked(new Set());
    setLastClosed(marked);
  });
  const undo = () => run(async () => {
    for (const id of lastClosed) await api.toggleActionItem(id, false);
    setLastClosed([]);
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
      if (!map.has(person)) map.set(person, []);
      map.get(person).push(i);
    }
    const urgency = (list) => (list.some(isOverdue) ? 100000 : 0) + Math.max(...list.map(i => daysSince(i.created_at)));
    const sorted = [...map]
      .map(([person, list]) => [person, list.sort((a, b) => new Date(a.created_at) - new Date(b.created_at))])
      .sort((a, b) => urgency(b[1]) - urgency(a[1]));
    const known = cardOrder.current[direction];
    const added = sorted.map(([person]) => person).filter(p => !known.includes(p));
    const order = known.length ? [...added, ...known] : added; // new people go on top
    cardOrder.current[direction] = order;
    return sorted
      .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
      .filter(([person, list]) => !term || list.some(i => `${person} ${whoIs(i).sub} ${rawName(i)} ${i.task}`.includes(term)));
  }

  // Whoever had something just closed and still has open items.
  const closedPeople = [...new Set(items.filter(i => lastClosed.includes(i.id)).map(personOf))];
  const leftOver = closedPeople
    .map(person => [person, items.filter(i => isOpen(i) && personOf(i) === person).length])
    .filter(([, n]) => n > 0);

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

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18, alignItems: 'start' }}>
        {COLUMNS.map(col => {
          const groups = clusters(col.direction);
          return (
            <section key={col.direction}>
              <h3 style={{ marginBottom: 10 }}>{col.title} ({groups.reduce((n, [, list]) => n + list.length, 0)})</h3>
              {!groups.length && <div className="glass-card empty-state">{col.empty}</div>}
              {groups.map(([person, list]) => (
                <div key={person} className="glass-card" style={{ padding: 14, marginBottom: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <strong>
                      {col.direction === 'waiting_on_them' && 'ממתין מ־'}<bdi>{person}</bdi>
                      {[...new Set(list.map(groupOf))].filter(g => g && g !== person).map(g => ` · ${g}`)}
                    </strong>
                    {list.length > 1 && (
                      <button className="btn btn-sm" style={{ flexShrink: 0 }} onClick={() => toggleAll(list)} disabled={busy}>
                        {list.every(i => checked.has(i.id)) ? 'בטל סימון' : `סמן הכל (${list.length})`}
                      </button>
                    )}
                  </div>
                  {whoIs(list[0]).sub && <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{whoIs(list[0]).sub}</div>}
                  {list.map(item => (
                    <div key={item.id} style={{ borderTop: '1px solid var(--border-color)', marginTop: 10, paddingTop: 10 }}>
                      <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
                        <input type="checkbox" checked={checked.has(item.id)} onChange={() => toggle(item.id)} disabled={busy} title={col.done} style={{ width: 18, height: 18, marginTop: 2, flexShrink: 0, cursor: 'pointer' }} />
                        <span style={checked.has(item.id) ? { textDecoration: 'line-through', color: 'var(--text-secondary)' } : undefined}>{item.task}</span>
                      </label>
                      <div style={{ fontSize: '0.8rem', color: isOverdue(item) ? 'var(--accent-danger)' : 'var(--text-secondary)', margin: '4px 0 8px' }}>
                        {age(daysSince(item.created_at))}
                        {item.deadline && ` · יעד ${new Date(`${item.deadline}T00:00:00`).toLocaleDateString('he-IL')}${isOverdue(item) ? ' (באיחור)' : ''}`}
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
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

      {/* Sticky at the bottom so that nothing above it moves. */}
      {(marked.length > 0 || lastClosed.length > 0) && (
        <div className="glass-card" style={{ position: 'sticky', bottom: 12, zIndex: 20, padding: 12, marginTop: 14, background: '#fff', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          {marked.length > 0 ? (
            <>
              <button className="btn btn-success" onClick={approve} disabled={busy}>אשר ({marked.length}) שבוצעו</button>
              <button className="btn" onClick={() => setChecked(new Set())} disabled={busy}>בטל סימון</button>
            </>
          ) : (
            <>
              <span>נסגרו {lastClosed.length} משימות</span>
              <button className="btn btn-sm" onClick={undo} disabled={busy}>בטל</button>
              {leftOver.map(([person, n]) => (
                <button key={person} className="btn btn-sm" onClick={() => setSearch(person)}>נשארו {n} אצל {person} · הצג</button>
              ))}
              {search && <button className="btn btn-sm" onClick={() => setSearch('')}>הצג את כולם</button>}
            </>
          )}
        </div>
      )}
    </>
  );
}
