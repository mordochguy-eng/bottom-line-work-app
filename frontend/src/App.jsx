import { useEffect, useState } from 'react';
import { ToastProvider } from './components/Toast.jsx';
import { api } from './api.js';
import FollowUpPage from './pages/FollowUpPage.jsx';
import HomePage from './pages/HomePage.jsx';
import GroupsPage from './pages/GroupsPage.jsx';
import TasksPage from './pages/TasksPage.jsx';
import ApprovalQueuePage from './pages/ApprovalQueuePage.jsx';
import ScheduledMessagesPage from './pages/ScheduledMessagesPage.jsx';
import ActivityLogPage from './pages/ActivityLogPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import WhatsAppStatusBanner from './components/WhatsAppStatusBanner.jsx';

const NAV_ITEMS = [
  { key: 'home', label: 'מעקב', icon: '🎯' },
  { key: 'summaries', label: 'סיכומים', icon: '📰' },
  { key: 'groups', label: 'קבוצות מעקב', icon: '💬' },
  { key: 'tasks', label: 'משימות', icon: '✅' },
  { key: 'queue', label: 'תור אישור תגובות', icon: '📥' },
  { key: 'scheduled', label: 'הודעות מתוזמנות', icon: '🕐' },
  { key: 'activity', label: 'יומן פעולות', icon: '🕘' },
  { key: 'settings', label: 'הגדרות', icon: '⚙️' }
];

function AppInner() {
  const [activeTab, setActiveTab] = useState('home');
  const [pendingCount, setPendingCount] = useState(0);
  // A group's "✉️ הודעה" shortcut sets this and jumps to the scheduled-
  // messages tab, which opens straight into a pre-filled compose modal.
  const [composePrefill, setComposePrefill] = useState(null);

  function openComposeFor(chat) {
    setComposePrefill({ chat_id: chat.chat_id, display_name: chat.name });
    setActiveTab('scheduled');
  }

  useEffect(() => {
    let cancelled = false;
    async function pollQueue() {
      try {
        const queue = await api.getApprovalQueue();
        if (!cancelled) setPendingCount(queue.filter(q => q.status === 'pending').length);
      } catch { /* silent — polled in the background */ }
    }
    pollQueue();
    const interval = setInterval(pollQueue, 15000);
    return () => { cancelled = true; clearInterval(interval); };
  }, []);

  const Page = {
    home: FollowUpPage,
    summaries: HomePage,
    groups: GroupsPage,
    tasks: TasksPage,
    queue: ApprovalQueuePage,
    scheduled: ScheduledMessagesPage,
    activity: ActivityLogPage,
    settings: SettingsPage
  }[activeTab];

  return (
    <div className="app-shell">
      <img className="app-header-banner" src="/header-banner.png" alt="שחר-און" />
      <div className="app-container">
        <aside className="sidebar">
          <div className="sidebar-logo">
            <div className="sidebar-logo-icon">📊</div>
            <div className="sidebar-logo-text">
              <h1>בשורה התחתונה</h1>
              <span>עבודה</span>
            </div>
          </div>
          <ul className="sidebar-menu">
            {NAV_ITEMS.map(item => (
              <li key={item.key} className={`sidebar-item ${activeTab === item.key ? 'active' : ''}`}>
                <button onClick={() => setActiveTab(item.key)}>
                  <span className="icon">{item.icon}</span>
                  <span>{item.label}</span>
                  {item.key === 'queue' && pendingCount > 0 && <span className="sidebar-badge">{pendingCount}</span>}
                </button>
              </li>
            ))}
          </ul>
          <div className="sidebar-footer">דשבורד וואטסאפ אישי לעבודה</div>
        </aside>
        <main className="main-content">
          <WhatsAppStatusBanner onOpenSettings={() => setActiveTab('settings')} />
          <Page onCompose={openComposeFor} prefill={composePrefill} onConsumePrefill={() => setComposePrefill(null)} />
        </main>
      </div>
      <img className="app-footer-banner" src="/footer-banner.jpg" alt="שחר-און" />
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppInner />
    </ToastProvider>
  );
}
