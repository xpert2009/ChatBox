import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BrowserRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import toast, { Toaster } from 'react-hot-toast';
import {
  ArrowLeft, Check, CheckCheck, ChevronDown, CircleUserRound, Download, FileText, Info, LoaderCircle,
  Copy, Image, LogOut, MessageCircle, MoreHorizontal, Paperclip, Rocket,
  Moon, Plus, Search, Send, Settings, Smile, Sun, UserPlus, UsersRound, X,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { FileOpener } from '@capacitor-community/file-opener';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import {
  GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, signOut,
} from 'firebase/auth';
import api, { clearAuthToken, getAuthToken, getErrorMessage, setAuthToken } from './lib/api';
import { auth, googleProvider, isFirebaseConfigured } from './lib/firebase';
import { useAuthStore } from './store/authStore';
import './App.css';

const API_URL = import.meta.env.VITE_API_URL
  || import.meta.env.VITE_BACKEND_URL
  || 'https://chatbox-pgpf.onrender.com';
const SOCKET_URL = import.meta.env.VITE_API_URL
  || import.meta.env.VITE_BACKEND_URL
  || 'https://chatbox-pgpf.onrender.com';
const CURRENT_APP_VERSION = '1.0.0';
const LATEST_RELEASE_URL = 'https://github.com/xpert2009/ChatBox/releases/latest';
const EmojiPicker = lazy(() => import('emoji-picker-react'));
const IMAGE_REACTIONS = ['❤️', '👍', '😂', '😮', '😢'];

function isNewerVersion(candidate, current) {
  const parseVersion = (version) => (
    typeof version === 'string' && /^\d+(?:\.\d+)*$/.test(version)
      ? version.split('.').map(Number)
      : null
  );
  const candidateParts = parseVersion(candidate);
  const currentParts = parseVersion(current);
  if (!candidateParts || !currentParts) return false;

  for (let index = 0; index < Math.max(candidateParts.length, currentParts.length); index += 1) {
    const candidatePart = candidateParts[index] || 0;
    const currentPart = currentParts[index] || 0;
    if (candidatePart !== currentPart) return candidatePart > currentPart;
  }
  return false;
}

function UpdateChecker() {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    let active = true;
    async function checkVersion() {
      try {
        const response = await fetch(new URL('/version', API_URL), {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        if (!response.ok) throw new Error(`Version check returned HTTP ${response.status}.`);
        const result = await response.json();
        if (active && isNewerVersion(result?.version, CURRENT_APP_VERSION)) setAvailable(true);
      } catch {
        // Version checks are optional; don't interrupt startup when the API is unavailable.
      }
    }

    void checkVersion();
    return () => { active = false; };
  }, []);

  if (!available) return null;
  return <UpdateAvailableModal onClose={() => setAvailable(false)} />;
}

function UpdateAvailableModal({ onClose }) {
  const [openError, setOpenError] = useState('');
  const [updateStatus, setUpdateStatus] = useState('idle');
  const dialogRef = useRef(null);
  const updateButtonRef = useRef(null);

  useEffect(() => {
    const previousFocus = document.activeElement;
    updateButtonRef.current?.focus();
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;

      const buttons = dialogRef.current?.querySelectorAll('button:not([disabled])');
      if (!buttons?.length) return;
      const firstButton = buttons[0];
      const lastButton = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === firstButton) {
        event.preventDefault();
        lastButton.focus();
      } else if (!event.shiftKey && document.activeElement === lastButton) {
        event.preventDefault();
        firstButton.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [onClose]);

  async function handleUpdate() {
    setOpenError('');
    setUpdateStatus('downloading');
    try {
      if (!Capacitor.isNativePlatform()) throw new Error('APK installation is only available in the Android app.');

      const apkPath = 'DreamChat-update.apk';
      await Filesystem.downloadFile({
        url: `${LATEST_RELEASE_URL}/download/DreamChat.apk`,
        path: apkPath,
        directory: Directory.Cache,
      });
      const downloadedFile = await Filesystem.stat({
        path: apkPath,
        directory: Directory.Cache,
      });
      if (downloadedFile.size === 0) throw new Error('Downloaded APK is empty.');
      const file = await Filesystem.getUri({ path: apkPath, directory: Directory.Cache });
      await FileOpener.open({
        filePath: file.uri,
        contentType: 'application/vnd.android.package-archive',
      });
    } catch (error) {
      console.error('Update error:', error);
      setOpenError('Download fail hua. Internet check karein aur dobara try karein.');
    } finally {
      setUpdateStatus('idle');
    }
  }

  return (
    <div className="update-overlay">
      <section
        ref={dialogRef}
        className="update-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-title"
        aria-describedby="update-description"
      >
        <div className="update-logo" aria-hidden="true">
          <MessageCircle size={34} strokeWidth={1.8} />
          <span>Dream Chat</span>
        </div>
        <div className="update-icon" aria-hidden="true"><Rocket size={24} /></div>
        <h1 id="update-title">Naya Update Available Hai! 🚀</h1>
        <p id="update-description">Dream Chat ka naya version aapke liye tayyar hai.</p>
        <button
          ref={updateButtonRef}
          type="button"
          className="update-primary"
          onClick={handleUpdate}
          disabled={updateStatus === 'downloading'}
          aria-busy={updateStatus === 'downloading'}
        >
          {updateStatus === 'downloading'
            ? <LoaderCircle size={18} className="update-spinner" aria-hidden="true" />
            : <Download size={18} aria-hidden="true" />}
          {updateStatus === 'downloading' ? 'Downloading...' : 'Update Now'}
        </button>
        {openError && <p className="update-error" role="alert">{openError}</p>}
        <button type="button" className="update-skip" onClick={onClose}>Baad Mein</button>
      </section>
    </div>
  );
}

function getImageDownloadUrl(fileURL) {
  try {
    const url = new URL(fileURL);
    if (url.hostname === 'res.cloudinary.com' && url.pathname.includes('/image/upload/')) {
      url.pathname = url.pathname.replace('/image/upload/', '/image/upload/fl_attachment/');
      return url.toString();
    }
  } catch {
    return fileURL;
  }
  return fileURL;
}

function ImageMessageActions({ message, userId, onReact }) {
  const reactions = message.reactions || [];
  return (
    <div className="image-message-actions">
      <a
        className="image-download-button"
        href={getImageDownloadUrl(message.fileURL)}
        download={message.fileName || 'chat-image'}
        aria-label={`Download ${message.fileName || 'photo'}`}
        title="Download photo"
      >
        <Download size={14} />
        <span>Download</span>
      </a>
      <div className="photo-reactions" role="group" aria-label="React to photo">
        {IMAGE_REACTIONS.map((emoji) => {
          const matching = reactions.filter((reaction) => reaction.emoji === emoji);
          const selected = matching.some((reaction) => String(reaction.userId?._id || reaction.userId) === userId);
          return (
            <button
              key={emoji}
              type="button"
              className={selected ? 'photo-reaction selected' : 'photo-reaction'}
              aria-label={`React with ${emoji}${matching.length ? `, ${matching.length} reactions` : ''}`}
              aria-pressed={selected}
              onClick={() => onReact(message._id, emoji)}
            >
              <span>{emoji}</span>
              {matching.length > 0 && <small>{matching.length}</small>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ImagePreviewModal({ message, userId, onClose, onReact }) {
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div className="image-preview-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="image-preview-dialog" role="dialog" aria-modal="true" aria-label="Photo preview">
        <button type="button" className="image-preview-close" aria-label="Close photo preview" onClick={onClose}>×</button>
        <img src={message.fileURL} alt={message.fileName || 'Shared photo'} />
        <ImageMessageActions message={message} userId={userId} onReact={onReact} />
      </section>
    </div>
  );
}

function Avatar({ person, size = 'normal', online = false }) {
  const label = person?.name || person?.username || 'Dream Chat';
  return (
    <span className={`avatar avatar-${size}`}>
      {person?.photoURL
        ? <img src={person.photoURL} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" />
        : <span aria-hidden="true">{label.slice(0, 1).toUpperCase()}</span>}
      {online && <i className="online-dot" aria-label="Online" />}
    </span>
  );
}

function LeafMark({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 40 40" aria-hidden="true">
      <path d="M33.5 5.5C20.8 5.7 11 8.6 7.1 16.4c-2.7 5.3-.1 10.4 4.8 11.6 7.2 1.8 15.1-4.1 19.2-22.5Z" fill="currentColor" />
      <path d="M7 34c5.1-8.5 11.8-14.9 21.7-21.1" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
    </svg>
  );
}

function MessageStatusMark({ status }) {
  const isRead = status === 'read';
  const isDelivered = status === 'delivered';
  const Icon = isRead || isDelivered ? CheckCheck : Check;
  const className = isRead ? 'read-check' : isDelivered ? 'delivered-check' : 'sent-check';
  return <Icon size={14} className={className} aria-label={`Message ${status || 'sent'}`} />;
}

function LoginPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showConnectionHint, setShowConnectionHint] = useState(false);
  const connectionHintTimerRef = useRef(null);
  const authExchangePendingRef = useRef(false);
  const setUser = useAuthStore((state) => state.setUser);
  const navigate = useNavigate();

  useEffect(() => () => window.clearTimeout(connectionHintTimerRef.current), []);

  useEffect(() => {
    if (!auth) return undefined;
    let active = true;
    const completeLogin = async (firebaseUser) => {
      if (!active || authExchangePendingRef.current) return;
      authExchangePendingRef.current = true;
      setBusy(true);
      setShowConnectionHint(false);
      window.clearTimeout(connectionHintTimerRef.current);
      connectionHintTimerRef.current = window.setTimeout(() => {
        if (active) setShowConnectionHint(true);
      }, 3000);
      try {
        const idToken = await firebaseUser.getIdToken();
        if (!active) return;
        const { data } = await api.post('/api/auth/google', { idToken });
        if (!active) return;
        setAuthToken(data.token);
        setUser(data.user);
        navigate(data.needsUsername ? '/setup' : '/home', { replace: true });
      } catch (loginError) {
        clearAuthToken();
        if (active) setError(getErrorMessage(loginError));
      } finally {
        window.clearTimeout(connectionHintTimerRef.current);
        connectionHintTimerRef.current = null;
        authExchangePendingRef.current = false;
        if (active) {
          setBusy(false);
          setShowConnectionHint(false);
        }
      }
    };

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (!firebaseUser) {
        clearAuthToken();
        return;
      }
      void completeLogin(firebaseUser);
    });
    return () => {
      active = false;
      window.clearTimeout(connectionHintTimerRef.current);
      unsubscribe();
    };
  }, [navigate, setUser]);

  async function handleGoogleLogin() {
    if (!auth) return setError('Google sign-in is not configured. Add the Firebase values to client/.env.');
    setBusy(true);
    setError('');
    setShowConnectionHint(false);
    try {
      if (Capacitor.isNativePlatform()) {
        const result = await FirebaseAuthentication.signInWithGoogle();
        const idToken = result.credential?.idToken;
        if (!idToken) throw new Error('Google sign-in did not return an ID token.');
        const credential = GoogleAuthProvider.credential(idToken);
        await signInWithCredential(auth, credential);
      } else {
        await signInWithPopup(auth, googleProvider);
      }
    } catch (loginError) {
      setError(getErrorMessage(loginError));
      setBusy(false);
      setShowConnectionHint(false);
    }
  }

  return (
    <main className="login-screen">
      <div className="login-art" aria-hidden="true">
        <div className="art-glow art-glow-one" />
        <div className="art-glow art-glow-two" />
        <div className="art-note note-one">Good morning! ☀️</div>
        <div className="art-note note-two">The little things are better shared.</div>
        <div className="art-orbit"><MessageCircle size={54} strokeWidth={1.4} /></div>
      </div>
      <section className="login-card">
        <div className="brand-mark"><LeafMark /><span>DreamChat</span></div>
        <div className="login-copy">
          <span className="eyebrow">YOUR PEOPLE, CLOSER</span>
          <h1>Dream <em>Chat</em></h1>
          <p>A quieter corner of the internet for the people who matter most.</p>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="google-button" onClick={handleGoogleLogin} disabled={busy || !isFirebaseConfigured}>
          {busy ? <span className="spinner" /> : <GoogleMark />}
          {busy ? 'Connecting…' : 'Continue with Google'}
        </button>
        {showConnectionHint && <p className="connection-hint" role="status">Connecting to Dream Chat is taking a little longer than usual…</p>}
        {!isFirebaseConfigured && <p className="setup-hint">Add your Firebase web app settings to <code>client/.env</code> to enable sign-in.</p>}
        <p className="login-terms">By continuing, you agree to keep this a kind place.</p>
      </section>
    </main>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="google-mark">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" transform="translate(0 4)" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94a11.05 11.05 0 0 1-4.8 7.24l7.74 6c4.52-4.18 7.1-10.34 7.1-17.71z" transform="translate(0 0)" />
      <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.2a23.9 23.9 0 0 0 0 21.58l7.98-6.2z" transform="translate(0 0)" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.74-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.2C6.51 42.62 14.62 48 24 48z" transform="translate(0 -4)" />
    </svg>
  );
}

function SetupPage() {
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const navigate = useNavigate();
  const [username, setUsername] = useState(user?.username || '');
  const [available, setAvailable] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) navigate('/login', { replace: true });
  }, [user, navigate]);

  useEffect(() => {
    const candidate = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(candidate)) return undefined;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get(`/api/users/availability/${encodeURIComponent(candidate)}`);
        if (active) setAvailable(data.available);
      } catch {
        if (active) setAvailable(null);
      }
    }, 350);
    return () => { active = false; clearTimeout(timer); };
  }, [username]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { data } = await api.patch('/api/auth/username', { username });
      setUser(data.user);
      navigate('/home', { replace: true });
    } catch (submitError) {
      setError(getErrorMessage(submitError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="setup-screen">
      <form className="setup-card" onSubmit={submit}>
        <div className="setup-brand"><LeafMark /><span>DreamChat</span></div>
        <Avatar person={user} size="large" />
        <span className="eyebrow">ONE LAST THING</span>
        <h1>Set up Dream Chat.</h1>
        <p>Your username helps friends find you. You can change it later.</p>
        <label className="input-label" htmlFor="username">Your username</label>
        <div className="username-input"><span>@</span><input id="username" value={username} onChange={(event) => { setUsername(event.target.value); setAvailable(null); }} minLength={3} maxLength={20} required /></div>
        <div className={`availability ${available === true ? 'available' : ''} ${available === false ? 'unavailable' : ''}`}>
          {available === true ? 'Looks good — it’s yours.' : available === false ? 'That username is already taken.' : '3–20 letters, numbers, or underscores'}
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="primary-button full-button" disabled={busy || available !== true}>{busy ? 'Saving…' : 'Continue to Dream Chat'}</button>
      </form>
    </main>
  );
}

function AppShell() {
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const clearUser = useAuthStore((state) => state.clearUser);
  const [booting, setBooting] = useState(Boolean(auth));
  const [conversations, setConversations] = useState([]);
  const [groups, setGroups] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [active, setActive] = useState(null);
  const [messages, setMessages] = useState([]);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [messageCursor, setMessageCursor] = useState(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [section, setSection] = useState('chats');
  const [conversationFilter, setConversationFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchSubmitted, setSearchSubmitted] = useState(false);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [reply, setReply] = useState(null);
  const [busy, setBusy] = useState(false);
  const [menuMessage, setMenuMessage] = useState(null);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [profilePanelOpen, setProfilePanelOpen] = useState(() => (
    typeof window !== 'undefined' && window.matchMedia('(min-width: 1440px)').matches
  ));
  const [viewingUser, setViewingUser] = useState(null);
  const [viewingUserLoading, setViewingUserLoading] = useState(false);
  const [viewingStatus, setViewingStatus] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);
  const socketRef = useRef(null);
  const scrollRef = useRef(null);
  const scrollAdjustmentRef = useRef(null);
  const shouldStickToBottomRef = useRef(true);
  const loadingOlderRef = useRef(false);
  const paginationEpochRef = useRef(0);
  const typingTimer = useRef(null);
  const typingActive = useRef(false);
  const searchRequestRef = useRef(0);
  const profileLookupRef = useRef(0);
  const activeRef = useRef(active);
  const userRef = useRef(user);
  const navigate = useNavigate();
  const userId = user?._id;
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('dream-chat-theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch (error) {
      console.warn('Theme preference could not be loaded:', error);
    }
    return 'light';
  });

  const activePerson = useMemo(() => {
    if (!active) return null;
    if (active.type === 'group') return groups.find((group) => group._id === active.id) || active;
    return conversations.find((entry) => entry.user._id === active.id)?.user || active.user || active;
  }, [active, conversations, groups]);
  const unreadCount = useMemo(
    () => conversations.reduce((total, entry) => total + (entry.unread || 0), 0),
    [conversations],
  );
  const sharedImages = useMemo(
    () => messages.filter((message) => message.type === 'image' && message.fileURL).slice(-3).reverse(),
    [messages],
  );
  useEffect(() => { activeRef.current = active; }, [active]);
  useEffect(() => { userRef.current = user; }, [user]);

  const saveUser = useCallback((updatedUser) => {
    setUser(updatedUser);
  }, [setUser]);

  const fetchAppData = useCallback(async () => {
    const [chatResponse, groupResponse, statusResponse] = await Promise.all([
      api.get('/api/messages/conversations'),
      api.get('/api/groups'),
      api.get('/api/status'),
    ]);
    return {
      conversations: chatResponse.data.conversations,
      groups: groupResponse.data.groups,
      statuses: statusResponse.data.statuses,
    };
  }, []);

  const applyLoadedData = useCallback(({ conversations: loadedConversations, groups: loadedGroups, statuses: loadedStatuses }) => {
    setConversations(loadedConversations);
    setGroups(loadedGroups);
    setStatuses(loadedStatuses);
  }, []);

  const loadData = useCallback(async () => {
    try {
      applyLoadedData(await fetchAppData());
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }, [applyLoadedData, fetchAppData]);

  useEffect(() => {
    let activeEffect = true;
    if (!auth) {
      clearAuthToken();
      clearUser();
      return undefined;
    }
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        clearAuthToken();
        if (activeEffect) {
          clearUser();
          setBooting(false);
        }
        return;
      }
      try {
        const idToken = await firebaseUser.getIdToken();
        const { data } = await api.post('/api/auth/google', { idToken });
        if (!activeEffect) return;
        setAuthToken(data.token);
        saveUser(data.user);
      } catch {
        clearAuthToken();
        if (activeEffect) clearUser();
      } finally {
        if (activeEffect) setBooting(false);
      }
    });
    return () => {
      activeEffect = false;
      unsubscribe();
    };
  }, [clearUser, saveUser]);

  useEffect(() => {
    if (!userId) return undefined;
    let activeEffect = true;
    fetchAppData()
      .then((data) => {
        if (activeEffect) applyLoadedData(data);
      })
      .catch((error) => toast.error(getErrorMessage(error)));
    const socket = io(SOCKET_URL, { auth: { token: getAuthToken() } });
    socketRef.current = socket;
    socket.on('connect_error', (error) => toast.error(`Live updates unavailable: ${error.message}`));
    socket.on('receive_message', (message) => {
      const fromSelf = message.sender?._id === userId || message.sender === userId;
      const currentActive = activeRef.current;
      const selected = currentActive?.type === 'group'
        ? message.group === currentActive.id || message.group?._id === currentActive.id
        : (!message.group && (message.sender?._id === currentActive?.id || message.sender === currentActive?.id ||
          message.receiver === currentActive?.id || message.receiver?._id === currentActive?.id));
      if (selected) setMessages((current) => current.some((item) => item._id === message._id) ? current : [...current, message]);
      if (selected && !fromSelf) {
        if (message.group) api.put(`/api/messages/read/group/${message.group._id || message.group}`).catch(() => {});
        else api.put(`/api/messages/read/${message.sender?._id || message.sender}`).catch(() => {});
      }
      if (!fromSelf && !selected && userRef.current?.settings?.notifications !== false) {
        if (document.visibilityState === 'hidden' && 'Notification' in window && Notification.permission === 'granted') {
          new Notification(message.sender?.name || 'New message', { body: message.content || 'Sent an attachment' });
        }
        toast(`${message.sender?.name || 'Someone'}: ${message.content || 'Sent an attachment'}`);
      }
      loadData();
    });
    socket.on('message_status_update', ({ messageId, from, status }) => {
      setMessages((current) => current.map((message) => {
        if (messageId && message._id === messageId) return { ...message, status };
        const senderId = message.sender?._id || message.sender;
        if (!messageId && from === activeRef.current?.id && senderId === userId) return { ...message, status };
        return message;
      }));
      loadData();
    });
    socket.on('message_reaction_updated', ({ messageId, reactions }) => {
      setMessages((current) => current.map((message) => (
        message._id === messageId ? { ...message, reactions } : message
      )));
    });
    socket.on('pending_notifications', ({ count }) => {
      if (count > 0 && userRef.current?.settings?.notifications !== false) {
        toast(`You have ${count} unread message${count === 1 ? '' : 's'}.`);
      }
      loadData();
    });
    socket.on('groups_updated', loadData);
    socket.on('statuses_updated', loadData);
    socket.on('conversations_updated', loadData);
    socket.on('account_updated', (updatedUser) => {
      if (updatedUser._id === userId) saveUser(updatedUser);
    });
    socket.on('typing_indicator', ({ from, isTyping }) => {
      if (from === activeRef.current?.id) setTyping(Boolean(isTyping));
    });
    socket.on('user_online', (userId) => {
      setConversations((current) => current.map((entry) => entry.user._id === userId ? { ...entry, user: { ...entry.user, isOnline: true } } : entry));
    });
    socket.on('user_offline', ({ userId, lastSeen }) => {
      setConversations((current) => current.map((entry) => entry.user._id === userId ? { ...entry, user: { ...entry.user, isOnline: false, lastSeen } } : entry));
    });
    return () => {
      activeEffect = false;
      socket.disconnect();
      socketRef.current = null;
    };
  }, [applyLoadedData, fetchAppData, loadData, saveUser, userId]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content',
      theme === 'dark' ? '#0C1210' : '#FFFFFF',
    );
    try {
      localStorage.setItem('dream-chat-theme', theme);
    } catch (error) {
      console.warn('Theme preference could not be saved:', error);
    }
  }, [theme]);

  useEffect(() => {
    function handleSearchShortcut(event) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      if (window.matchMedia('(max-width: 767px)').matches) setActive(null);
      window.requestAnimationFrame(() => document.getElementById('user-search-input')?.focus());
    }
    window.addEventListener('keydown', handleSearchShortcut);
    return () => window.removeEventListener('keydown', handleSearchShortcut);
  }, []);

  useEffect(() => {
    if (!active) {
      return undefined;
    }
    let current = true;
    const params = active.type === 'group' ? { groupId: active.id, limit: 100 } : { userId: active.id, limit: 100 };
    api.get('/api/messages', { params })
      .then(({ data }) => {
        if (current) {
          setMessages(data.messages);
          setHasMoreMessages(data.hasMore);
          setMessageCursor(data.nextCursor);
        }
      })
      .catch((error) => toast.error(getErrorMessage(error)));
    if (active.type === 'user') api.put(`/api/messages/read/${active.id}`).catch(() => {});
    else api.put(`/api/messages/read/group/${active.id}`).catch(() => {});
    return () => { current = false; };
  }, [active]);

  useLayoutEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    if (scrollAdjustmentRef.current) {
      const { scrollHeight, scrollTop } = scrollAdjustmentRef.current;
      container.scrollTop = scrollTop + (container.scrollHeight - scrollHeight);
      scrollAdjustmentRef.current = null;
    } else if (shouldStickToBottomRef.current) {
      container.scrollTop = container.scrollHeight;
    }
  }, [messages]);

  const loadOlderMessages = useCallback(async () => {
    if (!active || !hasMoreMessages || !messageCursor || loadingOlderRef.current) return;
    const container = scrollRef.current;
    if (!container) return;
    const requestedConversation = `${active.type}:${active.id}`;
    const requestEpoch = paginationEpochRef.current;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const params = active.type === 'group'
        ? { groupId: active.id, before: messageCursor, limit: 100 }
        : { userId: active.id, before: messageCursor, limit: 100 };
      const { data } = await api.get('/api/messages', { params });
      if (requestEpoch !== paginationEpochRef.current ||
          `${activeRef.current?.type}:${activeRef.current?.id}` !== requestedConversation) return;
      if (data.messages.length) {
        scrollAdjustmentRef.current = { scrollHeight: container.scrollHeight, scrollTop: container.scrollTop };
        setMessages((current) => {
          const knownIds = new Set(current.map((message) => message._id));
          return [...data.messages.filter((message) => !knownIds.has(message._id)), ...current];
        });
      }
      setHasMoreMessages(data.hasMore);
      setMessageCursor(data.nextCursor);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      if (requestEpoch === paginationEpochRef.current) {
        loadingOlderRef.current = false;
        setLoadingOlder(false);
      }
    }
  }, [active, hasMoreMessages, messageCursor]);

  function handleMessageScroll(event) {
    const container = event.currentTarget;
    shouldStickToBottomRef.current = container.scrollHeight - container.scrollTop - container.clientHeight < 120;
    if (container.scrollTop < 80) loadOlderMessages();
  }

  async function searchUsers(event) {
    event.preventDefault();
    const username = normalizeSearchUsername(query);
    if (username.length < 3 || searching) return;
    const requestId = ++searchRequestRef.current;
    setSearchSubmitted(true);
    setSearching(true);
    try {
      const { data } = await api.get('/api/users/search', { params: { q: username } });
      if (requestId === searchRequestRef.current) setResults(data.users.map(toSearchPerson));
    } catch (error) {
      if (requestId === searchRequestRef.current) {
        setSearchSubmitted(false);
        toast.error(getErrorMessage(error));
      }
    } finally {
      if (requestId === searchRequestRef.current) setSearching(false);
    }
  }

  async function openUserProfile(person) {
    const id = typeof person === 'string' ? person : person?._id || person?.id;
    if (!id) {
      toast.error('This profile is unavailable.');
      return;
    }
    if (String(id) === String(userId)) {
      profileLookupRef.current += 1;
      setViewingUser(null);
      setViewingUserLoading(false);
      setShowProfile(true);
      return;
    }

    const requestId = ++profileLookupRef.current;
    setViewingUser({ ...(typeof person === 'object' && person ? person : {}), _id: id });
    setViewingUserLoading(true);
    try {
      const { data } = await api.get(`/api/users/${encodeURIComponent(id)}`);
      if (profileLookupRef.current === requestId) setViewingUser(data.user);
    } catch (error) {
      if (profileLookupRef.current === requestId) {
        setViewingUser(null);
        toast.error(getErrorMessage(error));
      }
    } finally {
      if (profileLookupRef.current === requestId) setViewingUserLoading(false);
    }
  }

  function closeUserProfile() {
    profileLookupRef.current += 1;
    setViewingUser(null);
    setViewingUserLoading(false);
  }

  function messageViewedUser() {
    if (!viewingUser) return;
    const person = viewingUser;
    closeUserProfile();
    void openConversation(person);
  }

  useEffect(() => {
    if (user && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch((error) => console.warn('Notification permission request failed:', error));
    }
  }, [user]);

  async function openConversation(person, type = 'user') {
    const id = person._id || person.id;
    searchRequestRef.current += 1;
    setMessages([]);
    setHasMoreMessages(false);
    setMessageCursor(null);
    paginationEpochRef.current += 1;
    loadingOlderRef.current = false;
    setLoadingOlder(false);
    scrollAdjustmentRef.current = null;
    shouldStickToBottomRef.current = true;
    setActive({ ...person, id, type, user: person });
    setProfilePanelOpen(window.matchMedia('(min-width: 1440px)').matches);
    setSection('chats');
    setQuery('');
    setResults([]);
    setSearching(false);
    setSearchSubmitted(false);
    setTyping(false);
  }

  function onTyping(value) {
    setText(value);
    if (active?.type !== 'user') return;
    if (!typingActive.current) socketRef.current?.emit('typing', { to: active.id, isTyping: true });
    typingActive.current = true;
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      socketRef.current?.emit('typing', { to: active.id, isTyping: false });
      typingActive.current = false;
    }, 900);
  }

  async function sendMessage(event) {
    event?.preventDefault();
    if (!active || (!text.trim() && !reply)) return;
    const content = text.trim();
    setText('');
    setReply(null);
    setBusy(true);
    socketRef.current?.emit('typing', { to: active.id, isTyping: false });
    try {
      const payload = active.type === 'group'
        ? { groupId: active.id, content, replyTo: reply?._id }
        : { to: active.id, content, replyTo: reply?._id };
      const { data } = await api.post('/api/messages', payload);
      setMessages((current) => current.some((item) => item._id === data.message._id) ? current : [...current, data.message]);
      loadData();
    } catch (error) {
      setText(content);
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function reactToMessage(messageId, emoji) {
    try {
      const { data } = await api.put(`/api/messages/${messageId}/reaction`, { emoji });
      setMessages((current) => current.map((message) => (
        message._id === messageId ? { ...message, reactions: data.reactions } : message
      )));
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  async function uploadFile(file) {
    if (!file || !active) return;
    if (file.size > 100 * 1024 * 1024) return toast.error('Files must be 100 MB or smaller.');
    const data = new FormData();
    data.append('file', file);
    setBusy(true);
    try {
      const upload = await api.post('/api/upload', data);
      const type = upload.data.resourceType === 'video'
        ? (file.type.startsWith('audio/') ? 'audio' : 'video')
        : file.type.startsWith('image/') ? 'image' : 'document';
      const payload = {
        type,
        content: '',
        fileURL: upload.data.fileURL,
        fileName: upload.data.fileName,
        fileSize: upload.data.fileSize,
        mediaId: upload.data.mediaId,
        ...(active.type === 'group' ? { groupId: active.id } : { to: active.id }),
      };
      const response = await api.post('/api/messages', payload);
      setMessages((current) => [...current, response.data.message]);
      loadData();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function chooseEmoji(emojiData) {
    setText((current) => `${current}${emojiData.emoji}`);
  }

  async function updateSettings(settings) {
    try {
      const { data } = await api.put('/api/users/settings', settings);
      saveUser(data.user);
      toast.success('Your settings are saved.');
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  async function onLogout() {
    if (user?.deletionPending) {
      toast.error('Account deletion is incomplete. Retry cleanup before signing out.');
      return;
    }
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Local logout still proceeds if the network is unavailable.
    }
    clearAuthToken();
    if (auth) await signOut(auth).catch(() => {});
    socketRef.current?.disconnect();
    clearUser();
    navigate('/login', { replace: true });
  }

  async function onDeleteAccount() {
    const firebaseUser = auth?.currentUser;
    if (!firebaseUser) throw new Error('Firebase session is unavailable.');
    const idToken = user?.deletionPending ? null : await firebaseUser.getIdToken();
    const { data } = await api.delete('/api/auth/delete-account', {
      data: idToken ? { idToken } : {},
    });
    if (data?.success !== true) {
      if (data?.deletionPending) setUser({ ...user, deletionPending: true });
      throw new Error(data?.error || 'Account deletion was incomplete. Please retry.');
    }
    clearAuthToken();
    await signOut(auth).catch(() => {});
    socketRef.current?.disconnect();
    clearUser();
    navigate('/login', { replace: true });
  }

  if (booting) return (
    <div className="boot-screen" role="status">
      <div className="boot-skeleton" aria-hidden="true">
        <span className="skeleton-avatar" />
        <div><i /><i /><i /></div>
      </div>
      <span>Making a little space…</span>
    </div>
  );
  if (!user) return <LoginPage />;

  return (
    <div className={`app-screen ${active ? 'conversation-open' : ''} ${active && profilePanelOpen ? 'profile-panel-visible' : ''}`}>
      <header className="app-topbar">
        <form className="app-topbar-search" onSubmit={searchUsers}>
          <Search size={18} aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setResults([]);
              setSearching(false);
              setSearchSubmitted(false);
              searchRequestRef.current += 1;
            }}
            placeholder="Search..."
            aria-label="Search users by exact username"
          />
          {query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(''); setResults([]); setSearching(false); setSearchSubmitted(false); searchRequestRef.current += 1; }}><X size={15} /></button>}
          <kbd>Ctrl+K</kbd>
        </form>
        <div className="topbar-actions">
          <button type="button" className="icon-button theme-toggle" aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`} title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`} onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>
            {theme === 'light' ? <Sun size={20} /> : <Moon size={20} />}
          </button>
          <button type="button" className="topbar-user" aria-label="Open profile and settings" onClick={() => setShowProfile(true)}>
            <Avatar person={user} size="small" online />
          </button>
        </div>
      </header>
      <aside className="side-rail">
        <div className="rail-brand">
          <LeafMark />
          <span>DreamChat</span>
        </div>
        <div className="rail-actions" aria-label="Main navigation">
          <RailButton icon={<MessageCircle />} label="Chats" active={section === 'chats'} badge={unreadCount} onClick={() => setSection('chats')} />
          <RailButton icon={<CircleUserRound />} label="Status" active={section === 'status'} onClick={() => setSection('status')} />
          <RailButton icon={<UserPlus />} label="Groups" active={section === 'groups'} onClick={() => setSection('groups')} />
          <RailButton icon={<Search />} label="Explore" active={Boolean(query)} onClick={() => {
            setSection('chats');
            setActive(null);
            requestAnimationFrame(() => document.getElementById('user-search-input')?.focus());
          }} />
          <RailButton icon={<Settings />} label="Settings" onClick={() => setShowProfile(true)} />
        </div>
        <div className="rail-bottom">
          <div className="stay-connected-card"><b>Stay Connected</b><span>with DreamChat <span aria-hidden="true">❤️</span></span></div>
          <button className="rail-profile" aria-label="Open profile" onClick={() => setShowProfile(true)}>
            <Avatar person={user} size="small" online />
            <span><b>{user.name}</b><small>@{user.username}</small></span>
          </button>
        </div>
      </aside>

      <aside className="inbox-panel">
        <header className="inbox-header">
          <div className="inbox-title-row">
            <div className="inbox-identity">
              <span className="eyebrow">DREAM CHAT</span>
              <h1>{section === 'chats' ? 'Messages' : section === 'status' ? 'Status' : 'Groups'}</h1>
            </div>
            <div className="inbox-actions">
              <button className="icon-button" aria-label="Start a chat" onClick={() => document.getElementById('user-search-input')?.focus()}><Plus size={21} /></button>
            </div>
          </div>
          <form className="user-search-form" onSubmit={searchUsers}>
            <label className="user-search-label" htmlFor="user-search-input">Find people by username</label>
            <div className="search-box">
              <Search size={17} aria-hidden="true" />
              <input
                id="user-search-input"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setResults([]);
                  setSearching(false);
                  setSearchSubmitted(false);
                  searchRequestRef.current += 1;
                }}
                placeholder="Search users..."
                aria-label="Search by exact username"
              />
              {query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(''); setResults([]); setSearching(false); setSearchSubmitted(false); searchRequestRef.current += 1; }}><X size={15} /></button>}
              <button className="username-search-submit" type="submit" aria-label="Search users" disabled={normalizeSearchUsername(query).length < 3 || searching}><Search size={17} /></button>
              <kbd className="search-shortcut">Ctrl + K</kbd>
            </div>
            <p className="user-search-hint">Search by exact username to start a conversation.</p>
          </form>
        </header>

        <div className="inbox-content">
          {query.trim() ? normalizeSearchUsername(query).length < 3 ? null : (
            <section className="list-section">
              <div className="section-heading">PEOPLE</div>
              {!searchSubmitted ? <p className="quiet-state">Press Enter or click Search to look up that exact username.</p> : searching ? (
                <p className="quiet-state">Searching for that username…</p>
              ) : results.length ? results.map((person) => (
                <article key={person._id} className="person-row search-result-row">
                  <button type="button" className="search-result-profile" aria-label={`View ${person.name}'s profile`} onClick={() => void openUserProfile(person)}>
                    <Avatar person={person} online={person.isOnline} />
                    <span className="person-copy"><b>{person.name}</b><small>@{person.username}</small></span>
                  </button>
                  <button type="button" className="search-start-chat" onClick={() => openConversation(person)}>Start chat</button>
                </article>
              )) : <p className="quiet-state">No user found. Ask for their @username.</p>}
            </section>
          ) : section === 'chats' ? (
            <>
              <div className="conversation-filters" role="group" aria-label="Filter conversations">
                {['all', 'personal', 'groups', 'unread'].map((filter) => (
                  <button key={filter} type="button" className={conversationFilter === filter ? 'active' : ''} aria-pressed={conversationFilter === filter} onClick={() => setConversationFilter(filter)}>
                    {filter === 'all' ? 'All' : filter === 'personal' ? 'Personal' : filter === 'groups' ? 'Groups' : `Unread (${unreadCount})`}
                  </button>
                ))}
              </div>
              <StatusStrip statuses={statuses} currentUser={user} onCreate={() => setSection('status')} onOpenStatus={(status) => { setViewingStatus(status); if (status.user?._id !== user._id) markStatusViewed(status._id, loadData); }} />
              {conversationFilter !== 'groups' && conversations.filter((entry) => conversationFilter !== 'unread' || entry.unread > 0).map((entry) => (
                <div key={entry.user._id} className={`conversation-row ${active?.id === entry.user._id ? 'selected' : ''}`}>
                  <button type="button" className="conversation-profile-avatar" aria-label={`View ${entry.user.name}'s profile`} onClick={() => void openUserProfile(entry.user)}>
                    <Avatar person={entry.user} online={entry.user.isOnline} />
                  </button>
                  <div className="conversation-copy">
                    <div className="conversation-line">
                      <button type="button" className="conversation-profile-name" onClick={() => void openUserProfile(entry.user)}>{entry.user.name}</button>
                      <time>{formatTime(entry.lastMessage.createdAt)}</time>
                    </div>
                    <button type="button" className="conversation-open" aria-label={`Open chat with ${entry.user.name}${entry.unread > 0 ? `, ${entry.unread} unread messages` : ''}`} onClick={() => openConversation(entry.user)}>
                      <span className="conversation-line"><small>{entry.lastMessage.sender?._id === user._id && <MessageStatusMark status={entry.lastMessage.status} />} {entry.lastMessage.content || 'Attachment'}</small>{entry.unread > 0 && <i className="unread-badge" aria-hidden="true">{entry.unread}</i>}</span>
                    </button>
                  </div>
                </div>
              ))}
              {conversationFilter !== 'personal' && conversationFilter !== 'unread' && groups.map((group) => (
                <button key={group._id} className={`conversation-row ${active?.id === group._id ? 'selected' : ''}`} onClick={() => openConversation(group, 'group')}>
                  <span className="conversation-group-avatar" aria-hidden="true"><UsersRound size={23} /></span>
                  <span className="conversation-copy"><span className="conversation-line"><b>{group.name}</b><small>GROUP</small></span><span className="conversation-line"><small>{group.members.length} members</small></span></span>
                </button>
              ))}
              {(conversationFilter === 'groups' ? !groups.length : conversationFilter === 'personal' ? !conversations.length : conversationFilter === 'unread' ? !conversations.some((entry) => entry.unread > 0) : !conversations.length && !groups.length) && <EmptyPanel title="A good conversation starts here" detail="Search for a friend by exact username to say hello." />}
            </>
          ) : section === 'status' ? (
            <StatusPage statuses={statuses} user={user} onChanged={loadData} />
          ) : (
            <GroupsPage groups={groups} onSelect={(group) => openConversation(group, 'group')} onCreate={() => setShowNewGroup(true)} />
          )}
        </div>

        <footer className="inbox-footer">
          <button onClick={() => setShowProfile(true)}><Avatar person={user} size="small" /><span><b>{user.name}</b><small>@{user.username}</small></span><MoreHorizontal size={19} /></button>
        </footer>
      </aside>

      <main className={`chat-panel ${active ? 'chat-active' : ''}`}>
        <svg className="chat-leaf-illustration" viewBox="0 0 360 360" aria-hidden="true">
          <path d="M312 26C182 20 83 63 58 157c-17 63 17 111 73 108 88-5 149-92 181-239Z" fill="currentColor" />
          <path d="M84 300c44-82 104-143 198-205M190 201c-9-47-5-86 10-122m-74 176c-6-35-5-66 5-95m93-4c28-13 55-20 83-20" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="5" />
        </svg>
        {!active ? (
          <div className="welcome-panel">
            <div className="welcome-illustration"><div className="welcome-orbit"><MessageCircle size={45} /></div><span className="sparkle sparkle-a">✳</span><span className="sparkle sparkle-b">✳</span></div>
            <span className="eyebrow">A LITTLE LESS NOISE, A LITTLE MORE YOU</span>
            <h2>Make a moment<br />of <em>connection.</em></h2>
            <p>Pick up a conversation or find someone new.<br />Your people are just a message away.</p>
            <button className="primary-button" onClick={() => document.querySelector('.search-box input')?.focus()}><Search size={16} /> Find someone</button>
            <div className="welcome-footnote"><span /> Your messages are yours alone.</div>
          </div>
        ) : (
          <>
            <header className="chat-header">
              <button className="mobile-back icon-button" aria-label="Back to messages" onClick={() => setActive(null)}><ArrowLeft size={20} /></button>
              {active.type === 'user' ? (
                <button type="button" className="header-person" aria-label={`View ${activePerson?.name || 'user'}'s profile`} onClick={() => void openUserProfile(activePerson)}>
                  <Avatar person={activePerson} online={activePerson?.isOnline} />
                  <span>
                    <b>{activePerson?.name || activePerson?.username}</b>
                    <small className={activePerson?.isOnline && activePerson?.privacy?.online !== 'nobody' ? 'presence-online' : 'presence-last-seen'}>{getPresenceText(activePerson, typing)}</small>
                  </span>
                </button>
              ) : (
                <div className="header-person header-person-static">
                  <Avatar person={activePerson} />
                  <span><b>{activePerson?.name || activePerson?.username}</b><small>{activePerson?.members?.length || 0} members</small></span>
                </div>
              )}
              <button type="button" className="icon-button profile-panel-toggle" aria-label={profilePanelOpen ? 'Hide conversation details' : 'Show conversation details'} aria-controls="conversation-details-panel" aria-expanded={profilePanelOpen} onClick={() => setProfilePanelOpen((open) => !open)}><Info size={20} /></button>
            </header>
            <div className="message-scroll" ref={scrollRef} onScroll={handleMessageScroll}>
              <div className="conversation-intro">
                {active.type === 'user' ? (
                  <button type="button" className="conversation-intro-profile" aria-label={`View ${activePerson?.name || 'user'}'s profile`} onClick={() => void openUserProfile(activePerson)}>
                    <Avatar person={activePerson} size="large" />
                    <b>{activePerson?.name || activePerson?.username}</b>
                  </button>
                ) : (
                  <div className="conversation-intro-profile-static">
                    <Avatar person={activePerson} size="large" />
                    <b>{activePerson?.name || activePerson?.username}</b>
                  </div>
                )}
                {active.type === 'user' && <span>@{activePerson?.username} · {activePerson?.bio}</span>}
                {active.type === 'group' && <span>Created {formatDate(activePerson?.createdAt)}</span>}
                <small>Messages are just between you and {active.type === 'group' ? 'the group' : activePerson?.name}.</small>
              </div>
              {loadingOlder && <div className="history-loader" role="status">Loading older messages…</div>}
              {messages.length === 0 && <div className="empty-chat">This is the beginning of something good. Say hello.</div>}
              {messages.map((message, index) => {
                const own = message.sender?._id === user._id || message.sender === user._id;
                const prior = messages[index - 1];
                const showDate = !prior || new Date(prior.createdAt).toDateString() !== new Date(message.createdAt).toDateString();
                const senderId = message.sender?._id || message.sender;
                const priorSenderId = prior?.sender?._id || prior?.sender;
                const groupStart = !prior || showDate || senderId !== priorSenderId;
                const isLastOwnMessage = own && !messages.slice(index + 1).some((item) => (item.sender?._id || item.sender) === user._id);
                return (
                  <div key={message._id} className={`message-wrap ${own ? 'message-own' : ''} ${groupStart ? 'message-group-start' : 'message-continuation'}`}>
                    {showDate && <div className="date-divider"><span>{formatDate(message.createdAt)}</span></div>}
                    {!own && <button type="button" className={`message-sender-profile ${groupStart ? '' : 'message-avatar-spacer'}`} aria-label={`View ${message.sender?.name || 'sender'}'s profile`} onClick={() => void openUserProfile(message.sender)}>
                      <Avatar person={message.sender} size="small" />
                    </button>}
                    <div className={`message-bubble ${own ? 'outgoing' : 'incoming'} ${message.type === 'image' ? 'message-image-bubble' : ''}`} onDoubleClick={() => reactToMessage(message._id, '❤️')}>
                      {active.type === 'group' && !own && <button type="button" className="sender-name" onClick={() => void openUserProfile(message.sender)}>{message.sender?.name || 'Dream Chat user'}</button>}
                      {message.replyTo && <div className="quoted-message">{message.replyTo.content || 'Attachment'}</div>}
                      {message.type === 'image' && (
                        <div className="image-message-card">
                          <button
                            type="button"
                            className="image-preview-trigger"
                            aria-label={`Preview ${message.fileName || 'photo'}`}
                            onClick={() => setPreviewImage(message)}
                          >
                            <img className="message-image" src={message.fileURL} alt={message.fileName || 'Shared image'} loading="lazy" />
                          </button>
                          <ImageMessageActions message={message} userId={user._id} onReact={reactToMessage} />
                        </div>
                      )}
                      {message.type === 'video' && <video className="message-video" src={message.fileURL} controls preload="metadata" />}
                      {message.type === 'audio' && <audio src={message.fileURL} controls />}
                      {message.type === 'document' && <a className="document-link" href={message.fileURL} target="_blank" rel="noreferrer"><FileText size={23} /><span><b>{message.fileName || 'Document'}</b><small>{formatSize(message.fileSize)}</small></span></a>}
                      {message.type === 'text' && message.content && <p>{message.content}</p>}
                      <span className="message-meta"><time>{formatTime(message.createdAt)}</time>{own && <MessageStatusMark status={message.status} />}</span>
                      <button className="message-more" aria-label="Message actions" onClick={() => setMenuMessage(menuMessage === message._id ? null : message._id)}><MoreHorizontal size={14} /></button>
                      {menuMessage === message._id && <div className="message-menu"><button onClick={() => { setReply(message); setMenuMessage(null); }}>Reply</button><button onClick={() => navigator.clipboard.writeText(message.content || message.fileURL).then(() => toast.success('Copied'))}>Copy</button></div>}
                      {message.reactions?.length > 0 && <div className="message-reaction-pill" aria-label="Message reactions">{message.reactions.map((reaction, reactionIndex) => <span key={`${reaction.emoji}-${reactionIndex}`}>{reaction.emoji}</span>)}</div>}
                      {isLastOwnMessage && message.status === 'read' && <small className="seen-label">Seen</small>}
                    </div>
                  </div>
                );
              })}
              {typing && <div className="typing-bubble"><i /><i /><i /><span>typing</span></div>}
            </div>
            <form className="composer" onSubmit={sendMessage}>
              {reply && <div className="reply-bar"><span><small>REPLYING TO</small>{reply.content || 'Attachment'}</span><button type="button" aria-label="Cancel reply" onClick={() => setReply(null)}><X size={17} /></button></div>}
              <div className="composer-row">
                <button type="button" title="Add emoji" aria-label="Add emoji" className="icon-button emoji-button" onClick={() => document.getElementById('emoji-picker')?.classList.toggle('visible')}><Smile size={19} /></button>
                <div className="composer-input"><input value={text} onChange={(event) => onTyping(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage(); } }} placeholder="Type a message..." aria-label="Message" maxLength={10000} /><div id="emoji-picker" className="emoji-panel"><Suspense fallback={<div className="emoji-loading">Loading emoji…</div>}><EmojiPicker onEmojiClick={chooseEmoji} height={350} width={300} /></Suspense></div></div>
                {!text.trim() && <label className="icon-button attach-button" aria-label="Attach a file"><Paperclip size={19} /><input type="file" accept="image/*,video/*,audio/*,application/pdf" onChange={(event) => { uploadFile(event.target.files?.[0]); event.target.value = ''; }} /></label>}
                <button type="submit" className="send-button" aria-label="Send message" disabled={busy || !text.trim()}><Send size={18} /></button>
              </div>
              <div className="composer-hint">Press <kbd>Enter</kbd> to send <span>·</span> Keep it kind.</div>
            </form>
          </>
        )}
      </main>

      {active && <ConversationProfilePanel person={activePerson} isGroup={active.type === 'group'} open={profilePanelOpen} members={activePerson?.members || []} sharedImages={sharedImages} onClose={() => setProfilePanelOpen(false)} onPreview={setPreviewImage} />}
      {showProfile && <ProfileModal user={user} theme={theme} onThemeChange={setTheme} onClose={() => setShowProfile(false)} onSave={saveUser} onUpdateSettings={updateSettings} onLogout={onLogout} onDeleteAccount={onDeleteAccount} />}
      {viewingUser && <UserProfileModal user={viewingUser} loading={viewingUserLoading} onClose={closeUserProfile} onMessage={messageViewedUser} />}
      {showNewGroup && <NewGroupModal onClose={() => setShowNewGroup(false)} onCreated={(group) => { setGroups((current) => [group, ...current]); openConversation(group, 'group'); setShowNewGroup(false); }} />}
      {viewingStatus && <StoryViewer status={viewingStatus} statuses={statuses} onViewed={(status) => { if (status.user?._id !== user._id) markStatusViewed(status._id, loadData); }} onClose={() => setViewingStatus(null)} />}
      {previewImage && <ImagePreviewModal message={previewImage} userId={user._id} onClose={() => setPreviewImage(null)} onReact={reactToMessage} />}
      <Toaster position="top-right" toastOptions={{ duration: 3500, style: { background: 'var(--surface-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)', borderRadius: '999px', boxShadow: 'var(--shadow-soft)' } }} />
      <nav className="mobile-nav">
        <RailButton icon={<MessageCircle />} label="Chats" active={section === 'chats'} onClick={() => { setSection('chats'); setActive(null); setMessages([]); }} />
        <RailButton icon={<Search />} label="Explore" active={Boolean(query)} onClick={() => {
          setSection('chats');
          setActive(null);
          requestAnimationFrame(() => document.getElementById('user-search-input')?.focus());
        }} />
        <RailButton icon={<CircleUserRound />} label="Status" active={section === 'status'} onClick={() => { setSection('status'); setActive(null); setMessages([]); }} />
        <RailButton icon={<UserPlus />} label="Groups" active={section === 'groups'} onClick={() => { setSection('groups'); setActive(null); setMessages([]); }} />
        <RailButton icon={<Settings />} label="Settings" onClick={() => setShowProfile(true)} />
      </nav>
    </div>
  );
}

function ConversationProfilePanel({ person, isGroup, open, members, sharedImages, onClose, onPreview }) {
  const presence = getPresenceText(person);
  return (
    <aside id="conversation-details-panel" className={`conversation-details ${open ? 'open' : ''}`} aria-label="Conversation details" aria-hidden={!open} inert={!open}>
      <header className="details-header">
        <b>{isGroup ? 'Group details' : 'Contact details'}</b>
        <button type="button" className="icon-button" aria-label="Close conversation details" onClick={onClose}><X size={19} /></button>
      </header>
      <div className="details-profile">
        <Avatar person={person} size="xlarge" online={!isGroup && person?.isOnline && person?.privacy?.online !== 'nobody'} />
        <h2>{person?.name || person?.username || 'Dream Chat'}</h2>
        {!isGroup && person?.username && <p>@{person.username}</p>}
        {!isGroup && presence && <small>{presence}</small>}
        {isGroup && <small>{members.length} {members.length === 1 ? 'member' : 'members'}</small>}
      </div>
      {!isGroup && person?.bio && (
        <section className="details-section">
          <h3>About</h3>
          <p>{person.bio}</p>
        </section>
      )}
      {isGroup && members.length > 0 && (
        <section className="details-section">
          <h3>Members</h3>
          <div className="details-members">
            {members.map((member) => (
              <div className="details-member" key={member._id}>
                <Avatar person={member} size="small" online={member.isOnline && member.privacy?.online !== 'nobody'} />
                <span>{member.name || member.username}</span>
              </div>
            ))}
          </div>
        </section>
      )}
      {sharedImages.length > 0 && (
        <section className="details-section">
          <div className="details-section-heading">
            <h3>Shared Media</h3>
            <button type="button" onClick={() => onPreview(sharedImages[0])}>View All <span aria-hidden="true">→</span></button>
          </div>
          <div className="details-media-grid">
            {sharedImages.map((message) => (
              <button type="button" key={message._id} aria-label={`Preview ${message.fileName || 'shared image'}`} onClick={() => onPreview(message)}>
                <img src={message.fileURL} alt={message.fileName || 'Shared image'} loading="lazy" />
              </button>
            ))}
          </div>
        </section>
      )}
    </aside>
  );
}

function RailButton({ icon, label, active, badge, onClick }) {
  return <button className={`rail-button ${active ? 'active' : ''}`} aria-label={label} aria-current={active ? 'page' : undefined} onClick={onClick}>{icon}<span>{label}</span>{badge > 0 && <i>{badge}</i>}</button>;
}

function EmptyPanel({ title, detail }) {
  return <div className="empty-panel"><div className="empty-icon"><MessageCircle size={21} /></div><b>{title}</b><p>{detail}</p></div>;
}

function StatusStrip({ statuses, currentUser, onCreate, onOpenStatus }) {
  const own = statuses.find((status) => status.user?._id === currentUser._id);
  return (
    <section className="status-strip" aria-label="Stories and status updates">
      <button className="status-own" aria-label={own ? 'Add to your story' : 'Create your story'} onClick={onCreate}>
        <span className="status-ring"><Avatar person={currentUser} /></span><span><b>Your story</b><small>{own ? 'Add to story' : 'Share a moment'}</small></span><Plus size={16} />
      </button>
      {statuses.filter((status) => status.user?._id !== currentUser._id).slice(0, 4).map((status) => (
        <button key={status._id} className="status-mini" aria-label={`View ${status.user?.name || 'user'}'s story`} onClick={() => onOpenStatus(status)}>
          <span className="status-ring"><Avatar person={status.user} /></span><span><b>{status.user?.name}</b><small>{formatTime(status.createdAt)}</small></span>
        </button>
      ))}
    </section>
  );
}

function StatusPage({ statuses, user, onChanged }) {
  const [content, setContent] = useState('');
  const [color, setColor] = useState('#315c55');
  const [file, setFile] = useState(null);
  const [viewingStatus, setViewingStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const own = statuses.filter((status) => status.user?._id === user._id);
  const others = statuses.filter((status) => status.user?._id !== user._id);
  async function postStatus(event) {
    event.preventDefault();
    if (!content.trim() && !file) return;
    setBusy(true);
    try {
      let payload = { type: 'text', content, backgroundColor: color };
      if (file) {
        const formData = new FormData();
        formData.append('file', file);
        const uploaded = await api.post('/api/upload', formData);
        payload = {
          ...payload,
          type: file.type.startsWith('video/') ? 'video' : 'image',
          fileURL: uploaded.data.fileURL,
          mediaId: uploaded.data.mediaId,
          content: '',
        };
      }
      await api.post('/api/status', payload);
      setContent('');
      setFile(null);
      toast.success('Your status is up for 24 hours.');
      onChanged();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="status-page">
      <form className="status-create" onSubmit={postStatus} style={{ '--status-color': color }}>
        <label htmlFor="status-text">A thought to share?</label>
        <textarea id="status-text" value={content} maxLength={700} onChange={(event) => setContent(event.target.value)} placeholder={file ? file.name : 'Write a little something…'} />
        <div className="status-create-actions"><div className="swatches">{['#315c55', '#725c8c', '#9d634d', '#315c7c'].map((value) => <button key={value} type="button" className={color === value ? 'chosen' : ''} style={{ backgroundColor: value }} onClick={() => setColor(value)} aria-label={`Set status background ${value}`} />)}<label className="status-file-button" aria-label="Choose status photo or video"><Image size={16} /><input type="file" accept="image/*,video/*" onChange={(event) => setFile(event.target.files?.[0] || null)} /></label></div><button type="submit" disabled={busy || (!content.trim() && !file)}>{busy ? 'Sharing…' : 'Share'}</button></div>
      </form>
      {[['YOUR STATUS', own], ['RECENT UPDATES', others]].map(([heading, items]) => <section key={heading}><div className="section-heading">{heading}</div>{items.length ? items.map((status) => <StatusRow key={status._id} status={status} onViewed={() => { setViewingStatus(status); if (status.user?._id !== user._id) markStatusViewed(status._id, onChanged); }} />) : <p className="quiet-state">Nothing here yet.</p>}</section>)}
      {viewingStatus && <StoryViewer status={viewingStatus} statuses={statuses} onViewed={(status) => { if (status.user?._id !== user._id) markStatusViewed(status._id, onChanged); }} onClose={() => setViewingStatus(null)} />}
    </div>
  );
}

function StatusRow({ status, onViewed }) {
  return (
    <button className="status-row" onClick={onViewed}>
      <span className="status-ring"><Avatar person={status.user} /></span>
      <span><b>{status.user?.name || 'Your status'}</b><small>{status.type === 'text' ? status.content : 'Shared a moment'} · {formatTime(status.createdAt)}</small></span>
      {status.viewerCount > 0 && <small className="viewer-count">{status.viewerCount} views</small>}
    </button>
  );
}

function StoryViewer({ status, statuses = [], onViewed, onClose }) {
  const storyList = statuses.length ? statuses : [status];
  const [currentId, setCurrentId] = useState(status._id);
  const currentIndex = Math.max(0, storyList.findIndex((item) => item._id === currentId));
  const current = storyList[currentIndex] || status;
  function moveStory(direction) {
    const nextIndex = currentIndex + direction;
    if (nextIndex < 0 || nextIndex >= storyList.length) {
      onClose();
      return;
    }
    const nextStory = storyList[nextIndex];
    setCurrentId(nextStory._id);
    onViewed?.(nextStory);
  }
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowLeft') moveStory(-1);
      if (event.key === 'ArrowRight') moveStory(1);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });
  return <div className="story-overlay" role="dialog" aria-modal="true" aria-label="View story" onClick={onClose}>
    <button className="story-close" aria-label="Close story" onClick={onClose}><X size={20} /></button>
    <div className="story-card" style={{ backgroundColor: current.backgroundColor || '#315c55' }} onClick={(event) => event.stopPropagation()}>
      <div className="story-progress" aria-hidden="true">{storyList.map((item, index) => <span key={item._id}><i className={index === currentIndex ? 'current' : index < currentIndex ? 'complete' : ''} /></span>)}</div>
      <div className="story-author"><Avatar person={current.user} size="small" /><span><b>{current.user?.name || 'Your status'}</b><small>{formatTime(current.createdAt)}</small></span></div>
      <div className="story-content">{current.type === 'text' ? <p>{current.content}</p> : current.type === 'video' ? <video src={current.fileURL} autoPlay controls playsInline /> : <img src={current.fileURL} alt="Shared story" />}</div>
      {current.user?.name && current.viewerCount > 0 && <small className="story-views">{current.viewerCount} views</small>}
      <button type="button" className="story-tap-zone story-tap-left" aria-label="Previous story" onClick={() => moveStory(-1)} />
      <button type="button" className="story-tap-zone story-tap-right" aria-label="Next story" onClick={() => moveStory(1)} />
    </div>
  </div>;
}

async function markStatusViewed(id, onChanged) {
  try {
    await api.post(`/api/status/${id}/view`);
    onChanged();
  } catch (error) {
    toast.error(getErrorMessage(error));
  }
}

function GroupsPage({ groups, onSelect, onCreate }) {
  return <section className="groups-page"><div className="section-heading section-heading-row"><span>YOUR GROUPS</span><button onClick={onCreate}><Plus size={16} /> Create</button></div>{groups.map((group) => <button key={group._id} className="group-row" onClick={() => onSelect(group)}><Avatar person={{ name: group.name, photoURL: group.photoURL }} /><span><b>{group.name}</b><small>{group.members.length} people · {group.description || 'A shared space'}</small></span><ChevronDown size={16} /></button>)}{groups.length === 0 && <EmptyPanel title="Find your people" detail="Create a group to bring your favorite people together." />}</section>;
}

function NewGroupModal({ onClose, onCreated }) {
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchSubmitted, setSearchSubmitted] = useState(false);
  const searchRequestRef = useRef(0);
  async function searchPeople() {
    const username = normalizeSearchUsername(query);
    if (username.length < 3 || searching) return;
    const requestId = ++searchRequestRef.current;
    setSearchSubmitted(true);
    setSearching(true);
    try {
      const { data } = await api.get('/api/users/search', { params: { q: username } });
      if (requestId === searchRequestRef.current) setResults(data.users.map(toSearchPerson));
    } catch (error) {
      if (requestId === searchRequestRef.current) {
        setSearchSubmitted(false);
        toast.error(getErrorMessage(error));
      }
    } finally {
      if (requestId === searchRequestRef.current) setSearching(false);
    }
  }
  async function create(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post('/api/groups', { name, members: selected.map((person) => person._id) });
      onCreated(data.group);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Start a group" onClose={onClose}>
      <form className="modal-form" onSubmit={create}>
        <label className="input-label">Group name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Weekend plans" required maxLength={80} /></label>
        <div className="input-label">
          <label htmlFor="group-member-search">Add people</label>
          <div className="group-username-search">
            <input
              id="group-member-search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setResults([]);
                setSearching(false);
                setSearchSubmitted(false);
                searchRequestRef.current += 1;
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void searchPeople();
                }
              }}
              placeholder="Exact username (e.g. john1234)"
            />
            <button type="button" className="username-search-submit" onClick={() => void searchPeople()} disabled={normalizeSearchUsername(query).length < 3 || searching}>Search</button>
          </div>
        </div>
        <small className="group-search-hint">Only exact usernames can be used to find people.</small>
        <div className="selected-people">{selected.map((person) => <button type="button" key={person._id} onClick={() => setSelected((current) => current.filter((item) => item._id !== person._id))}>{person.name} <X size={13} /></button>)}</div>
        <div className="modal-results" aria-live="polite">
          {searching && <p className="quiet-state">Searching for that username…</p>}
          {!searching && searchSubmitted && results.length === 0 && <p className="quiet-state">No user found. Ask for their exact username.</p>}
          {!searching && results.filter((person) => !selected.some((item) => item._id === person._id)).map((person) => <button type="button" key={person._id} onClick={() => setSelected((current) => [...current, person])}><Avatar person={person} size="small" />{person.name} <small>@{person.username}</small><Plus size={15} /></button>)}
        </div>
        <button className="primary-button full-button" disabled={busy || !name.trim() || !selected.length}>{busy ? 'Creating…' : `Create group${selected.length ? ` · ${selected.length + 1} people` : ''}`}</button>
      </form>
    </Modal>
  );
}

function UserProfileModal({ user, loading, onClose, onMessage }) {
  const isOnline = Boolean(user.isOnline);
  return (
    <Modal title="Profile" onClose={onClose}>
      <div className="public-profile">
        <div className="public-profile-avatar"><Avatar person={user} size="xlarge" /></div>
        <h3>{user.name || 'Dream Chat user'}</h3>
        {user.username && <strong>@{user.username}</strong>}
        <p className="public-profile-presence">
          <i className={!loading && isOnline ? 'public-profile-online' : ''} />
          {loading ? 'Checking status…' : isOnline ? 'Online' : 'Offline'}
        </p>
        {user.bio && <p className="public-profile-bio">{user.bio}</p>}
        {loading && <p className="public-profile-loading" role="status">Loading profile…</p>}
        <button type="button" className="primary-button" disabled={loading} onClick={onMessage}>
          <MessageCircle size={16} /> Message
        </button>
      </div>
    </Modal>
  );
}

function ProfileModal({ user, theme, onThemeChange, onClose, onSave, onUpdateSettings, onLogout, onDeleteAccount }) {
  const [name, setName] = useState(user.name);
  const [bio, setBio] = useState(user.bio || '');
  const [username, setUsername] = useState(user.username);
  const [photoURL, setPhotoURL] = useState(user.photoURL || '');
  const [photoMediaId, setPhotoMediaId] = useState(user.photoMedia?._id || user.photoMedia || '');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('profile');
  const settings = { notifications: true, ...user.settings };
  const [privacy, setPrivacy] = useState({
    lastSeen: 'everyone',
    photo: 'everyone',
    online: 'everyone',
    readReceipts: true,
    ...user.privacy,
  });
  const [availability, setAvailability] = useState(null);
  const [copyingUsername, setCopyingUsername] = useState(false);
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  useEffect(() => {
    if (username === user.username || !/^[a-z0-9_]{3,20}$/i.test(username)) return undefined;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get(`/api/users/availability/${encodeURIComponent(username)}`);
        if (current) setAvailability(data.available);
      } catch {
        if (current) setAvailability(null);
      }
    }, 300);
    return () => { current = false; clearTimeout(timer); };
  }, [username, user.username]);
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      if (username !== user.username) await api.patch('/api/auth/username', { username });
      const { data } = await api.put('/api/users/profile', {
        name,
        bio,
        photoURL,
        ...(photoMediaId ? { photoMediaId } : {}),
      });
      onSave(data.user);
      toast.success('Your profile is looking good.');
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function copyUsername() {
    if (!navigator.clipboard?.writeText) {
      toast.error('Clipboard access is unavailable in this browser.');
      return;
    }
    setCopyingUsername(true);
    try {
      await navigator.clipboard.writeText(`@${username}`);
      toast.success('Username copied.');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setCopyingUsername(false);
    }
  }
  async function uploadPhoto(file) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return toast.error('Profile photos must be 10 MB or smaller.');
    const formData = new FormData();
    formData.append('file', file);
    setUploadingPhoto(true);
    try {
      const { data } = await api.post('/api/upload', formData);
      setPhotoURL(data.fileURL);
      setPhotoMediaId(data.mediaId);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setUploadingPhoto(false);
    }
  }
  async function savePrivacy(field, value) {
    const updated = { ...privacy, [field]: value };
    setPrivacy(updated);
    try {
      const { data } = await api.put('/api/users/privacy', updated);
      onSave(data.user);
      toast.success('Privacy settings updated.');
    } catch (error) {
      setPrivacy(privacy);
      toast.error(getErrorMessage(error));
    }
  }
  async function saveSetting(field, value) {
    await onUpdateSettings({ [field]: value });
  }
  async function deleteAccount() {
    setDeletingAccount(true);
    try {
      await onDeleteAccount();
      toast.success('Account deleted.');
    } catch (error) {
      setDeletingAccount(false);
      toast.error(getErrorMessage(error));
    }
  }
  if (showDeleteConfirmation) {
    return (
      <Modal title="Delete account forever?" onClose={() => { if (!deletingAccount) setShowDeleteConfirmation(false); }}>
        <div className="delete-account-confirmation" role="alertdialog" aria-describedby="delete-account-warning">
          <p id="delete-account-warning">
            This permanently deletes your profile, messages, files, statuses, sessions, and account. This cannot be undone.
          </p>
          <div className="delete-account-actions">
            <button type="button" className="primary-button" disabled={deletingAccount} onClick={() => setShowDeleteConfirmation(false)}>Cancel</button>
            <button type="button" className="danger-button" disabled={deletingAccount} onClick={deleteAccount}>
              {deletingAccount ? <><span className="spinner small-spinner" /> Deleting…</> : 'Delete Forever'}
            </button>
          </div>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="Your space" onClose={onClose}>
      <div className="profile-tabs"><button className={tab === 'profile' ? 'active' : ''} onClick={() => setTab('profile')}>Profile</button><button className={tab === 'privacy' ? 'active' : ''} onClick={() => setTab('privacy')}>Privacy</button><button className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}>Settings</button></div>
      {tab === 'profile' ? <form className="modal-form" onSubmit={save}>
        <div className="profile-preview"><label className="profile-photo-picker" aria-label="Change profile photo"><Avatar person={{ ...user, name, photoURL }} size="large" /><input type="file" accept="image/*" onChange={(event) => uploadPhoto(event.target.files?.[0])} /><span>{uploadingPhoto ? 'Uploading…' : 'Change photo'}</span></label><span><b>{name}</b><small>@{username}</small></span></div>
        <section className="username-share-card" aria-label="Your Dream Chat username">
          <div><small>YOUR DREAM CHAT ID</small><strong>@{username}</strong></div>
          <button type="button" onClick={copyUsername} disabled={copyingUsername}><Copy size={15} />{copyingUsername ? 'Copying…' : 'Copy username'}</button>
          <p>Share your username so others can message you</p>
        </section>
        <label className="input-label">Display name<input value={name} onChange={(event) => setName(event.target.value)} required maxLength={80} /></label>
        <label className="input-label">Username<div className="username-input"><span>@</span><input value={username} onChange={(event) => { const value = event.target.value.toLowerCase(); setUsername(value); setAvailability(value === user.username); }} required minLength={3} maxLength={20} /></div><small className={`availability ${availability === false ? 'unavailable' : ''}`}>{availability === false ? 'This username is already taken.' : '3–20 letters, numbers, or underscores'}</small></label>
        <label className="input-label">About you<textarea value={bio} onChange={(event) => setBio(event.target.value)} maxLength={100} rows={3} /></label>
        <button className="primary-button full-button" disabled={busy || availability === false}>{busy ? 'Saving…' : 'Save changes'}</button>
        <button type="button" className="logout-button" onClick={onLogout}><LogOut size={16} /> Sign out</button>
      </form> : tab === 'privacy' ? <div className="privacy-panel">
        <p>Your account is connected with Google. Your direct messages are visible only to you and the recipient.</p>
        {['lastSeen', 'photo', 'online'].map((field) => <label className="privacy-setting" key={field}><span><b>{field === 'lastSeen' ? 'Last seen' : field === 'photo' ? 'Profile photo' : 'Online status'}</b><small>Who can see this information</small></span><select value={privacy[field]} onChange={(event) => savePrivacy(field, event.target.value)}><option value="everyone">Everyone</option>{field !== 'online' && <option value="contacts">My contacts</option>}<option value="nobody">Nobody</option></select></label>)}
        <label className="privacy-toggle"><span><b>Read receipts</b><small>Share when you have read a message</small></span><input type="checkbox" checked={privacy.readReceipts} onChange={(event) => savePrivacy('readReceipts', event.target.checked)} /></label>
        <button className="logout-button" onClick={onLogout}><LogOut size={16} /> Sign out</button>
      </div> : <div className="privacy-panel">
        <label className="privacy-toggle"><span><b>Appearance</b><small>Choose the appearance for this device</small></span><select value={theme} onChange={(event) => onThemeChange(event.target.value)} aria-label="Appearance"><option value="dark">Dark</option><option value="light">Light</option></select></label>
        <label className="privacy-toggle"><span><b>Notifications</b><small>Keep message notifications enabled</small></span><input type="checkbox" checked={settings.notifications} onChange={(event) => saveSetting('notifications', event.target.checked)} /></label>
        <button type="button" className="danger-outline-button" onClick={() => setShowDeleteConfirmation(true)}>Delete account forever</button>
        <button className="logout-button" onClick={onLogout}><LogOut size={16} /> Sign out</button>
      </div>}
    </Modal>
  );
}

function Modal({ title, onClose, children }) {
  const dialogRef = useRef(null);
  useEffect(() => {
    const previousFocus = document.activeElement;
    const dialog = dialogRef.current;
    const focusable = () => dialog?.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])') || [];
    focusable()[0]?.focus();
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const buttons = focusable();
      if (!buttons.length) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section ref={dialogRef} className="modal-card" role="dialog" aria-modal="true" aria-label={title}><header><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button></header>{children}</section></div>;
}

function formatTime(value) {
  if (!value) return '';
  const date = new Date(value);
  const today = new Date();
  return date.toDateString() === today.toDateString()
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function normalizeSearchUsername(value) {
  return String(value || '').trim().replace(/^@/, '').trim().toLowerCase();
}

function toSearchPerson(user) {
  return {
    _id: user._id,
    name: user.displayName,
    username: user.username,
    photoURL: user.photoURL,
    isOnline: user.online,
  };
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { day: 'numeric', month: 'short', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

function formatLastSeen(value) {
  if (!value) return 'offline';
  return `last here ${formatTime(value)}`;
}

function getPresenceText(person, typing = false) {
  if (typing) return 'typing…';
  if (person?.isOnline && person?.privacy?.online !== 'nobody') return 'Online';
  if (person?.lastSeen && person?.privacy?.lastSeen !== 'nobody') return formatLastSeen(person.lastSeen);
  return '';
}

function formatSize(bytes = 0) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function Root() {
  useEffect(() => {
    try {
      const saved = localStorage.getItem('dream-chat-theme');
      document.documentElement.dataset.theme = saved === 'light' || saved === 'dark'
        ? saved
        : 'light';
      document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content',
      document.documentElement.dataset.theme === 'dark' ? '#0C1210' : '#FFFFFF',
      );
    } catch (error) {
      console.warn('Theme preference could not be loaded:', error);
      document.documentElement.dataset.theme = 'light';
    }
  }, []);
  return <BrowserRouter><NetworkStatus /><UpdateChecker /><Routes><Route path="/login" element={<LoginPage />} /><Route path="/setup" element={<SetupPage />} /><Route path="*" element={<AppShell />} /></Routes></BrowserRouter>;
}

function NetworkStatus() {
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;
  return <div className="offline-banner" role="status" aria-live="polite">You're offline — reconnect to send and receive messages.</div>;
}

export default Root;
