import React, { useState, useEffect, useRef } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './AuthContext';
import { supabase } from './api';
import { subscribeToMessagePoll, getPeople, getBlocName, displayName, notificationsOn, useNotificationsOn, playPing, plainText, ANNOUNCEMENTS_ROOM } from './live';
import Login from './Login';
import Chat from './Chat';
import ResolutionUploads from './ResolutionUploads';
import Dashboard from './Dashboard';
import SoddyBot from './SoddyBot';
import Admin from './Admin';
import Pois from './Pois';
import Announcements from './Announcements';
import SpeakersTimer from './SpeakersTimer';
import Schedule from './Schedule';
import SetPassword    from './auth-pages/SetPassword';
import ForgotPassword from './auth-pages/ForgotPassword';
import ResetPassword  from './auth-pages/ResetPassword';
import Onboarding     from './auth-pages/Onboarding';
import Loader from './Loader';
import ThemeSwitch from './ThemeSwitch';
import { isAdminRole, displayName as personName, roleLabel } from './people';
import { useDocTerms } from './committees';
import { useSoddyStatus } from './soddy';
import SponsorStrip, { STRIP_H } from './Sponsors';

// ─── TYPES ────────────────────────────────────────────────────────────────────
interface Notification {
  id: string;           // message id: one notification per message, ever
  room: string;         // recipient_group
  kind: 'global' | 'bloc' | 'dm' | 'announcement';
  title: string;        // where it happened
  sender: string;
  content: string;
  timestamp: Date;
  read: boolean;
}
interface ToastItem { room: string; notif: Notification; count: number; version: number; leaving?: boolean; }

// ─── ICONS ────────────────────────────────────────────────────────────────────
const IconMega    = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>;
const IconChat    = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>;
const IconDocs    = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>;
const IconPoi     = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.8-.9L3 21l1.9-5.1a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8z"/><path d="M9.5 9a2.5 2.5 0 0 1 4.9.8c0 1.7-2.4 2.2-2.4 3.4"/><line x1="12" y1="16.5" x2="12.01" y2="16.5"/></svg>;
const IconHome    = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>;
const IconSpark   = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.3 6.3l2.5 2.5M15.2 15.2l2.5 2.5M6.3 17.7l2.5-2.5M15.2 8.8l2.5-2.5"/></svg>;
const IconShield  = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>;
const IconCal     = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>;
const IconTimer   = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="13" r="8"/><polyline points="12 9 12 13 14.5 15"/><line x1="9.5" y1="2.5" x2="14.5" y2="2.5"/></svg>;
const IconPlus    = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>;
const IconLogout  = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>;
const IconChevron = ({ dir = 'left' }: { dir?: 'left'|'right' }) => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">{dir === 'left' ? <polyline points="15 18 9 12 15 6"/> : <polyline points="9 18 15 12 9 6"/>}</svg>;
const IconClose   = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>;
const IconCheck   = () => <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>;
const IconUsers   = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>;
const IconBell    = ({ dot }: { dot?: boolean }) => (
  <span style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
    {dot && <span style={{ position: 'absolute', top: -2, right: -2, width: 7, height: 7, borderRadius: '50%', background: 'var(--accent)', border: '1.5px solid var(--bg)', display: 'block' }} />}
  </span>
);
const IconGlobe   = () => <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>;
const IconLock    = () => <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>;
const IconDM      = () => <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>;

// ─── HELPERS ──────────────────────────────────────────────────────────────────
const timeAgo = (d: Date) => {
  const s = Math.floor((Date.now() - d.getTime()) / 1000);
  if (s < 60)  return 'just now';
  if (s < 3600) return `${Math.floor(s/60)}m ago`;
  return `${Math.floor(s/3600)}h ago`;
};

const roomIcon = (room: string) => {
  if (room === ANNOUNCEMENTS_ROOM) return <IconMega />;
  if (room.startsWith('dm_'))   return <IconDM />;
  if (room.startsWith('bloc_')) return <IconLock />;
  return <IconGlobe />;
};

// ─── LOADING SCREEN ───────────────────────────────────────────────────────────
const LoadingScreen = ({ label }: { label: string }) => (
  <div style={{ height:'100vh', width:'100vw', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,var(--bg) 0%,var(--bg-2) 100%)', position:'fixed', inset:0, zIndex:9999 }}>
    <Loader />
    <p style={{ marginTop:24, color:'var(--accent)', fontWeight:500, letterSpacing:'2.5px', textTransform:'uppercase', fontSize:'11px', opacity:0.75 }}>{label}…</p>
  </div>
);

// ─── TOAST ────────────────────────────────────────────────────────────────────
// One toast per conversation: more messages in the same chat update it ("3 new")
// and restart its timer instead of stacking.
const Toast = ({ t, onDismiss, onGo }: { t: ToastItem; onDismiss: () => void; onGo: () => void }) => {
  useEffect(() => {
    const h = setTimeout(onDismiss, 6000);
    return () => clearTimeout(h);
  }, [t.version]);
  const n = t.notif;
  const showSender = n.kind === 'global' || n.kind === 'bloc';
  return (
    <div className={`toast-card${t.leaving ? ' is-leaving' : ''}`} onClick={onGo} role="status">
      <span className="toast-ico">{roomIcon(n.room)}</span>
      <div className="toast-body">
        <div className="toast-top">
          <strong>{n.title}</strong>
          {t.count > 1 && <span className="toast-count">{t.count} new</span>}
        </div>
        <p>{showSender && <b>{n.sender}: </b>}{n.content}</p>
      </div>
      <button className="toast-x" aria-label="Dismiss" onClick={e => { e.stopPropagation(); onDismiss(); }}><IconClose /></button>
      <span className="toast-bar"><span key={t.version} /></span>
    </div>
  );
};

// ─── NOTIFICATION PANEL ───────────────────────────────────────────────────────
const NotifPanel = ({
  notifs, on, onToggle, onClose, onMarkAllRead, onClear, onGo,
}: {
  notifs: Notification[]; on: boolean; onToggle: () => void;
  onClose: () => void; onMarkAllRead: () => void; onClear: () => void; onGo: (n: Notification) => void;
}) => {
  const unread = notifs.filter(n => !n.read).length;
  return (
    <div className="notif-panel" role="dialog" aria-label="Notifications">
      <div className="np-head">
        <strong>Notifications</strong>
        {unread > 0 && <span className="np-count">{unread}</span>}
        <span style={{ flex: 1 }} />
        {unread > 0 && <button className="np-link" onClick={onMarkAllRead}>Mark all read</button>}
        <button className="np-close" onClick={onClose} aria-label="Close"><IconClose /></button>
      </div>
      <button className="np-toggle" role="switch" aria-checked={on} onClick={onToggle}>
        <span><b>Pop-ups and sound</b><small>{on ? 'On. New messages pop up here and ping.' : 'Off. You’ll still see unread counts.'}</small></span>
        <span className={`np-switch${on ? ' is-on' : ''}`}><span /></span>
      </button>
      <div className="np-list">
        {notifs.length === 0 ? (
          <div className="np-empty"><b>You’re all caught up</b><span>New messages and announcements show up here.</span></div>
        ) : notifs.map(n => (
          <button key={n.id} onClick={() => onGo(n)} className={`np-item${n.read ? '' : ' is-unread'}`}>
            <span className="np-ico">{roomIcon(n.room)}</span>
            <span className="np-body">
              <span className="np-top"><b>{n.title}</b><time>{timeAgo(n.timestamp)}</time></span>
              <span className="np-text">{(n.kind === 'global' || n.kind === 'bloc') && <em>{n.sender}: </em>}{n.content}</span>
            </span>
          </button>
        ))}
      </div>
      {notifs.length > 0 && <div className="np-foot"><button className="np-link np-link--muted" onClick={onClear}>Clear all</button></div>}
    </div>
  );
};

// ─── NAV ITEM ─────────────────────────────────────────────────────────────────
const NavItem = ({ to, icon, label, badge, collapsed, isChair }: {
  to: string; icon: React.ReactNode; label: string;
  badge?: number; collapsed: boolean; isChair?: boolean;
}) => {
  const location = useLocation();
  const isActive = location.pathname === to;
  return (
    <Link to={to} title={collapsed ? label : undefined} style={{ textDecoration:'none', display:'block' }}>
      <div className={`nav-item ${isActive?'nav-active':''} ${isChair?'nav-chair':''}`} style={{ justifyContent:collapsed?'center':'flex-start' }}>
        <span className="nav-icon-wrap">{icon}</span>
        {!collapsed && <span className="nav-label">{label}</span>}
        {!collapsed && badge != null && badge > 0 && <span className="nav-badge">{badge > 99 ? '99+' : badge}</span>}
        {/* Collapsed badge dot */}
        {collapsed && badge != null && badge > 0 && (
          <span style={{ position:'absolute', top:4, right:4, width:7, height:7, borderRadius:'50%', background:'var(--accent)', border:'1.5px solid var(--border)' }} />
        )}
      </div>
    </Link>
  );
};

// ─── ROUTE GUARDS ─────────────────────────────────────────────────────────────
const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen label="Authenticating" />;
  return user ? <>{children}</> : <Navigate to="/login" />;
};

// ─── NEW BLOC MODAL ────────────────────────────────────────────────────────────
const NewBlocModal = ({ onClose, profile, authUser }: { onClose: ()=>void; profile: any; authUser: any }) => {
  const [step, setStep]           = useState<'name'|'members'>('name');
  const [blocName, setBlocName]   = useState('');
  const [users, setUsers]         = useState<any[]>([]);
  const [selected, setSelected]   = useState<string[]>([]);
  const [loading, setLoading]     = useState(false);
  const [done, setDone]           = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    supabase.from('users').select('*').eq('committee', profile?.committee).eq('role','Delegate').neq('id', authUser?.id)
      .then(({ data }) => { if (data) setUsers(data); });
    setTimeout(() => inputRef.current?.focus(), 80);
  }, []);

  const toggle = (id: string) => setSelected(p => p.includes(id) ? p.filter(x=>x!==id) : [...p,id]);

  const handleCreate = async () => {
    if (!blocName.trim() || selected.length===0) return;
    setLoading(true);
    const { data: bloc } = await supabase.from('blocs').insert([{ name:blocName, committee:profile?.committee }]).select().single();
    if (bloc) await supabase.from('bloc_members').insert([authUser.id,...selected].map(uid=>({ user_id:uid, bloc_id:bloc.id })));
    setDone(true);
    setTimeout(onClose, 1300);
  };

  return (
    <div onClick={e=>{ if(e.target===e.currentTarget) onClose(); }}
      style={{ position:'fixed', inset:0, zIndex:2000, background:'rgba(0,0,0,0.7)', backdropFilter:'blur(12px)', WebkitBackdropFilter:'blur(12px)', display:'flex', alignItems:'center', justifyContent:'center', animation:'fadeIn 0.15s ease' }}>
      <style>{`@keyframes fadeIn{from{opacity:0}to{opacity:1}} @keyframes modalIn{from{opacity:0;transform:translateY(14px) scale(0.97)}to{opacity:1;transform:translateY(0) scale(1)}} .nbm{animation:modalIn 0.22s cubic-bezier(0.34,1.4,0.64,1);}`}</style>
      <div className="nbm" style={{ background:'var(--bg-elevated)', backdropFilter:'blur(24px)', border:'1px solid var(--border)', borderRadius:24, width:420, boxShadow:'0 32px 80px rgba(0,0,0,0.14),0 8px 24px rgba(0,0,0,0.07)', overflow:'hidden', maxHeight:'85vh', display:'flex', flexDirection:'column' }}>
        <div style={{ padding:'24px 24px 0', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
          <div>
            <p style={{ fontSize:'10px', fontWeight:500, textTransform:'uppercase', letterSpacing:'2px', color:'var(--accent)', marginBottom:4 }}>{step==='name'?'Step 1 of 2':'Step 2 of 2'}</p>
            <h2 style={{ fontSize:'18px', fontWeight:600, color:'var(--text-primary)', letterSpacing:'-0.5px', margin:0 }}>{done?'✓ Bloc Formed':step==='name'?'New Bloc Group Chat':'Add Delegates'}</h2>
          </div>
          <button onClick={onClose} style={{ width:32, height:32, borderRadius:10, border:'1px solid rgba(var(--tint),0.09)', background:'rgba(var(--tint),0.03)', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', color:'var(--text-muted)' }}><IconClose /></button>
        </div>
        <div style={{ margin:'16px 24px 0', height:3, background:'rgba(var(--tint),0.06)', borderRadius:99, overflow:'hidden' }}>
          <div style={{ height:'100%', width:step==='name'?'50%':'100%', background:'var(--accent)', borderRadius:99, transition:'width 0.3s ease' }} />
        </div>
        <div style={{ padding:'20px 24px 24px', display:'flex', flexDirection:'column', flex:1, minHeight:0 }}>
          {done ? (
            <div style={{ textAlign:'center', padding:'20px 0' }}>
              <div style={{ width:56, height:56, borderRadius:'50%', background:'rgba(34,197,94,0.10)', border:'2px solid rgba(34,197,94,0.25)', display:'flex', alignItems:'center', justifyContent:'center', margin:'0 auto 12px', fontSize:24 }}>✓</div>
              <p style={{ fontSize:'14px', color:'var(--text-secondary)', fontWeight:500 }}><strong style={{ color:'var(--text-primary)' }}>{blocName}</strong> created with {selected.length} member{selected.length!==1?'s':''}.</p>
            </div>
          ) : step==='name' ? (
            <>
              <input ref={inputRef} value={blocName} onChange={e=>setBlocName(e.target.value)} onKeyDown={e=>{ if(e.key==='Enter'&&blocName.trim()) setStep('members'); }} placeholder="e.g. Progressive Bloc, G7 Bloc…" style={{ width:'100%', padding:'13px 16px', border:'1px solid rgba(var(--tint),0.12)', borderRadius:12, fontSize:14, fontWeight:500, fontFamily:'var(--sans)', outline:'none', background:'var(--bg-2)', color:'var(--text-primary)', marginBottom:16, boxSizing:'border-box', transition:'border-color 0.15s,box-shadow 0.15s' }} onFocus={e=>{e.currentTarget.style.borderColor='var(--accent)';e.currentTarget.style.boxShadow='0 0 0 3px rgba(34,164,87,0.10)';}} onBlur={e=>{e.currentTarget.style.borderColor='rgba(var(--tint),0.12)';e.currentTarget.style.boxShadow='none';}} />
              <button disabled={!blocName.trim()} onClick={()=>setStep('members')} style={{ width:'100%', height:44, background:blocName.trim()?'var(--accent)':'rgba(var(--tint),0.06)', color:blocName.trim()?'#fff':'var(--text-muted)', border:'none', borderRadius:12, fontWeight:500, fontSize:13, cursor:blocName.trim()?'pointer':'not-allowed', fontFamily:'var(--sans)', transition:'all 0.15s', boxShadow:blocName.trim()?'0 4px 12px rgba(34,164,87,0.25)':'none' }}>Continue →</button>
            </>
          ) : (
            <>
              <p style={{ fontSize:12, color:'var(--text-muted)', fontWeight:500, marginBottom:10 }}>Select delegates for <strong style={{ color:'var(--text-primary)' }}>{blocName}</strong></p>
              <div style={{ flex:1, overflowY:'auto', border:'1px solid rgba(var(--tint),0.09)', borderRadius:12, marginBottom:14, background:'var(--bg-2)' }}>
                {users.length===0 && <p style={{ padding:20, textAlign:'center', color:'var(--text-muted)', fontSize:13 }}>No other delegates found</p>}
                {users.map((u,i) => { const s=selected.includes(u.id); return (
                  <div key={u.id} onClick={()=>toggle(u.id)} style={{ display:'flex', alignItems:'center', gap:12, padding:'11px 14px', cursor:'pointer', borderBottom:i<users.length-1?'1px solid rgba(var(--tint),0.06)':'none', background:s?'rgba(34,164,87,0.05)':'transparent', transition:'background 0.1s' }}>
                    <div style={{ width:18, height:18, borderRadius:5, border:`2px solid ${s?'var(--accent)':'rgba(var(--tint),0.15)'}`, background:s?'var(--accent)':'transparent', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, transition:'all 0.12s' }}>{s&&<span style={{ color:'#fff' }}><IconCheck /></span>}</div>
                    <span style={{ fontSize:13, fontWeight:500, color:s?'var(--text-primary)':'var(--text-secondary)' }}>{u.delegation}</span>
                  </div>
                ); })}
              </div>
              <div style={{ display:'flex', gap:8 }}>
                <button onClick={()=>setStep('name')} style={{ width:40, height:44, background:'rgba(var(--tint),0.04)', border:'1px solid rgba(var(--tint),0.09)', borderRadius:12, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', color:'var(--text-muted)', flexShrink:0 }}><IconChevron dir="left" /></button>
                <button disabled={selected.length===0||loading} onClick={handleCreate} style={{ flex:1, height:44, background:selected.length>0?'var(--accent)':'rgba(var(--tint),0.06)', color:selected.length>0?'#fff':'var(--text-muted)', border:'none', borderRadius:12, fontWeight:500, fontSize:13, cursor:selected.length>0?'pointer':'not-allowed', fontFamily:'var(--sans)', transition:'all 0.15s', boxShadow:selected.length>0?'0 4px 12px rgba(34,164,87,0.25)':'none' }}>
                  {loading?'Creating…':`Form Bloc${selected.length>0?` (${selected.length})`:''}` }
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// ─── APP SHELL ────────────────────────────────────────────────────────────────
const AppShell = () => {
  const { user, logout }          = useAuth();
  const [role, setRole]           = useState<string|null>(null);
  const [profile, setProfile]     = useState<any>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isMobile, setIsMobile]     = useState(window.innerWidth <= 768);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const [showBloc, setShowBloc]   = useState(false);
  const [showUserMenu, setShowUM] = useState(false);
  const [showNotifPanel, setShowNP] = useState(false);
  const [notifications, setNotifs] = useState<Notification[]>([]);
  const [toasts, setToasts]       = useState<ToastItem[]>([]);
  const docs                      = useDocTerms(profile?.committee);
  const soddy                     = useSoddyStatus(profile?.committee);
  const [notifOn, setNotifOn]     = useNotificationsOn();
  const navigate                  = useNavigate();
  const pathRef                   = useRef('/');

  const userMenuRef  = useRef<HTMLDivElement>(null);
  const notifPanelRef = useRef<HTMLDivElement>(null);
  const profileRef   = useRef<any>(null);
  const location     = useLocation();

  const isChair = role !== 'Delegate' && role !== null;
  const unreadCount = notifications.filter(n => !n.read && n.kind !== 'announcement').length;
  const unreadAll   = notifications.filter(n => !n.read).length;
  const unreadNews  = notifications.filter(n => !n.read && n.kind === 'announcement').length;
  useEffect(() => { pathRef.current = location.pathname; }, [location.pathname]);
  // Close mobile drawer on route change
  useEffect(() => { setMobileOpen(false); }, [location.pathname]);

  // ── Load profile ──
  useEffect(() => {
    if (user) {
      supabase.from('users').select('*').eq('id', user.id).single().then(({ data }) => {
        setProfile(data); profileRef.current = data;
        setRole(data?.role || 'Delegate');
      });
    } else { setRole(null); }
  }, [user]);

  // ── POI badge: what needs this person's attention (chairs: reviews; delegates: answers) ──
  const [poiCount, setPoiCount] = useState(0);
  useEffect(() => {
    if (!user || !profile?.committee) return;
    const chair = profile.role !== 'Delegate';
    const count = async () => {
      if (document.hidden) return;
      const { data } = await supabase.rpc('poi_feed');
      const rows: any[] = data || [];
      setPoiCount(chair
        ? rows.filter(p => p.question_status === 'pending' || p.answer_status === 'pending'
            || ((p.to_dais || p.to_user === user.id) && p.question_status === 'approved' && (!p.answer_status || p.answer_status === 'rejected'))).length
        : rows.filter(p => p.to_user === user.id && p.question_status === 'approved' && (!p.answer_status || p.answer_status === 'rejected')).length);
    };
    count();
    const t = setInterval(count, 30000);
    return () => clearInterval(t);
  }, [user?.id, profile?.committee, profile?.role, location.pathname === '/pois']);

  // ── Notifications: one per message, grouped toasts, respects the on/off switch ──
  useEffect(() => {
    if (!user) return;
    return subscribeToMessagePoll(async (incoming) => {
      const p = profileRef.current;
      if (!p || !incoming.length) return;
      const chair = p.role !== 'Delegate';
      const relevant = incoming.filter(m => m.sender_id !== user.id && (
        m.recipient_group === ANNOUNCEMENTS_ROOM ||
        m.recipient_group === p.committee ||
        (m.recipient_group?.startsWith('dm_') && m.recipient_group.includes(user.id)) ||
        (m.recipient_group?.startsWith('bloc_') && !chair)   // chairs see bloc unread counts in Chat, without pings
      ));
      if (!relevant.length) return;

      const people = await getPeople(relevant.map(m => m.sender_id));
      const built: Notification[] = await Promise.all(relevant.map(async m => {
        const room = m.recipient_group;
        const sender = displayName(people.get(m.sender_id));
        const kind: Notification['kind'] = room === ANNOUNCEMENTS_ROOM ? 'announcement' : room.startsWith('dm_') ? 'dm' : room.startsWith('bloc_') ? 'bloc' : 'global';
        const title = kind === 'announcement' ? 'Announcement' : kind === 'dm' ? sender : kind === 'bloc' ? await getBlocName(room) : 'Global Committee';
        const raw = kind === 'announcement' ? plainText(m.content) : (m.content || '');
        return { id: String(m.id), room, kind, title, sender, content: raw.length > 160 ? raw.slice(0, 157) + '…' : raw, timestamp: new Date(), read: false };
      }));

      const path = pathRef.current;
      const lookingAt = (n: Notification) => !document.hidden &&
        (n.kind === 'announcement' ? path === '/announcements' : path === '/chat');

      let added: Notification[] = [];
      setNotifs(prev => {
        const have = new Set(prev.map(n => n.id));
        added = built.filter(n => !have.has(n.id)).map(n => ({ ...n, read: lookingAt(n) }));
        return added.length ? [...added.slice().reverse(), ...prev].slice(0, 50) : prev;
      });

      if (!notificationsOn()) return;
      const pop = built.filter(n => !lookingAt(n));
      if (!pop.length) return;
      playPing(pop.some(n => n.kind === 'dm'));
      setToasts(prev => {
        const next = prev.filter(t => !t.leaving);
        for (const n of pop) {
          const i = next.findIndex(t => t.room === n.room);
          if (i >= 0) next[i] = { ...next[i], notif: n, count: next[i].count + 1, version: next[i].version + 1 };
          else next.push({ room: n.room, notif: n, count: 1, version: 1 });
        }
        return next.slice(-3);
      });
    });
  }, [user?.id]);

  // Turning notifications off clears anything on screen straight away
  useEffect(() => { if (!notifOn) setToasts([]); }, [notifOn]);

  // ── Mark notifications read where they're being looked at ──
  useEffect(() => {
    const onChat = location.pathname === '/chat', onNews = location.pathname === '/announcements';
    if (!onChat && !onNews) return;
    setNotifs(prev => prev.some(n => !n.read && (n.kind === 'announcement' ? onNews : onChat))
      ? prev.map(n => (n.kind === 'announcement' ? onNews : onChat) ? { ...n, read: true } : n) : prev);
    setToasts(prev => prev.filter(t => t.notif.kind === 'announcement' ? !onNews : !onChat));
  }, [location.pathname]);

  const goTo = (n: Notification) => {
    setNotifs(p => p.map(x => x.room === n.room ? { ...x, read: true } : x));
    setToasts(p => p.filter(t => t.room !== n.room));
    setShowNP(false);
    navigate(n.kind === 'announcement' ? '/announcements' : `/chat?room=${encodeURIComponent(n.room)}`);
  };

  // ── Outside click handlers ──
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) setShowUM(false);
      if (notifPanelRef.current && !notifPanelRef.current.contains(e.target as Node)) setShowNP(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const dismissToast = (room: string) => {
    setToasts(p => p.map(t => t.room === room ? { ...t, leaving: true } : t));
    setTimeout(() => setToasts(p => p.filter(t => !(t.room === room && t.leaving))), 220);
  };

  const sidebarW = collapsed ? 68 : 240;
  const showStrip = !!user && location.pathname !== '/login';

  return (
    <div style={{ display:'flex', height:'100dvh', width:'100vw', overflow:'hidden', background:'var(--bg-base)', fontFamily:'var(--sans)', ['--strip-h' as any]: showStrip ? `${STRIP_H}px` : '0px' }}>
      <style>{`
        /* ── Nav item (website-style: quiet text, green active rail) ── */
        .nav-item { display:flex; align-items:center; gap:11px; padding:9px 12px; border-radius:10px; font-size:13.5px; font-weight:400; color:var(--text-muted); cursor:pointer; transition:color .3s var(--ease), background .3s var(--ease); border:0; margin-bottom:2px; white-space:nowrap; position:relative; user-select:none; letter-spacing:-0.005em; }
        .nav-label { flex:1; overflow:hidden; text-overflow:ellipsis; transition:opacity 0.15s; }
        .nav-item::before { content:''; position:absolute; left:0; top:9px; bottom:9px; width:2px; border-radius:2px; background:var(--green); transform:scaleY(0); transition:transform .4s var(--ease-out); }
        .nav-item:hover { background:var(--bg-2); color:var(--text-primary); }
        .nav-item.nav-active { background:var(--bg-3); color:var(--text-primary); }
        .nav-item.nav-active::before { transform:none; }
        .nav-item.nav-active .nav-icon-wrap { opacity:1; color:var(--green-2); }
        .nav-icon-wrap { display:flex; align-items:center; justify-content:center; flex-shrink:0; opacity:0.7; transition:opacity .3s; }
        .nav-item:hover .nav-icon-wrap { opacity:1; }
        .nav-badge { background:var(--green); color:#fff; font-family:var(--mono); font-size:10px; font-weight:500; padding:1px 7px; border-radius:99px; flex-shrink:0; }
        .nav-chair .nav-icon-wrap { color:var(--green-mint); }

        /* ── Section labels ── */
        .side-label { font-size:11px; font-weight:400; text-transform:uppercase; letter-spacing:.08em; color:var(--text-muted); padding-left:12px; margin-bottom:8px; }
        .side-label--green { color:var(--green-mint); }
        .side-rule { height:1px; background:var(--border); }

        /* ── Round icon buttons (toggle, bell) ── */
        .sidebar-toggle, .bell-btn { width:32px; height:32px; border-radius:99px; border:0; box-shadow:inset 0 0 0 1px var(--border); background:transparent; cursor:pointer; display:flex; align-items:center; justify-content:center; color:var(--text-muted); transition:all .3s var(--ease); flex-shrink:0; position:relative; }
        .sidebar-toggle:hover, .bell-btn:hover { background:var(--ink); color:var(--bg); box-shadow:none; }
        .bell-btn.has-unread { color:var(--green-2); box-shadow:inset 0 0 0 1px var(--accent-border); }

        /* ── New Bloc btn (ghost pill) ── */
        .new-bloc-btn { display:flex; align-items:center; justify-content:center; gap:8px; width:100%; height:38px; padding:0 14px; border-radius:99px; border:0; box-shadow:inset 0 0 0 1px var(--line-2); background:transparent; color:var(--text-primary); font-size:13px; font-weight:500; cursor:pointer; transition:all .4s var(--ease); font-family:var(--sans); }
        .new-bloc-btn:hover { background:var(--green); color:#fff; box-shadow:none; }

        /* ── Notification panel ── */
        .notif-panel { position:fixed; bottom:80px; left:12px; width:340px; max-width:calc(100vw - 24px); background:var(--bg-2); border:1px solid var(--border); border-radius:16px; box-shadow:var(--shadow-lg); overflow:hidden; animation:panelIn .25s var(--ease-out); z-index:600; display:flex; flex-direction:column; }
        @keyframes panelIn { from{opacity:0;transform:translateY(8px)} to{opacity:1;transform:none} }
        .np-head { display:flex; align-items:center; gap:8px; padding:14px 14px 10px 16px; }
        .np-head strong { font-size:14px; font-weight:600; color:var(--text-primary); }
        .np-count { background:var(--green); color:#fff; font-size:10.5px; font-weight:600; padding:1px 7px; border-radius:99px; }
        .np-link { background:none; border:0; cursor:pointer; font:500 12px var(--sans); color:var(--green-2); padding:4px 8px; border-radius:8px; }
        .np-link:hover { background:var(--green-wash); }
        .np-link--muted { color:var(--text-muted); }
        .np-link--muted:hover { color:#EF4444; background:rgba(239,68,68,.08); }
        .np-close { width:28px; height:28px; border-radius:99px; border:0; background:transparent; color:var(--text-muted); cursor:pointer; display:grid; place-items:center; }
        .np-close:hover { background:var(--bg-3); color:var(--text-primary); }
        .np-toggle { display:flex; align-items:center; gap:12px; margin:0 10px 8px; padding:10px 12px; border:0; border-radius:12px; background:var(--bg-3); cursor:pointer; text-align:left; color:var(--text-primary); }
        .np-toggle > span:first-child { flex:1; display:flex; flex-direction:column; gap:2px; }
        .np-toggle b { font-size:13px; font-weight:500; }
        .np-toggle small { font-size:11.5px; color:var(--text-muted); }
        .np-switch { width:36px; height:22px; border-radius:99px; background:var(--border-strong); position:relative; transition:background .2s; flex-shrink:0; }
        .np-switch > span { position:absolute; top:3px; left:3px; width:16px; height:16px; border-radius:99px; background:#fff; box-shadow:0 1px 2px rgba(0,0,0,.25); transition:transform .2s var(--ease-out); }
        .np-switch.is-on { background:var(--green); }
        .np-switch.is-on > span { transform:translateX(14px); }
        .np-list { max-height:360px; overflow-y:auto; border-top:1px solid var(--border); }
        .np-item { display:flex; gap:10px; width:100%; padding:11px 16px; border:0; border-bottom:1px solid var(--border); background:transparent; cursor:pointer; text-align:left; color:var(--text-primary); }
        .np-item:last-child { border-bottom:0; }
        .np-item:hover { background:var(--bg-3); }
        .np-item.is-unread { background:var(--green-wash); }
        .np-ico { width:28px; height:28px; border-radius:99px; display:grid; place-items:center; background:rgba(var(--tint),0.06); color:var(--text-muted); flex-shrink:0; }
        .np-item.is-unread .np-ico { color:var(--green-2); }
        .np-body { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
        .np-top { display:flex; gap:8px; align-items:baseline; }
        .np-top b { flex:1; min-width:0; font-size:13px; font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .np-top time { font-size:11px; color:var(--text-muted); white-space:nowrap; }
        .np-text { font-size:12.5px; color:var(--text-muted); line-height:1.4; overflow:hidden; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; }
        .np-text em { font-style:normal; color:var(--text-secondary); }
        .np-empty { padding:32px 16px; text-align:center; display:flex; flex-direction:column; gap:4px; }
        .np-empty b { font-size:13px; font-weight:500; color:var(--text-primary); }
        .np-empty span { font-size:12px; color:var(--text-muted); }
        .np-foot { padding:8px 10px; border-top:1px solid var(--border); display:flex; justify-content:flex-end; }

        /* ── Toasts: one per conversation, newest at the bottom ── */
        .toast-stack { position:fixed; right:20px; bottom:20px; z-index:3000; display:flex; flex-direction:column; gap:8px; pointer-events:none; width:340px; }
        .toast-card { pointer-events:auto; position:relative; display:flex; align-items:flex-start; gap:11px; padding:12px 12px 14px 14px; background:var(--bg-2); border:1px solid var(--border); border-radius:14px; box-shadow:var(--shadow-lg); overflow:hidden; cursor:pointer; animation:toastIn .28s var(--ease-out); transition:transform .2s var(--ease-out), opacity .2s; }
        .toast-card:hover { transform:translateY(-1px); }
        .toast-card.is-leaving { opacity:0; transform:translateX(12px); }
        @keyframes toastIn { from{opacity:0;transform:translateY(10px) scale(.98)} to{opacity:1;transform:none} }
        .toast-ico { width:32px; height:32px; border-radius:99px; display:grid; place-items:center; background:var(--green-wash); color:var(--green-2); flex-shrink:0; }
        .toast-body { flex:1; min-width:0; }
        .toast-top { display:flex; align-items:center; gap:8px; }
        .toast-top strong { font-size:13px; font-weight:600; color:var(--text-primary); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .toast-count { font-size:10.5px; font-weight:600; color:var(--green-2); background:var(--green-wash); padding:1px 7px; border-radius:99px; white-space:nowrap; }
        .toast-body p { margin-top:2px; font-size:12.5px; color:var(--text-secondary); line-height:1.4; overflow:hidden; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; }
        .toast-body p b { font-weight:500; color:var(--text-primary); }
        .toast-x { width:24px; height:24px; border-radius:99px; border:0; background:transparent; color:var(--text-muted); cursor:pointer; display:grid; place-items:center; flex-shrink:0; }
        .toast-x:hover { background:var(--bg-3); color:var(--text-primary); }
        .toast-bar { position:absolute; left:0; right:0; bottom:0; height:2px; background:rgba(var(--tint),0.06); }
        .toast-bar > span { display:block; height:100%; background:var(--green); animation:toastProgress 6s linear forwards; }
        @keyframes toastProgress { from{width:100%} to{width:0%} }
        @media (max-width: 768px) {
          .toast-stack { left:12px; right:12px; width:auto; bottom:calc(72px + env(safe-area-inset-bottom)); }
        }
        @media (prefers-reduced-motion: reduce) { .toast-card, .notif-panel { animation:none; } .toast-bar > span { animation:none; width:0; } }

        /* ── User footer ── */
        .user-footer { border-top:1px solid var(--border); padding-top:12px; margin-top:12px; }
        .user-row { display:flex; align-items:center; gap:10px; padding:8px 10px; border-radius:10px; cursor:pointer; transition:background .3s var(--ease); position:relative; }
        .user-row:hover { background:var(--bg-2); }
        .user-avatar { width:32px; height:32px; background:var(--green-deep); box-shadow:inset 0 0 0 1px var(--accent-border); border-radius:99px; display:flex; align-items:center; justify-content:center; font-family:var(--mono); font-size:11px; font-weight:500; color:var(--green-mint); flex-shrink:0; letter-spacing:0.02em; }
        .user-menu { position:fixed; bottom:72px; left:12px; width:220px; background:var(--bg-2); border:1px solid var(--border); border-radius:14px; box-shadow:var(--shadow-lg); overflow:hidden; animation:slideUp .35s var(--ease-out); z-index:700; }
        @keyframes slideUp { from{opacity:0;transform:translateY(6px)} to{opacity:1;transform:none} }
        .user-menu-item { display:flex; align-items:center; gap:10px; padding:11px 14px; font-size:13px; font-weight:400; color:var(--text-primary); cursor:pointer; transition:background 0.1s; font-family:var(--sans); }
        .user-menu-item:hover { background:var(--bg-3); }
        .user-menu-item.danger { color:#EF4444; }
        .user-menu-item.danger:hover { background:rgba(239,68,68,0.10); }
        .user-menu-divider { height:1px; background:var(--border); margin:4px 0; }

        /* ── Mobile overlay backdrop ── */
        .mobile-drawer-backdrop {
          position:fixed; inset:0; background:rgba(0,0,0,0.45);
          backdrop-filter:blur(6px); z-index:199;
          animation:fadeIn 0.2s ease;
        }
        @keyframes fadeIn { from{opacity:0} to{opacity:1} }

        /* ── Mobile drawer ── */
        .mobile-drawer {
          position:fixed; top:0; left:0; bottom:0; width:280px;
          background:var(--bg-sidebar);
          backdrop-filter:saturate(200%) blur(24px);
          -webkit-backdrop-filter:saturate(200%) blur(24px);
          border-right:1px solid var(--border);
          z-index:200; padding:20px 12px 16px;
          display:flex; flex-direction:column;
          transform:translateX(-100%);
          transition:transform 0.28s cubic-bezier(0.4,0,0.2,1);
          box-shadow:4px 0 24px rgba(0,0,0,0.15);
        }
        .mobile-drawer.open { transform:translateX(0); }

        /* ── Bottom tab bar ── */
        .bottom-tab-bar {
          position:fixed; bottom:0; left:0; right:0; z-index:150;
          background:var(--bg-elevated);
          backdrop-filter:saturate(200%) blur(20px);
          -webkit-backdrop-filter:saturate(200%) blur(20px);
          border-top:1px solid var(--border);
          display:flex; align-items:center;
          padding:0 4px;
          padding-bottom:env(safe-area-inset-bottom);
          box-shadow:0 -4px 20px rgba(0,0,0,0.08);
          height:60px;
        }
        .tab-item {
          flex:1; display:flex; flex-direction:column;
          align-items:center; justify-content:center;
          gap:4px; padding:8px 4px;
          border-radius:12px; cursor:pointer;
          color:var(--text-muted); font-size:9px;
          font-weight:500; text-transform:uppercase;
          letter-spacing:0.5px; text-decoration:none;
          transition:color 0.12s, background 0.12s;
          position:relative;
        }
        .tab-item.active { color:var(--accent); }
        .tab-item:hover  { background:var(--accent-soft); color:var(--accent); }
        .tab-badge {
          position:absolute; top:4px; right:calc(50% - 16px);
          min-width:16px; height:16px; border-radius:99px;
          background:var(--accent); color:#fff;
          font-size:9px; font-weight:600;
          display:flex; align-items:center; justify-content:center;
          padding:0 4px;
          border:1.5px solid var(--bg-elevated);
        }
      `}</style>

      {/* ═══ SIDEBAR — desktop only ══════════════════════════════════════════════ */}
      {user && !isMobile && (
        <aside style={{ width:sidebarW, flexShrink:0, background:'var(--bg-sidebar)', backdropFilter:'saturate(200%) blur(24px)', WebkitBackdropFilter:'saturate(200%) blur(24px)', borderRight:'1px solid var(--border)', display:'flex', flexDirection:'column', padding:'20px 12px 16px', zIndex:100, transition:'width 0.22s cubic-bezier(0.4,0,0.2,1)', overflow:'visible', boxShadow:'2px 0 12px rgba(0,0,0,0.04)', minWidth:sidebarW, maxWidth:sidebarW }}>

          {/* Logo + collapse */}
          <div style={{ display:'flex', alignItems:'center', justifyContent:collapsed?'center':'space-between', marginBottom:28, paddingLeft:collapsed?0:4 }}>
            {!collapsed && <Link to="/" className="brand" aria-label="SODMUN home"><span className="brand__mark" aria-hidden="true" />SODMUN</Link>}
            <button className="sidebar-toggle" onClick={()=>setCollapsed(c=>!c)} title={collapsed?'Expand':'Collapse'}>
              <IconChevron dir={collapsed?'right':'left'} />
            </button>
          </div>

          {/* Section label */}
          {!collapsed && <p className="side-label">Platform</p>}
          {collapsed  && <div className="side-rule" style={{ margin:'0 4px 10px' }} />}

          {/* Main nav */}
          <nav style={{ display:'flex', flexDirection:'column', gap:0 }}>
            <NavItem to="/"              icon={<IconHome />} label="Home"          collapsed={collapsed} />
            <NavItem to="/chat"          icon={<IconChat />} label="Chat"          collapsed={collapsed} badge={unreadCount} />
            <NavItem to="/announcements" icon={<IconMega />} label="Announcements" collapsed={collapsed} badge={unreadNews} />
            <NavItem to="/pois"          icon={<IconPoi />}  label="E-POI chits"          collapsed={collapsed} badge={poiCount} />
            <NavItem to="/resolutions"   icon={<IconDocs />} label={docs.Many}   collapsed={collapsed} />
            {soddy.on && <NavItem to="/soddy" icon={<IconSpark />} label="Soddy AI" collapsed={collapsed} />}
            {isAdminRole(role) && <NavItem to="/admin" icon={<IconShield />} label="Admin" collapsed={collapsed} />}
            <NavItem to="/schedule" icon={<IconCal />} label="Schedule" collapsed={collapsed} />
            {isChair && <NavItem to="/timer" icon={<IconTimer />} label="Speech timer" collapsed={collapsed} />}
          </nav>

          {/* New Bloc btn — delegates only */}
          {!isChair && (
            <div style={{ marginTop:16 }}>
              {!collapsed && <div className="side-rule" style={{ marginBottom:12 }} />}
              <button className="new-bloc-btn" onClick={()=>setShowBloc(true)} title="Form a new alliance" style={{ padding:collapsed?'9px 0':undefined, gap:collapsed?0:7 }}>
                <IconPlus />
                {!collapsed && 'New Bloc Group Chat'}
              </button>
            </div>
          )}


          <div style={{ flex:1 }} />

          {/* ── Theme ── */}
          <div style={{ padding:'0 4px 12px', display:'flex', justifyContent:'center' }}>
            {collapsed ? <ThemeSwitch compact /> : <div style={{ width:'100%' }}><ThemeSwitch /></div>}
          </div>

          {/* ── Notifications + User footer ── */}
          <div ref={notifPanelRef} style={{ position:'relative', marginBottom:8 }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:collapsed?'center':'space-between', padding:'6px 4px', marginBottom:2 }}>
              {!collapsed && (
                <span className="side-label" style={{ marginBottom:0 }}>Notifications</span>
              )}
              <button
                className={`bell-btn ${unreadAll>0?'has-unread':''}`}
                onClick={()=>setShowNP(v=>!v)}
                title={notifOn ? 'Notifications' : 'Notifications (pop-ups off)'}
              >
                <IconBell dot={unreadAll > 0} />
                {collapsed && unreadAll > 0 && (
                  <span style={{ position:'absolute', top:3, right:3, minWidth:14, height:14, borderRadius:99, background:'var(--accent)', color:'#fff', fontSize:8, fontWeight:600, display:'flex', alignItems:'center', justifyContent:'center', padding:'0 3px', border:'1.5px solid var(--border)' }}>
                    {unreadAll > 9 ? '9+' : unreadAll}
                  </span>
                )}
              </button>
            </div>

            {showNotifPanel && (
              <NotifPanel
                notifs={notifications}
                on={notifOn}
                onToggle={() => setNotifOn(!notifOn)}
                onClose={() => setShowNP(false)}
                onMarkAllRead={() => setNotifs(p => p.map(n => ({ ...n, read: true })))}
                onClear={() => setNotifs([])}
                onGo={goTo}
              />
            )}
          </div>

          {/* User row */}
          <div className="user-footer" ref={userMenuRef} style={{ position:'relative' }}>
            {showUserMenu && (
              <div className="user-menu">
                <div style={{ padding:'14px 14px 10px' }}>
                  <p style={{ fontSize:'12px', fontWeight:500, color:'var(--text-primary)', marginBottom:2 }}>{personName(profile)}</p>
                  <p style={{ fontSize:'11px', color:'var(--text-muted)', fontWeight:500 }}>{roleLabel(profile)} · {profile?.committee}</p>
                </div>
                <div className="user-menu-divider" />
                {!isChair && (
                  <>
                    <div className="user-menu-item" onClick={()=>{ setShowBloc(true); setShowUM(false); }}><IconUsers /> New Bloc Group Chat</div>
                    <div className="user-menu-divider" />
                  </>
                )}

                <div className="user-menu-item danger" onClick={()=>{ logout(); setShowUM(false); }}><IconLogout /> Sign out</div>
              </div>
            )}
            <div className="user-row" onClick={()=>setShowUM(v=>!v)}>
              <div className="user-avatar">{personName(profile).split(/\s+/).map((w: string) => w[0]).join('').slice(0,2).toUpperCase()}</div>
              {!collapsed && (
                <>
                  <div style={{ flex:1, minWidth:0, overflow:'hidden' }}>
                    <p style={{ fontSize:'12px', fontWeight:500, color:'var(--text-primary)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{personName(profile)}</p>
                    <p style={{ fontSize:'10px', color:'var(--text-muted)', fontWeight:500, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{profile?.committee}</p>
                  </div>
                  <div style={{ color:'var(--text-muted)', display:'flex', alignItems:'center', flexShrink:0 }}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="5" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="19" r="1.5" fill="currentColor"/></svg>
                  </div>
                </>
              )}
            </div>
          </div>
        </aside>
      )}

      {/* ═══ MOBILE DRAWER ══════════════════════════════════════════════════════ */}
      {user && isMobile && (
        <>
          {mobileOpen && <div className="mobile-drawer-backdrop" onClick={()=>setMobileOpen(false)} />}
          <div className={`mobile-drawer ${mobileOpen?'open':''}`}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:28, paddingLeft:4 }}>
              <Link to="/" className="brand" aria-label="SODMUN home"><span className="brand__mark" aria-hidden="true" />SODMUN</Link>
              <button className="sidebar-toggle" onClick={()=>setMobileOpen(false)}><IconClose /></button>
            </div>
            <p className="side-label">Platform</p>
            <nav style={{ display:'flex', flexDirection:'column', gap:0 }}>
              <NavItem to="/"              icon={<IconHome />} label="Home"          collapsed={false} />
              <NavItem to="/chat"          icon={<IconChat />} label="Chat"          collapsed={false} badge={unreadCount} />
              <NavItem to="/announcements" icon={<IconMega />} label="Announcements" collapsed={false} badge={unreadNews} />
              <NavItem to="/pois"          icon={<IconPoi />}  label="E-POI chits"          collapsed={false} badge={poiCount} />
              <NavItem to="/resolutions"   icon={<IconDocs />} label={docs.Many}   collapsed={false} />
              {soddy.on && <NavItem to="/soddy" icon={<IconSpark />} label="Soddy AI" collapsed={false} />}
              {isAdminRole(role) && <NavItem to="/admin" icon={<IconShield />} label="Admin" collapsed={false} />}
              <NavItem to="/schedule" icon={<IconCal />} label="Schedule" collapsed={false} />
              {isChair && <NavItem to="/timer" icon={<IconTimer />} label="Speech timer" collapsed={false} />}
            </nav>
            {!isChair && (
              <div style={{ marginTop:16 }}>
                <div style={{ height:1, background:'var(--border)', marginBottom:12 }} />
                <button className="new-bloc-btn" onClick={()=>{ setShowBloc(true); setMobileOpen(false); }}>
                  <IconPlus /> New Bloc Group Chat
                </button>
              </div>
            )}
            <div style={{ flex:1 }} />
            <button className="np-toggle" style={{ margin:'0 0 10px' }} role="switch" aria-checked={notifOn} onClick={() => setNotifOn(!notifOn)}>
              <span><b>Notifications</b><small>{notifOn ? 'Pop-ups and sound on' : 'Off: unread counts only'}</small></span>
              <span className={`np-switch${notifOn ? ' is-on' : ''}`}><span /></span>
            </button>
            <div style={{ padding:'0 4px 12px' }}><ThemeSwitch /></div>
            <div style={{ borderTop:'1px solid var(--border)', paddingTop:12 }}>
              <div style={{ display:'flex', alignItems:'center', gap:9, padding:'8px 10px', borderRadius:11 }}>
                <div className="user-avatar">{personName(profile).split(/\s+/).map((w: string) => w[0]).join('').slice(0,2).toUpperCase()}</div>
                <div style={{ flex:1, minWidth:0 }}>
                  <p style={{ fontSize:'12px', fontWeight:500, color:'var(--text-primary)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{personName(profile)}</p>
                  <p style={{ fontSize:'10px', color:'var(--text-muted)', fontWeight:500 }}>{profile?.committee}</p>
                </div>
                <button onClick={logout} style={{ background:'transparent', border:'none', cursor:'pointer', color:'var(--text-muted)', display:'flex', alignItems:'center' }}><IconLogout /></button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ═══ MAIN ═══════════════════════════════════════════════════════════════ */}
      <div style={{ flex:1, minWidth:0, height:'100dvh', display:'flex', flexDirection:'column' }}>
      {showStrip && <SponsorStrip audience={isAdminRole(role) ? 'admin' : isChair ? 'chair' : 'delegate'} />}
      <main style={{ flex:1, minWidth:0, minHeight:0, overflowY:'auto', position:'relative', transition:'all 0.22s' }}>
        <Routes>
          <Route path="/login"        element={<Login />} />
          <Route path="/"              element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="/chat"          element={<ProtectedRoute><Chat /></ProtectedRoute>} />
          <Route path="/announcements" element={<ProtectedRoute><Announcements /></ProtectedRoute>} />
          <Route path="/pois"          element={<ProtectedRoute><Pois /></ProtectedRoute>} />
          <Route path="/resolutions"   element={<ProtectedRoute><ResolutionUploads /></ProtectedRoute>} />
          <Route path="/schedule"      element={<ProtectedRoute><Schedule /></ProtectedRoute>} />
          <Route path="/timer"         element={<ProtectedRoute>{role === null ? null : isChair ? <SpeakersTimer /> : <Navigate to="/" replace />}</ProtectedRoute>} />
          <Route path="/soddy"         element={<ProtectedRoute><SoddyBot /></ProtectedRoute>} />
          <Route path="/admin"         element={<ProtectedRoute><Admin /></ProtectedRoute>} />
          <Route path="*"              element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      </div>

      {/* ═══ BOTTOM TAB BAR — mobile only ════════════════════════════════════════ */}
      {user && isMobile && (
        <nav className="bottom-tab-bar">
          {[
            { to:'/',              icon:<IconHome />, label:'Home' },
            { to:'/chat',          icon:<IconChat />, label:'Chat', badge:unreadCount },
            { to:'/announcements', icon:<IconMega />, label:'News', badge:unreadNews },
            { to:'/pois',          icon:<IconPoi />,  label:'E-POI chits', badge:poiCount },
          ].map(tab => (
            <Link key={tab.to} to={tab.to} className={`tab-item ${location.pathname===tab.to?'active':''}`}>
              {tab.badge ? <span className="tab-badge">{tab.badge > 9 ? '9+' : tab.badge}</span> : null}
              {tab.icon}
              {tab.label}
            </Link>
          ))}
          <div className="tab-item" onClick={()=>setMobileOpen(true)}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
            More
          </div>
        </nav>
      )}

      {/* ═══ TOASTS ══════════════════════════════════════════════════════════════ */}
      <div className="toast-stack" aria-live="polite">
        {toasts.map(t => (
          <Toast key={t.room} t={t} onDismiss={() => dismissToast(t.room)} onGo={() => goTo(t.notif)} />
        ))}
      </div>

      {/* ═══ NEW BLOC MODAL ══════════════════════════════════════════════════════ */}
      {showBloc && profile && <NewBlocModal onClose={()=>setShowBloc(false)} profile={profile} authUser={user} />}
    </div>
  );
};

// ─── ROOT ─────────────────────────────────────────────────────────────────────
export default function App() {
  return (
    <Router>
      <AuthProvider>
        <Routes>
          {/* ── Bare auth routes — completely isolated, no AppShell ── */}
          <Route path="/set-password" element={<SetPassword />} />
          <Route path="/forgot"       element={<ForgotPassword />} />
          <Route path="/reset"        element={<ResetPassword />} />
          <Route path="/welcome"      element={<Onboarding />} />
          {/* ── Everything else goes through AppShell ── */}
          <Route path="/*"            element={<AppShell />} />
        </Routes>
      </AuthProvider>
    </Router>
  );
}