/* Browser integration with an isolated Chrome profile and deterministic HTTP/STOMP fixtures.
 * Run after: expo export --platform web --output-dir .chat-qa/chat-features-export
 * No Firebase or user browser profile is accessed. */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const root = path.resolve(__dirname, '../.chat-qa/chat-features-export');
const output = path.resolve(__dirname, '../.chat-qa');
const users = [{ id: 1, username: 'Nam', status: 'ONLINE' }, { id: 2, username: 'Long', status: 'ONLINE' }];
const channels = [{ id: 101, name: 'chung', type: 'TEXT' }, { id: 102, name: 'khac', type: 'TEXT' }];
const server = { id: 10, name: 'Nhóm kiểm tra chat', owner: users[0], members: users };
const messages = Array.from({ length: 80 }, (_, index) => ({ id: 80 - index, content: index === 75 ? 'Nội dung tìm sâu trong lịch sử' : `Tin thử ${80 - index}`,
    type: 'TEXT', sender: users[(80 - index) % 2], channel: channels[0], timestamp: '2026-12-14T09:00:00', reactions: '{}', pinned: false, mentions: [] }));
const inbox = [{ type: 'CHANNEL', targetId: 101, serverId: 10, title: 'chung', unread: 2, mentions: 0, latestMessageId: 80 },
    { type: 'CHANNEL', targetId: 102, serverId: 10, title: 'khac', unread: 0, mentions: 0, latestMessageId: 0 },
    { type: 'PRIVATE', targetId: 2, title: 'Long', unread: 1, mentions: 0, latestMessageId: 900 }];
const calls = [];
const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').toLowerCase();
let command;
async function broadcast(topic, value) {
    await command('Runtime.evaluate', { expression: `window.__chatBroadcast(${JSON.stringify(topic)},${JSON.stringify(value)})` });
}
async function api(request) {
    const url = new URL(request.url); const route = url.pathname.replace(/^\/api/, ''); const method = request.method;
    calls.push({ method, route, query: Object.fromEntries(url.searchParams), body: request.postData });
    if (method === 'OPTIONS') return {};
    if (route.startsWith('/chat/')) assert.equal(request.headers.Authorization || request.headers.authorization, 'Bearer fixture-token');
    if (route === '/chat/inbox') return inbox;
    const read = route.match(/^\/chat\/(CHANNEL|PRIVATE)\/(\d+)\/read$/);
    if (read) {
        const entry = inbox.find(row => row.type === read[1] && row.targetId === Number(read[2]));
        if (entry) { entry.unread = 0; entry.mentions = 0; }
        setTimeout(() => broadcast('/topic/chat.inbox.1', { action: 'READ', type: read[1], targetId: Number(read[2]) }).catch(() => {}), 40);
        return { ok: true };
    }
    if (/^\/chat\/channels\/\d+\/members$/.test(route)) return users;
    if (/^\/chat\/channels\/\d+$/.test(route)) return { ...channels.find(channel => channel.id === Number(route.split('/').at(-1))), serverId: 10 };
    const messageRoute = route.match(/^\/chat\/(CHANNEL|PRIVATE)\/(\d+)\/messages(?:\/(\d+)\/context)?$/);
    if (messageRoute) {
        const type = messageRoute[1]; const target = Number(messageRoute[2]);
        let rows = type === 'CHANNEL' ? messages.filter(message => message.channel.id === target)
            : [{ id: 900, content: 'Chào Nam', type: 'TEXT', senderId: 2, receiverId: 1, timestamp: '2026-12-14T09:00:00', reactions: '{}', pinned: false }];
        if (method === 'POST') {
            const input = JSON.parse(request.postData); const next = { ...input, id: 1000 + messages.length, sender: users[0], channel: channels.find(channel => channel.id === target), timestamp: '2026-12-14T09:10:00', reactions: '{}', mentions: [2] };
            messages.unshift(next); setTimeout(() => broadcast(`/topic/channel/${target}`, next).catch(() => {}), 20); return next;
        }
        if (messageRoute[3]) rows = rows.filter(row => Math.abs(row.id - Number(messageRoute[3])) < 6);
        if (url.searchParams.get('before')) rows = rows.filter(row => row.id < Number(url.searchParams.get('before')));
        if (url.searchParams.get('q')) rows = rows.filter(row => normalize(row.content).includes(normalize(url.searchParams.get('q'))));
        if (url.searchParams.get('pinned') === 'true') rows = rows.filter(row => row.pinned);
        if (url.searchParams.get('senderId')) rows = rows.filter(row => row.sender?.id === Number(url.searchParams.get('senderId')));
        rows.sort((a, b) => b.id - a.id); const limit = Number(url.searchParams.get('limit') || 30);
        return { items: rows.slice(0, limit), hasMore: rows.length > limit, nextBefore: rows.length > limit ? rows[limit - 1].id : null };
    }
    const mutation = route.match(/^\/channels\/messages\/(\d+)\/(reaction|pin)$/);
    if (mutation) {
        const message = messages.find(message => message.id === Number(mutation[1])); assert(message);
        if (mutation[2] === 'pin') message.pinned = !message.pinned;
        else { const emoji = url.searchParams.get('emoji'); const reactions = JSON.parse(message.reactions); reactions[emoji] = reactions[emoji]?.includes(1) ? [] : [1]; message.reactions = JSON.stringify(reactions); }
        setTimeout(() => broadcast('/topic/channel/101', { action: 'UPDATE', message }).catch(() => {}), 20); return message;
    }
    if (route === '/servers/my/1') return [server];
    if (route === '/servers/10') return server;
    if (route === '/servers/10/members/details' || route === '/servers/10/members') return users.map((user, index) => ({ ...user, role: index ? 'MEMBER' : 'OWNER' }));
    if (route === '/servers/10/permissions') return { canCreateInviteLink: true, canManageMembers: true, role: 'OWNER' };
    if (route === '/channels/server/10') return channels;
    if (route === '/channels/voice/status') return {};
    if (route === '/friends/list/1') return [users[1]];
    if (route.startsWith('/friends/profile-detail')) return { ...users[1], mutualFriendsCount: 0 };
    if (/\/users\/\d+\/status$/.test(route)) return 'ok';
    if (route.startsWith('/users/')) return users[0];
    return [];
}

const injection = String.raw`
localStorage.setItem('userId','1');localStorage.setItem('userToken','fixture-token');localStorage.setItem('username','Nam');
window.__testSockets=[];
window.__chatBroadcast=(topic,body)=>{
  for(const socket of window.__testSockets)for(const [id,destination]of socket.subscriptions){
    if(topic===destination)socket.frame('MESSAGE\nsubscription:'+id+'\nmessage-id:test-'+Math.random()+'\ndestination:'+topic+'\n\n'+JSON.stringify(body)+'\0');
  }
};
class TestSocket extends EventTarget {
  static CONNECTING=0;static OPEN=1;static CLOSING=2;static CLOSED=3;
  constructor(url){super();this.url=url;this.readyState=0;this.subscriptions=new Map();window.__testSockets.push(this);setTimeout(()=>{this.readyState=1;this.emit('open',new Event('open'));this.emit('message',new MessageEvent('message',{data:'o'}));},20);}
  emit(type,event){this.dispatchEvent(event);this['on'+type]?.(event);}
  frame(text){this.emit('message',new MessageEvent('message',{data:'a'+JSON.stringify([text])}));}
  send(data){let frames;try{frames=JSON.parse(data);}catch{return;}for(let text of frames){
    const lines=text.split('\n');const action=lines[0];const headers=Object.fromEntries(lines.slice(1).filter(line=>line.includes(':')).map(line=>[line.slice(0,line.indexOf(':')),line.slice(line.indexOf(':')+1)]));
    if(action==='CONNECT'||action==='STOMP')setTimeout(()=>this.frame('CONNECTED\nversion:1.1\nheart-beat:0,0\n\n\0'),0);
    if(action==='SUBSCRIBE')this.subscriptions.set(headers.id,headers.destination);
    if(action==='UNSUBSCRIBE')this.subscriptions.delete(headers.id);
    if(action==='DISCONNECT')this.close();
  }}
  close(){if(this.readyState===3)return;this.readyState=3;setTimeout(()=>this.emit('close',new CloseEvent('close')),0);}
}
window.WebSocket=TestSocket;
`;

(async () => {
    let chrome; let staticServer; let socket;
    try {
        assert(fs.existsSync(path.join(root, 'index.html')), 'Build the web export first.');
        staticServer = http.createServer((request, response) => {
            const pathname = new URL(request.url, 'http://localhost').pathname; const filename = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : decodeURIComponent(pathname)));
            if (!filename.startsWith(root + path.sep) || !fs.existsSync(filename)) { response.writeHead(404).end(); return; }
            const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png', '.ico': 'image/x-icon' };
            response.writeHead(200, { 'Content-Type': types[path.extname(filename)] || 'application/octet-stream' }); fs.createReadStream(filename).pipe(response);
        });
        await new Promise(resolve => staticServer.listen(0, '127.0.0.1', resolve)); const port = staticServer.address().port;
        const probe = net.createServer(); await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve)); const debugPort = probe.address().port; await new Promise(resolve => probe.close(resolve));
        const executable = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync); assert(executable);
        chrome = spawn(executable, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-background-networking', '--no-default-browser-check', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${path.join(output, 'feature-browser-' + Date.now())}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
        let pages;
        for (let i = 0; i < 40; i++) { try { pages = await (await fetch(`http://127.0.0.1:${debugPort}/json`, { signal: AbortSignal.timeout(800) })).json(); break; } catch { await pause(200); } }
        assert(pages); socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
        await Promise.race([new Promise(resolve => socket.addEventListener('open', resolve, { once: true })), pause(5000).then(() => { throw new Error('CDP connection timeout'); })]);
        console.log('Isolated browser connected.');
        let id = 0; const pending = new Map(); const exceptions = [];
        command = (method, params = {}) => new Promise((resolve, reject) => { const seq = ++id; const timeout = setTimeout(() => { pending.delete(seq); reject(new Error(`CDP timeout: ${method}`)); }, 10000); pending.set(seq, { resolve: value => { clearTimeout(timeout); resolve(value); }, reject: error => { clearTimeout(timeout); reject(error); } }); socket.send(JSON.stringify({ id: seq, method, params })); });
        socket.addEventListener('message', async event => {
            const data = JSON.parse(event.data);
            if (data.id) { const waiter = pending.get(data.id); pending.delete(data.id); if (data.error) waiter?.reject(data.error); else waiter?.resolve(data.result); return; }
            if (data.method === 'Runtime.exceptionThrown') exceptions.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text);
            if (data.method === 'Fetch.requestPaused') {
                const { requestId, request } = data.params;
                try {
                    const value = request.url.includes('/ws/') ? { websocket: true, cookie_needed: false, origins: ['*:*'], entropy: 123 } : await api(request);
                    await command('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: `http://127.0.0.1:${port}` }, { name: 'Access-Control-Allow-Credentials', value: 'true' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: 'GET,POST,PUT,DELETE,OPTIONS' }], body: Buffer.from(JSON.stringify(value)).toString('base64') });
                } catch (error) { exceptions.push('Fixture: ' + error.stack); await command('Fetch.failRequest', { requestId, errorReason: 'Failed' }); }
            }
        });
        const evaluate = async expression => { const value = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (value.exceptionDetails) throw new Error(value.exceptionDetails.exception?.description || value.exceptionDetails.text); return value.result.value; };
        const until = async (expression, label) => { for (let i = 0; i < 70; i++) { if (await evaluate(expression)) { console.log('OK:', label); return; } await pause(100); } throw new Error('Timed out: ' + label + '\n' + (await evaluate('document.body.innerText')).slice(-2500)); };
        const click = async label => { await until(`!!document.querySelector('[aria-label="${label}"]')`, label); await evaluate(`document.querySelector('[aria-label="${label}"]').click()`); await pause(100); };
        const input = async (label, text) => { await evaluate(`(()=>{const e=document.querySelector('[aria-label="${label}"]');const p=e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(e,${JSON.stringify(text)});e.dispatchEvent(new Event('input',{bubbles:true}));e.focus();})()`); await pause(150); };
        await command('Page.enable'); await command('Runtime.enable'); await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
        await command('Emulation.setFocusEmulationEnabled', { enabled: true });
        await command('Fetch.enable', { patterns: [{ urlPattern: '*:8080/api/*' }, { urlPattern: '*:8080/ws/*' }] });
        await command('Page.addScriptToEvaluateOnNewDocument', { source: injection });
        await command('Page.navigate', { url: `http://127.0.0.1:${port}` });
        await until(`document.body.innerText.includes('Bạn bè')`, 'Main layout');
        await click('Máy chủ Nhóm kiểm tra chat');
        await until(`!!document.querySelector('[aria-label="Kênh văn bản chung"]') || !!document.querySelector('[aria-label="Kênh chat chung"]') || document.body.innerText.includes('KÊNH CHAT')`, 'Server channels');
        await until(`document.body.innerText.includes('Tin thử 80')`, 'Latest paged history');
        assert(calls.some(call => call.route === '/chat/CHANNEL/101/messages'), 'Uses the paginated API');
        await until(`window.__testSockets.some(s=>[...s.subscriptions.values()].includes('/topic/channel/101'))`, 'Authenticated STOMP subscription');
        for (let i = 0; i < 30 && !calls.some(call => call.route === '/chat/CHANNEL/101/read'); i++) await pause(100);
        assert(calls.some(call => call.route === '/chat/CHANNEL/101/read'), 'Visible messages acknowledged');
        await click('Mở tin nhắn đã ghim'); await pause(500); assert(await evaluate(`document.body.innerText.includes('Chưa có tin nhắn được ghim')`)); await click('Đóng bảng tin nhắn');
        // Open a message menu with a real browser context-menu event.
        await evaluate(`(()=>{const e=[...document.querySelectorAll('[data-testid="message-row-own"], [data-testid="message-row-peer"]')].find(e=>e.innerText.includes('Tin thử 80'));e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:700,clientY:500}));})()`);
        await until(`!!document.querySelector('[role="menu"][aria-label="Menu tin nhắn"]')`, 'Desktop message menu');
        assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.nagomi-message-menu-actions button')).map(e=>e.getAttribute('aria-label'))`), ['Trả lời', 'Chỉnh sửa', 'Ghim tin nhắn', 'Chuyển tiếp', 'Sao chép văn bản', 'Xóa tin nhắn']);
        const menuShot = await command('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(output, 'message-context-menu.png'), Buffer.from(menuShot.data, 'base64'));
        const menuBounds = await evaluate(`(()=>{const r=document.querySelector('.nagomi-message-menu').getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,scale:2};})()`);
        const crop = await command('Page.captureScreenshot', { format: 'png', clip: menuBounds });
        fs.writeFileSync(path.join(output, 'message-context-menu-detail.png'), Buffer.from(crop.data, 'base64'));
        await evaluate(`(()=>{const e=[...document.querySelectorAll('[data-testid="message-row-own"]')].find(e=>e.innerText.includes('Tin thử 80'));e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:innerWidth-2,clientY:innerHeight-2}));})()`);
        assert(await evaluate(`(()=>{const r=document.querySelector('.nagomi-message-menu').getBoundingClientRect();return r.right<=innerWidth-7&&r.bottom<=innerHeight-7;})()`), 'Context menu stays inside viewport');
        await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await until(`!document.querySelector('.nagomi-message-menu')`, 'Escape closes context menu');
        await evaluate(`(()=>{const e=[...document.querySelectorAll('[data-testid="message-row-peer"]')].find(e=>e.innerText.includes('Tin thử 79'));e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:700,clientY:500}));})()`);
        assert(await evaluate(`!document.querySelector('.nagomi-message-menu [aria-label="Chỉnh sửa"]')&&!document.querySelector('.nagomi-message-menu [aria-label="Xóa tin nhắn"]')`), 'Peer messages hide edit and delete');
        await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await evaluate(`(()=>{const e=[...document.querySelectorAll('[data-testid="message-row-own"]')].find(e=>e.innerText.includes('Tin thử 80'));e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:700,clientY:500}));})()`);
        await click('Thả cảm xúc 👍');
        await until(`!!document.querySelector('[aria-label="👍, 1 lượt"]')`, 'Reaction visible in embedded chat');
        await evaluate(`(()=>{const e=[...document.querySelectorAll('[data-testid="message-row-own"], [data-testid="message-row-peer"]')].find(e=>e.innerText.includes('Tin thử 80'));e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:700,clientY:500}));})()`);
        await click('Ghim tin nhắn'); await until(`document.body.innerText.includes('Đã ghim')`, 'Pinned marker');
        await click('Mở tin nhắn đã ghim'); await until(`document.body.innerText.includes('Đến tin nhắn')`, 'Pinned list'); await click('Đóng bảng tin nhắn');
        await click('Tìm tin nhắn'); await input('Từ khóa tìm tin nhắn', 'tìm sâu');
        await until(`document.body.innerText.includes('Nội dung tìm sâu trong lịch sử')`, 'Server search beyond initial page');
        await click('Đến tin nhắn 5'); await until(`document.body.innerText.includes('Đang xem vị trí trong lịch sử')`, 'Jump context');
        await click('Về tin nhắn mới nhất'); await until(`document.body.innerText.includes('Tin thử 80')`, 'Return to latest');
        await input('Nội dung tin nhắn', '@Lo'); await until(`!!document.querySelector('[aria-label="Nhắc đến Long"]')`, 'Mention suggestions');
        await click('Nhắc đến Long'); await click('Gửi tin nhắn');
        await until(`document.body.innerText.includes('@Long')`, 'Rendered mention');
        assert(calls.some(call => call.method === 'POST' && call.route === '/chat/CHANNEL/101/messages' && JSON.parse(call.body).content.includes('@[Long](2)')), 'Mention uses a stable ID');
        const incoming = { id: 2000, sender: users[1], channel: channels[1], content: '@[Nam](1) tin nhắc mới', mentions: [1], type: 'TEXT', timestamp: '2026-12-14T09:20:00', reactions: '{}' };
        messages.unshift(incoming); inbox[1].unread = 1; inbox[1].mentions = 1; inbox[1].latestMessageId = 2000;
        await broadcast('/topic/chat.inbox.1', { action: 'MESSAGE', type: 'CHANNEL', targetId: 102, serverId: 10, message: incoming, mentioned: true });
        await until(`document.body.innerText.includes('Long đã nhắc đến bạn')`, 'Targeted mention notification');
        await until(`!!document.querySelector('[aria-label="Kênh chat khac"] [aria-label="1 tin chưa đọc, 1 lượt nhắc tên"]')`, 'Per-channel mention badge');
        await click('Mở tất cả tin chưa đọc'); await until(`document.body.innerText.includes('# khac')`, 'Unread channel in inbox'); await click('Đóng tin chưa đọc');
        await pause(250);
        await click('Mở cuộc trò chuyện từ thông báo'); await until(`document.body.innerText.includes('tin nhắc mới')`, 'Notification opens channel');
        await pause(1000);
        assert(calls.some(call => call.route === '/chat/CHANNEL/102/read'), 'Mentioned channel marked read only after opening');
        await click('Kênh chat chung'); await until(`document.body.innerText.includes('Tin thử 80')`, 'Back to original channel');
        await click('Tìm tin nhắn'); await input('Từ khóa tìm tin nhắn', 'tìm sâu'); await until(`!!document.querySelector('[aria-label="Đến tin nhắn 5"]')`, 'Old search result'); await click('Đến tin nhắn 5');
        await until(`document.body.innerText.includes('Đang xem vị trí trong lịch sử')`, 'Historical window');
        const readCount = calls.filter(call => call.route === '/chat/CHANNEL/101/read').length;
        const unseen = { ...incoming, id: 2100, channel: channels[0], content: 'Tin mới khi đang đọc lịch sử', mentions: [] };
        messages.unshift(unseen); inbox[0].unread = 1; inbox[0].latestMessageId = 2100;
        await broadcast('/topic/channel/101', unseen); await broadcast('/topic/chat.inbox.1', { action: 'MESSAGE', type: 'CHANNEL', targetId: 101, serverId: 10, message: unseen, mentioned: false });
        await pause(1200);
        assert.equal(calls.filter(call => call.route === '/chat/CHANNEL/101/read').length, readCount, 'Historical view must not acknowledge unseen messages');
        await click('Về tin nhắn mới nhất'); await until(`document.body.innerText.includes('Tin mới khi đang đọc lịch sử')`, 'Latest after history'); await pause(1200);
        const backgroundCount = calls.filter(call => call.route === '/chat/CHANNEL/101/read').length;
        await evaluate(`Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>false});window.dispatchEvent(new Event('blur'))`);
        const backgroundMessage = { ...unseen, id: 2101, content: 'Tin đến khi cửa sổ không được xem' }; messages.unshift(backgroundMessage); inbox[0].unread = 1;
        await broadcast('/topic/channel/101', backgroundMessage); await pause(1200);
        assert.equal(calls.filter(call => call.route === '/chat/CHANNEL/101/read').length, backgroundCount, 'Unfocused view must not mark read');
        await evaluate(`Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>true});window.dispatchEvent(new Event('focus'))`);
        await pause(250);
        const image = await command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(output, 'chat-features-desktop.png'), Buffer.from(image.data, 'base64'));
        assert.deepEqual(exceptions, [], 'No browser runtime exceptions');
        fs.writeFileSync(path.join(output, 'chat-features-browser.json'), JSON.stringify({ passed: true, checks: ['paginated history', 'visible read acknowledgement', 'embedded reactions', 'pins', 'deep server search', 'jump to context', 'mention suggestion and stable ID', 'targeted notification', 'unread inbox'], calls: calls.filter(call => call.route.startsWith('/chat/')) }, null, 2));
        console.log('Browser chat checks passed: pagination, read markers, reaction, pins, deep search, context jump, mentions, notifications and inbox.');
    } catch (error) {
        if (command && socket?.readyState === 1) {
            try { const shot = await command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(output, 'chat-features-failure.png'), Buffer.from(shot.data, 'base64')); } catch { }
        }
        throw error;
    } finally { socket?.close(); chrome?.kill(); if (staticServer) { staticServer.closeAllConnections(); await new Promise(resolve => staticServer.close(resolve)); } }
})().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
