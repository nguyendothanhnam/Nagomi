import { useEffect, useRef, useState } from 'react';
import { AtSign, Bell, ChevronDown, ChevronRight, Code2, Coffee, Compass, FileText, Gamepad2, Hash, Headphones, HeadphoneOff, ImagePlus, Menu, MessageCircle, Mic, MicOff, MoreHorizontal, Phone, PhoneOff, Pin, Plus, Reply, Search, Send, Settings, Smile, Sparkles, Users, UserRound, Video, X, Check, Copy, Pencil, Trash2, Image as ImageIcon, LogOut } from './icons';
import useChatWorkspace from './useChatWorkspace';
import { PEOPLE, SCENE, senderOf, reactionsOf, sameGroup, dateLabel, timeLabel } from './chatModel';
import { BASE_URL_IMG } from '../utils/constants';
import UserService from '../services/UserService';
import { Asset } from 'expo-asset';
import './chat.generated.css';

const STATUS = { online: 'Trực tuyến', idle: 'Vắng mặt', dnd: 'Không làm phiền', offline: 'Ngoại tuyến' };
const celebrationGif = new URL(Asset.fromModule(require('../../assets/images/chat-celebrate.gif')).uri, window.location.href).href;
const assetUrl = uri => !uri ? null : /^(https?:|data:|blob:)/.test(uri) ? uri : `${BASE_URL_IMG}${uri}`;
const safeRead = (key, fallback = '') => { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } };
const safeWrite = (key, value) => { try { localStorage.setItem(key, value); return true; } catch { return false; } };

function IconButton({ icon: Icon, label, className = '', active, ...props }) {
    return <button type="button" title={label} aria-label={label} aria-pressed={active == null ? undefined : active} className={`icon-button ${active ? 'is-active' : ''} ${className}`} {...props}><Icon size={20} strokeWidth={1.8} /></button>;
}
function Avatar({ person, size = 40, status = false }) {
    const name = person?.name || person?.username || '?';
    return <span className="avatar" style={{ width: size, height: size, '--avatar-color': person?.color || '#5865f2', fontSize: Math.round(size * .33) }}>
        {person?.avatarUrl ? <img src={assetUrl(person.avatarUrl)} alt="" /> : <span aria-hidden="true">{person?.initials || name.slice(0, 2).toUpperCase()}</span>}
        {status && <span className={`status-dot status-${person?.status || 'offline'}`} title={STATUS[person?.status] || STATUS.offline} aria-label={STATUS[person?.status] || STATUS.offline} />}
    </span>;
}
function Dialog({ title, onClose, children, className = '' }) {
    const ref = useRef(null);
    useEffect(() => {
        const dialog = ref.current;
        dialog.showModal();
        return () => dialog.close();
    }, []);
    return <dialog ref={ref} className={`chat-dialog ${className}`} aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
        <div className="dialog-content">
            <div className="flex items-center justify-between gap-4 mb-5"><h2 className="text-xl font-bold text-white">{title}</h2><IconButton icon={X} label="Đóng" onClick={onClose} /></div>
            {children}
        </div>
    </dialog>;
}
function UserBar({ me, muted, deafened, onMute, onDeafen, onSettings }) {
    return <div className="user-bar">
        <button className="self-identity" onClick={onSettings}><Avatar person={me} size={32} status /><span><strong>{me.name}</strong><small>{STATUS[me.status] || 'Trực tuyến'}</small></span></button>
        <div className="flex shrink-0"><IconButton icon={muted ? MicOff : Mic} label={muted ? 'Bật micro' : 'Tắt micro'} active={muted} className={muted ? 'muted' : ''} onClick={onMute} /><IconButton icon={deafened ? HeadphoneOff : Headphones} label={deafened ? 'Bật tai nghe' : 'Tắt tai nghe'} active={deafened} onClick={onDeafen} /><IconButton icon={Settings} label="Cài đặt người dùng" onClick={onSettings} /></div>
    </div>;
}
function Navigation({ workspace: w, server, selectServer, selectConversation, filter, setFilter, muted, deafened, onMute, onDeafen, onSettings, onFriends, onAddServer, onQuickSearch, demo }) {
    const icons = { sparkles: Sparkles, gamepad: Gamepad2, code: Code2 };
    const list = (server ? w.channels.filter(channel => String(channel.serverId) === String(server.id)) : w.people).filter(person => person.name?.toLocaleLowerCase('vi').includes(filter.toLocaleLowerCase('vi')));
    return <div className="navigation-columns">
        <nav className="server-rail" aria-label="Máy chủ">
            <div className="rail-top"><button className={`server-icon home-server ${!server ? 'selected' : ''}`} aria-label="Tin nhắn trực tiếp" title="Tin nhắn trực tiếp" aria-pressed={!server} onClick={() => selectServer(null)}><MessageCircle size={27} fill="currentColor" strokeWidth={1.5} /><span className="server-pill" /></button></div>
            <div className="rail-divider" />
            <div className="server-list">{w.servers.map(item => { const Icon = icons[item.icon] || Coffee; return <button key={item.id} className={`server-icon ${server?.id === item.id ? 'selected' : ''}`} style={{ '--server-color': item.color || '#b5bac1' }} title={item.name} aria-label={item.name} aria-pressed={server?.id === item.id} onClick={() => selectServer(item)}>{item.iconUrl ? <img src={assetUrl(item.iconUrl)} alt="" /> : <Icon size={24} />}<span className="server-pill" /></button>; })}
                <button className="server-icon add-server" title="Thêm máy chủ" aria-label="Thêm máy chủ" onClick={onAddServer}><Plus size={25} /></button>
                <button className="server-icon add-server" title="Khám phá cộng đồng" aria-label="Khám phá cộng đồng" onClick={onFriends}><Compass size={25} /></button>
            </div>
            <div className="rail-bottom"><span className="rail-monogram">N</span></div>
        </nav>
        <aside className="dm-sidebar" aria-label={server ? 'Danh sách kênh' : 'Tin nhắn và bạn bè'}>
            <div className="sidebar-header">{server ? <button className="server-heading" onClick={onQuickSearch}>{server.name}<ChevronDown size={18} /></button> : <button className="quick-search" onClick={onQuickSearch}>Tìm hoặc bắt đầu trò chuyện <kbd>⌘ K</kbd></button>}</div>
            <div className="sidebar-scroll">
                <button className="sidebar-link" onClick={onFriends}><Users size={22} /><span>Bạn bè</span><span className="small-count">{w.people.filter(person => person.status === 'online').length}</span></button>
                <button className="sidebar-link" onClick={onQuickSearch}><MessageCircle size={22} /><span>Tin nhắn</span><span className="new-label">MỚI</span></button>
                <div className="dm-heading"><span>{server ? 'KÊNH VĂN BẢN' : 'TIN NHẮN TRỰC TIẾP'}</span><button title="Bắt đầu trò chuyện" aria-label="Bắt đầu trò chuyện" onClick={onFriends}><Plus size={16} /></button></div>
                <label className="sidebar-filter"><Search size={14} /><input aria-label="Lọc danh sách trò chuyện" value={filter} onChange={event => setFilter(event.target.value)} placeholder={server ? 'Tìm kênh…' : 'Tìm bạn bè…'} /></label>
                <div className="dm-list">{list.map(person => <button key={person.id} className={`dm-row ${w.selected === person.id ? 'selected' : ''}`} aria-pressed={w.selected === person.id} onClick={() => selectConversation(person.id)}>
                    {person.isChannel ? <Hash size={23} className="channel-hash" /> : <Avatar person={person} size={34} status />}
                    <span className="dm-person"><strong>{person.name}</strong>{!person.isChannel && <small>{person.customStatus || STATUS[person.status] || 'Ngoại tuyến'}</small>}</span>
                    {w.selected === person.id && <span className="dm-active-mark" />}
                </button>)}{!list.length && <p className="sidebar-empty">{server ? 'Chưa có kênh văn bản.' : 'Chưa có cuộc trò chuyện phù hợp.'}</p>}</div>
                <div className="sidebar-tip"><span className="tip-icon"><Sparkles size={18} /></span><strong>Mọi cuộc chuyện trò<br />đều bắt đầu từ một lời chào.</strong><p>Tìm một người bạn và kết nối.</p><button onClick={onFriends}>Khám phá bạn bè <ChevronRight size={14} /></button></div>
            </div>
            {demo && <span className="demo-badge"><span /> KHÔNG GIAN TRẢI NGHIỆM</span>}
            <UserBar me={w.me} {...{ muted, deafened, onMute, onDeafen, onSettings }} />
        </aside>
    </div>;
}

function Message({ message, previous, author, me, onReaction, onReply, onMenu, onImage, replyTarget, replyAuthor }) {
    const grouped = sameGroup(message, previous);
    const reactions = reactionsOf(message.reactions);
    return <article className={`message-row group ${grouped ? 'grouped' : ''} ${message.replyToId ? 'has-reply' : ''}`} id={`message-${message.id}`}>
        {replyTarget && <button className="message-reply-reference" onClick={() => document.getElementById(`message-${replyTarget.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })}><Reply size={14} /><strong>{replyAuthor?.name || 'Tin nhắn'}</strong><span>{replyTarget.type === 'TEXT' ? replyTarget.content : 'Tệp đính kèm'}</span></button>}
        {message.pinned && <div className="message-pin-label"><Pin size={12} /> Tin nhắn đã ghim</div>}
        <div className="message-avatar">{grouped ? <time className="grouped-time" dateTime={message.timestamp}>{timeLabel(message.timestamp)}</time> : <Avatar person={author} size={40} />}</div>
        <div className="message-body">{!grouped && <div className="message-meta"><button className="message-author" onClick={() => onMenu(message, 'profile')}>{author?.name || message.sender?.username || 'Thành viên'}</button>{String(senderOf(message)) === String(me.id) && <span className="self-tag">BẠN</span>}<time dateTime={message.timestamp}>{timeLabel(message.timestamp)}</time></div>}
            {message.type === 'IMAGE' ? <button className="message-image-button" onClick={() => onImage(assetUrl(message.content))} aria-label="Xem ảnh phóng to"><img className="message-image" src={assetUrl(message.content)} width={message.content === SCENE ? 760 : undefined} height={message.content === SCENE ? 440 : undefined} style={{ height: 'auto' }} alt="Ảnh đính kèm trong cuộc trò chuyện" loading="lazy" /></button>
                : message.type === 'FILE' ? <a className="file-attachment" href={assetUrl(message.content)} target="_blank" rel="noreferrer"><FileText size={28} /><span>{message.content.split('/').pop() || 'Tệp đính kèm'}<small>Bấm để mở tệp</small></span></a>
                    : message.type === 'VOICE' ? <audio className="audio-attachment" controls src={assetUrl(message.content)} />
                        : <p className="message-text">{message.content}{message.edited && <span className="edited"> (đã chỉnh sửa)</span>}</p>}
            {Object.keys(reactions).length > 0 && <div className="reaction-list">{Object.entries(reactions).map(([emoji, users]) => Array.isArray(users) && users.length > 0 && <button key={emoji} className={`reaction-chip ${users.some(id => String(id) === String(me.id)) ? 'reacted' : ''}`} aria-label={`${emoji}, ${users.length} lượt, bấm để thả hoặc gỡ cảm xúc`} aria-pressed={users.some(id => String(id) === String(me.id))} onClick={() => onReaction(message, emoji)}><span>{emoji}</span>{users.length}</button>)}</div>}
        </div>
        <div className="message-toolbar" aria-label="Tùy chọn tin nhắn">{['❤️', '😂', '👍'].map(emoji => <button key={emoji} title={`Thả ${emoji}`} aria-label={`Thả ${emoji}`} onClick={() => onReaction(message, emoji)}>{emoji}</button>)}<span className="toolbar-divider" /><IconButton icon={Reply} label="Trả lời tin nhắn" onClick={() => onReply(message)} /><IconButton icon={MoreHorizontal} label="Thêm tùy chọn tin nhắn" onClick={() => onMenu(message)} /></div>
    </article>;
}

function Profile({ person, me, onClose, onError }) {
    const key = `nagomi.note:${me.id}:${person.id}`;
    const [notes, setNotes] = useState({});
    const note = notes[key] ?? safeRead(key);
    return <aside className="profile-panel" aria-label="Hồ sơ người dùng">
        <div className={`profile-banner banner-${person.banner || 'blue'}`}><span className="banner-orbit one" /><span className="banner-orbit two" /><IconButton icon={X} label="Đóng hồ sơ" onClick={onClose} /></div>
        <div className="profile-avatar"><Avatar person={person} size={80} status /></div>
        <div className="profile-content"><div className="profile-card"><h2>{person.name}</h2><p className="profile-username">{person.username || (person.isChannel ? 'Kênh văn bản' : '')}</p>{person.customStatus && <p className="profile-custom-status">{person.customStatus}</p>}
            <hr /><h3>GIỚI THIỆU BẢN THÂN</h3><p className="about-text">{person.about || (person.isChannel ? 'Nơi chia sẻ ý tưởng và kết nối cùng mọi người.' : 'Người bạn đồng hành trong những cuộc trò chuyện của bạn.')}</p>
            <h3>NGÀY GIA NHẬP</h3><p className="joined-date">{person.joined ? new Date(person.joined).toLocaleDateString('vi-VN', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Chưa có thông tin'}</p>
            <h3><label htmlFor={`note-${person.id}`}>GHI CHÚ CÁ NHÂN</label></h3><textarea id={`note-${person.id}`} className="profile-note" rows={3} value={note} placeholder="Thêm ghi chú cho riêng bạn…" onChange={event => { const value = event.target.value; setNotes(previous => ({ ...previous, [key]: value })); }} onBlur={() => { if (!safeWrite(key, note)) onError('Không thể lưu ghi chú trên trình duyệt này.'); }} /><p className="note-hint">Chỉ mình bạn thấy ghi chú này.</p>
        </div><div className="profile-footer"><MessageCircle size={15} /><span>Ở đây, bạn luôn có người lắng nghe.</span></div></div>
    </aside>;
}

export default function DiscordChat({ demo = false, params, navigation }) {
    const w = useChatWorkspace({ demo, params, navigation });
    const [server, setServer] = useState(null);
    const [filter, setFilter] = useState('');
    const [drawer, setDrawer] = useState(false);
    const [profile, setProfile] = useState(() => window.matchMedia('(min-width: 1200px)').matches);
    const [muted, setMuted] = useState(false);
    const [deafened, setDeafened] = useState(false);
    const [dialog, setDialog] = useState(null);
    const [drafts, setDrafts] = useState({});
    const [replies, setReplies] = useState({});
    const [searches, setSearches] = useState({});
    const [showSearch, setShowSearch] = useState(false);
    const [pins, setPins] = useState(false);
    const [picker, setPicker] = useState(null);
    const [lightbox, setLightbox] = useState(null);
    const [menu, setMenu] = useState(null);
    const [edit, setEdit] = useState(null);
    const [quickQuery, setQuickQuery] = useState('');
    const [uploading, setUploading] = useState(false);
    const [call, setCall] = useState(null);
    const [callSeconds, setCallSeconds] = useState(0);
    const [notifications, setNotifications] = useState(() => safeRead('nagomi.web.notifications') !== 'off');
    const feed = useRef(null);
    const textarea = useRef(null);
    const upload = useRef(null);
    const wallpaperInput = useRef(null);
    const [wallpapers, setWallpapers] = useState({});
    const current = w.active;
    const draft = drafts[w.selected] || '';
    const reply = replies[w.selected];
    const query = searches[w.selected] || '';
    const wallpaperKey = `nagomi.chat.wallpaper:${w.me.id}:${current?.isChannel ? `channel:${current.channelId ?? current.id}` : `private:${current?.id}`}`;
    const wallpaper = wallpapers[wallpaperKey] ?? safeRead(wallpaperKey);
    const userFor = message => String(senderOf(message)) === String(w.me.id) ? w.me : [...w.people, ...PEOPLE].find(person => String(person.id) === String(senderOf(message))) || { name: message.sender?.username || current?.name || 'Thành viên', avatarUrl: message.sender?.avatarUrl, color: current?.color };
    const visible = w.messages.filter(message => (!pins || message.pinned) && (!query || (message.type === 'TEXT' && message.content.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi')))));

    useEffect(() => {
        const handler = event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setDialog('quick'); } if (event.key === 'Escape') { setPicker(null); setMenu(null); } };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, []);
    useEffect(() => {
        if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
    }, [w.selected, w.messages.length, w.typing]);
    useEffect(() => {
        if (textarea.current) { textarea.current.style.height = 'auto'; textarea.current.style.height = `${Math.min(textarea.current.scrollHeight, 160)}px`; }
    }, [draft]);
    useEffect(() => {
        if (!call) return;
        const timer = setInterval(() => setCallSeconds(previous => previous + 1), 1000);
        return () => clearInterval(timer);
    }, [call]);

    const selectConversation = id => { w.select(id); setDrawer(false); setMenu(null); setPicker(null); setPins(false); };
    const selectServer = item => { setServer(item); setFilter(''); if (item) w.loadChannels(item); else if (w.people.length) selectConversation(w.people.find(person => !person.isChannel)?.id || w.people[0].id); };
    const send = async (content = draft, type = 'TEXT') => {
        const id = w.selected;
        if (await w.send(content, type, replies[id]?.id)) {
            if (type === 'TEXT') setDrafts(previous => ({ ...previous, [id]: '' }));
            setReplies(previous => ({ ...previous, [id]: null })); setPicker(null); textarea.current?.focus();
        }
    };
    const readFile = file => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
    const attach = async event => {
        const file = event.target.files?.[0]; event.target.value = '';
        if (!file) return;
        if (file.size > 10 * 1024 * 1024) { w.setError('Vui lòng chọn tệp nhỏ hơn 10 MB.'); return; }
        setUploading(true);
        const url = URL.createObjectURL(file);
        try {
            const isImage = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(file.type);
            const content = demo ? (isImage ? await readFile(file) : file.name) : await UserService.uploadFile(url, file.type, file.name);
            if (!content) throw new Error('Không thể tải tệp.');
            await send(content, isImage ? 'IMAGE' : demo ? 'TEXT' : 'FILE');
        } catch { w.setError('Không thể gửi tệp. Vui lòng thử lại.'); }
        finally { URL.revokeObjectURL(url); setUploading(false); }
    };
    const changeWallpaper = async event => {
        const file = event.target.files?.[0]; event.target.value = '';
        if (!file) return;
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 3 * 1024 * 1024) { w.setError('Chọn ảnh JPG, PNG hoặc WebP dưới 3 MB.'); return; }
        try {
            const value = await readFile(file);
            if (!safeWrite(wallpaperKey, value)) throw new Error();
            setWallpapers(previous => ({ ...previous, [wallpaperKey]: value }));
        } catch { w.setError('Không thể lưu ảnh nền. Vui lòng chọn ảnh nhỏ hơn.'); }
    };
    const sendSample = async source => {
        if (demo) { await send(source, 'IMAGE'); return; }
        setUploading(true);
        try {
            const isGif = source === celebrationGif;
            const path = await UserService.uploadFile(source, isGif ? 'image/gif' : 'image/svg+xml', isGif ? 'celebration.gif' : 'landscape.svg');
            if (!path) throw new Error();
            await send(path, 'IMAGE');
        } catch { w.setError('Không thể gửi ảnh mẫu. Vui lòng thử lại.'); }
        finally { setUploading(false); }
    };
    const startCall = async mode => { if (await w.startCall(mode)) { setCall({ mode, person: current }); setCallSeconds(0); } };
    const navProps = { workspace: w, server, selectServer, selectConversation, filter, setFilter, muted, deafened, onMute: () => setMuted(value => !value), onDeafen: () => setDeafened(value => !value), onSettings: () => setDialog('settings'), onFriends: () => setDialog('friends'), onAddServer: () => demo ? setDialog('servers') : navigation?.navigate('AddServerOptions', { userId: w.me.id }), onQuickSearch: () => setDialog('quick'), demo };
    const gifOption = <button className="sample-gif-option" onClick={() => sendSample(celebrationGif)} disabled={uploading}><img src={celebrationGif} alt="GIF chúc mừng với giấy màu chuyển động" /><span>Gửi GIF chúc mừng 🎉</span></button>;

    return <div className="discord-app" data-theme="onyx">
        <div className="desktop-navigation"><Navigation {...navProps} /></div>
        <main className="chat-main" aria-label="Cuộc trò chuyện">
            <header className="chat-topbar">
                <IconButton icon={Menu} label="Mở danh sách trò chuyện" className="mobile-menu-button" onClick={() => setDrawer(true)} />
                <div className="header-identity">{current?.isChannel ? <Hash size={23} /> : <AtSign size={23} />}<h1>{current?.name || 'Tin nhắn trực tiếp'}</h1>{current && !current.isChannel && <span className={`header-status status-${current.status || 'offline'}`} title={STATUS[current.status]} />}</div>
                <div className="header-actions">{current && !current.isChannel && <><IconButton icon={Phone} label="Gọi thoại" onClick={() => startCall('voice')} /><IconButton icon={Video} label="Gọi video" onClick={() => startCall('video')} /></>}
                    <span className="header-divider" /><IconButton icon={Pin} label="Tin nhắn đã ghim" active={pins} onClick={() => setPins(value => !value)} /><IconButton icon={UserRound} label={profile ? 'Ẩn hồ sơ người dùng' : 'Hiện hồ sơ người dùng'} active={profile} onClick={() => setProfile(value => !value)} />
                    <label className="header-search"><input aria-label="Tìm tin nhắn" placeholder="Tìm kiếm" value={query} onChange={event => setSearches(previous => ({ ...previous, [w.selected]: event.target.value }))} /><Search size={15} /></label>
                    <IconButton icon={Search} label="Mở tìm kiếm tin nhắn" className="compact-search-button" active={showSearch} onClick={() => setShowSearch(value => !value)} />
                </div>
            </header>
            {showSearch && <div className="mobile-message-search"><Search size={17} /><input autoFocus placeholder="Tìm trong cuộc trò chuyện…" aria-label="Tìm trong cuộc trò chuyện" value={query} onChange={event => setSearches(previous => ({ ...previous, [w.selected]: event.target.value }))} /><IconButton icon={X} label="Đóng tìm kiếm" onClick={() => { setShowSearch(false); setSearches(previous => ({ ...previous, [w.selected]: '' })); }} /></div>}
            {w.error && <div role="alert" className="connection-banner"><span>{w.error}</span><IconButton icon={X} label="Đóng thông báo" onClick={() => w.setError('')} /></div>}
            {!demo && !w.connected && !w.error && <div className="connection-banner" role="status">Đang kết nối trò chuyện…</div>}
            {(pins || query) && <div className="filter-banner"><span>{pins ? 'Tin nhắn đã ghim' : `Kết quả cho “${query}”`} · {visible.length} tin nhắn</span><button onClick={() => { setPins(false); setSearches(previous => ({ ...previous, [w.selected]: '' })); }}>Xóa bộ lọc <X size={14} /></button></div>}
            <div className="chat-feed" ref={feed} style={wallpaper ? { backgroundImage: `linear-gradient(rgba(49,51,56,.88),rgba(49,51,56,.88)), url(${JSON.stringify(wallpaper)})` } : undefined}>
                {current && !pins && !query && <section className="conversation-welcome"><Avatar person={current} size={80} /><h2>{current.isChannel ? `# ${current.name}` : current.name}</h2><p>Đây là nơi bắt đầu cuộc trò chuyện {current.isChannel ? 'trong' : 'giữa bạn và'} <strong>{current.name}</strong>.</p><div className="welcome-actions"><span><Users size={14} />{current.isChannel ? 'Cùng chia sẻ và kết nối' : 'Một kết nối, vô vàn câu chuyện'}</span><button onClick={() => setProfile(true)}>Xem hồ sơ</button></div></section>}
                <div className="message-feed" role="log" aria-label="Tin nhắn" aria-live="polite" aria-relevant="additions text">
                    {visible.map((message, index) => { const previous = visible[index - 1]; const day = dateLabel(message.timestamp); const divider = !previous || day !== dateLabel(previous.timestamp); const replyTarget = w.messages.find(item => String(item.id) === String(message.replyToId)); return <div key={message.id}>{divider && <div className="date-divider"><span>{day}</span></div>}<Message message={message} previous={divider ? null : previous} author={userFor(message)} me={w.me} onReaction={(item, emoji) => w.action('reaction', item, emoji)} onReply={item => { setReplies(previousReplies => ({ ...previousReplies, [w.selected]: item })); textarea.current?.focus(); }} onMenu={(item, action) => action === 'profile' ? setProfile(true) : setMenu(item)} onImage={setLightbox} replyTarget={replyTarget} replyAuthor={replyTarget && userFor(replyTarget)} /></div>; })}
                    {!visible.length && (query || pins) && <div className="feed-empty"><Search size={32} /><h3>Chưa tìm thấy tin nhắn</h3><p>{pins ? 'Ghim một tin nhắn để tìm lại dễ dàng hơn.' : 'Thử tìm bằng một từ khóa khác nhé.'}</p></div>}
                    {!current && <div className="feed-empty"><MessageCircle size={48} /><h2>Cuộc trò chuyện tiếp theo đang chờ bạn.</h2><p>Chọn một người bạn ở bên trái để bắt đầu.</p><button className="primary-button" onClick={() => setDialog('friends')}>Tìm bạn bè</button></div>}
                    {w.loading && <p className="loading-messages" role="status">Đang tải tin nhắn…</p>}
                </div>
            </div>
            <div className="composer-section">
                {reply && <div className="reply-bar"><Reply size={16} /><span>Đang trả lời <strong>{userFor(reply)?.name}</strong><small>{reply.type === 'TEXT' ? reply.content : 'Tệp đính kèm'}</small></span><IconButton icon={X} label="Hủy trả lời" onClick={() => setReplies(previous => ({ ...previous, [w.selected]: null }))} /></div>}
                {picker && <div className="composer-picker">{picker === 'emoji' ? <><h3>Thêm chút cảm xúc</h3><div className="emoji-grid">{['😊', '❤️', '😂', '👍', '✨', '🎉', '🔥', '💜', '👋', '☕', '🌿', '🥹', '🙌', '🫡', '🎮', '💡'].map(emoji => <button key={emoji} aria-label={`Chèn ${emoji}`} onClick={() => { setDrafts(previous => ({ ...previous, [w.selected]: `${draft}${emoji}` })); textarea.current?.focus(); }}>{emoji}</button>)}</div></> : <><h3>{picker === 'gif' ? 'GIF & ảnh mẫu' : 'Đính kèm vào cuộc trò chuyện'}</h3><button className="attachment-option" onClick={() => upload.current?.click()}><ImagePlus size={19} /> Tải ảnh hoặc tệp từ máy</button><button className="sample-image-option" onClick={() => sendSample(SCENE)} disabled={uploading}><img src={SCENE} alt="Phong cảnh núi và hồ mẫu" /><span><ImageIcon size={16} /> Gửi ảnh mẫu</span></button>{picker === 'gif' && gifOption}</>}</div>}
                <div className={`chat-composer ${!current ? 'composer-disabled' : ''}`}><IconButton icon={Plus} label="Đính kèm ảnh hoặc tệp" active={picker === 'attachment'} onClick={() => setPicker(previous => previous === 'attachment' ? null : 'attachment')} disabled={!current || uploading} /><textarea ref={textarea} rows={1} aria-label="Nội dung tin nhắn" placeholder={`Nhắn tin ${current?.isChannel ? '#' : '@'}${current?.name || 'cho bạn bè'}`} value={draft} disabled={!current || uploading} onChange={event => setDrafts(previous => ({ ...previous, [w.selected]: event.target.value }))} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); if (draft.trim() && !uploading) send(); } }} />
                    <div className="composer-tools"><button className={`gif-button ${picker === 'gif' ? 'is-active' : ''}`} aria-label="Mở GIF và ảnh mẫu" title="GIF & ảnh mẫu" onClick={() => setPicker(previous => previous === 'gif' ? null : 'gif')} disabled={!current}>GIF</button><IconButton icon={Smile} label="Chọn emoji" active={picker === 'emoji'} onClick={() => setPicker(previous => previous === 'emoji' ? null : 'emoji')} disabled={!current} /><IconButton icon={Send} label="Gửi tin nhắn" className="send-message" onClick={() => send()} disabled={!current || !draft.trim() || uploading} /></div></div>
                <div className="composer-bottom"><div className="typing-indicator" role="status">{w.typing && <><span className="typing-dots"><i /><i /><i /></span><span><strong>{current?.isChannel ? PEOPLE[0].name : current?.name}</strong> đang nhập…</span></>}{uploading && <span>Đang tải tệp…</span>}</div><span className="keyboard-help"><kbd>Enter</kbd> để gửi · <kbd>Shift + Enter</kbd> xuống dòng</span></div>
                <input ref={upload} type="file" className="hidden" aria-label="Chọn tệp đính kèm" onChange={attach} /><input ref={wallpaperInput} type="file" className="hidden" accept="image/jpeg,image/png,image/webp" aria-label="Chọn ảnh nền riêng" onChange={changeWallpaper} />
            </div>
        </main>
        {profile && current && <><button className="profile-scrim" aria-label="Đóng bảng hồ sơ" onClick={() => setProfile(false)} /><Profile person={current} me={w.me} onClose={() => setProfile(false)} onError={w.setError} /></>}
        {drawer && <Dialog title="Không gian của bạn" onClose={() => setDrawer(false)} className="drawer-dialog"><Navigation {...navProps} /></Dialog>}
        {lightbox && <Dialog title="Ảnh đính kèm" onClose={() => setLightbox(null)} className="lightbox-dialog"><img className="lightbox-image" src={lightbox} alt="Ảnh đính kèm phóng to" /><a className="lightbox-download" href={lightbox} download="nagomi-image" target="_blank" rel="noreferrer">Mở ảnh gốc <ChevronRight size={15} /></a></Dialog>}
        {menu && <Dialog title="Tùy chọn tin nhắn" onClose={() => setMenu(null)} className="message-menu-dialog"><div className="message-menu-list"><button onClick={() => { setReplies(previous => ({ ...previous, [w.selected]: menu })); setMenu(null); textarea.current?.focus(); }}><Reply size={18} />Trả lời</button><button onClick={async () => { try { await navigator.clipboard.writeText(menu.content); setMenu(null); } catch { w.setError('Trình duyệt không cho phép sao chép.'); } }}><Copy size={18} />Sao chép nội dung</button><button onClick={async () => { await w.action('pin', menu); setMenu(null); }}><Pin size={18} />{menu.pinned ? 'Bỏ ghim' : 'Ghim tin nhắn'}</button>{String(senderOf(menu)) === String(w.me.id) && <>{menu.type === 'TEXT' && <button onClick={() => { setEdit({ message: menu, content: menu.content }); setMenu(null); }}><Pencil size={18} />Chỉnh sửa</button>}<button className="danger" onClick={() => { setDialog('delete'); }}><Trash2 size={18} />Xóa tin nhắn</button></>}</div></Dialog>}
        {dialog === 'delete' && <Dialog title="Xóa tin nhắn?" onClose={() => setDialog(null)}><p className="dialog-description">Tin nhắn này sẽ được xóa khỏi cuộc trò chuyện.</p><div className="dialog-actions"><button className="secondary-button" onClick={() => setDialog(null)}>Hủy</button><button className="danger-button" onClick={async () => { if (await w.action('delete', menu)) { setMenu(null); setDialog(null); } }}>Xóa tin nhắn</button></div></Dialog>}
        {edit && <Dialog title="Chỉnh sửa tin nhắn" onClose={() => setEdit(null)}><textarea className="edit-textarea" value={edit.content} autoFocus onChange={event => setEdit(previous => ({ ...previous, content: event.target.value }))} /><div className="dialog-actions"><button className="secondary-button" onClick={() => setEdit(null)}>Hủy</button><button className="primary-button" disabled={!edit.content.trim()} onClick={async () => { if (await w.action('edit', edit.message, edit.content.trim())) setEdit(null); }}>Lưu thay đổi</button></div></Dialog>}
        {(dialog === 'quick' || dialog === 'friends') && <Dialog title={dialog === 'quick' ? 'Bạn muốn trò chuyện với ai?' : 'Bạn bè của bạn'} onClose={() => { setDialog(null); setQuickQuery(''); }}><label className="dialog-search"><Search size={20} /><input autoFocus placeholder="Tìm theo tên…" aria-label="Tìm bạn bè theo tên" value={quickQuery} onChange={event => setQuickQuery(event.target.value)} /></label><div className="friend-results">{w.people.filter(person => !person.isChannel && person.name.toLowerCase().includes(quickQuery.toLowerCase())).map(person => <button key={person.id} onClick={() => { setServer(null); selectConversation(person.id); setDialog(null); setQuickQuery(''); }}><Avatar person={person} status /><span><strong>{person.name}</strong><small>{person.customStatus || STATUS[person.status]}</small></span><MessageCircle size={20} /></button>)}</div>{!w.people.length && <p className="dialog-description">Chưa có bạn bè. Hãy thêm bạn để bắt đầu.</p>}{!demo && <button className="primary-button mt-4" onClick={() => { setDialog(null); navigation?.navigate('AddFriend'); }}>Thêm bạn bè</button>}</Dialog>}
        {dialog === 'servers' && <Dialog title="Tìm không gian của bạn" onClose={() => setDialog(null)}><p className="dialog-description">Chọn một cộng đồng mẫu để khám phá các kênh trò chuyện.</p><div className="community-list">{w.servers.map(item => <button key={item.id} onClick={() => { selectServer(item); setDialog(null); }}><span style={{ background: item.color }}><Users size={24} /></span><strong>{item.name}</strong><ChevronRight size={20} /></button>)}</div></Dialog>}
        {dialog === 'settings' && <Dialog title="Cài đặt người dùng" onClose={() => setDialog(null)}><div className="settings-user"><Avatar person={w.me} size={56} status /><div><strong>{w.me.name}</strong><p>{w.me.username}</p></div><span className="theme-label">ONYX / ASH</span></div><div className="settings-row"><span><Bell size={19} />Hiển thị thông báo</span><button className={`toggle-switch ${notifications ? 'on' : ''}`} role="switch" aria-label="Hiển thị thông báo" aria-checked={notifications} onClick={() => { const next = !notifications; setNotifications(next); safeWrite('nagomi.web.notifications', next ? 'on' : 'off'); }}><span>{notifications && <Check size={12} />}</span></button></div><div className="settings-row"><span><Mic size={19} />Micro</span><button className="secondary-button" onClick={() => setMuted(value => !value)}>{muted ? 'Đang tắt' : 'Đang bật'}</button></div><div className="settings-row"><span><ImageIcon size={19} />Ảnh nền cuộc trò chuyện này</span><button className="secondary-button" disabled={!current} onClick={() => { setDialog(null); wallpaperInput.current?.click(); }}>Chọn ảnh</button></div>{wallpaper && <button className="text-button" onClick={() => { if (safeWrite(wallpaperKey, '')) setWallpapers(previous => ({ ...previous, [wallpaperKey]: '' })); else w.setError('Không thể đặt lại ảnh nền.'); }}>Đặt lại ảnh nền kênh này</button>}<p className="settings-footnote">Ảnh nền và ghi chú được lưu riêng trên trình duyệt này.</p>{demo ? <a className="text-button" href={window.location.pathname}>Quay về đăng nhập <LogOut size={16} /></a> : <button className="text-button" onClick={() => { setDialog(null); navigation?.navigate('Profile'); }}>Mở hồ sơ và cài đặt tài khoản <ChevronRight size={16} /></button>}</Dialog>}
        {call && <Dialog title={`Cuộc gọi ${call.mode === 'video' ? 'video' : 'thoại'} · Mô phỏng`} onClose={() => setCall(null)} className="call-dialog"><div className="call-stage"><Avatar person={call.person} size={96} status /><h3>{call.person.name}</h3><p>{String(Math.floor(callSeconds / 60)).padStart(2, '0')}:{String(callSeconds % 60).padStart(2, '0')}</p><span>Cuộc gọi mẫu không sử dụng camera hoặc micro.</span></div><div className="call-controls"><IconButton icon={muted ? MicOff : Mic} label={muted ? 'Bật micro' : 'Tắt micro'} active={muted} onClick={() => setMuted(value => !value)} /><button className="end-call" aria-label="Kết thúc cuộc gọi mẫu" onClick={() => setCall(null)}><PhoneOff size={23} /></button></div></Dialog>}
        {notifications && demo && w.typing && <span className="sr-only">Bạn sẽ nhận được phản hồi mẫu trong giây lát.</span>}
    </div>;
}
