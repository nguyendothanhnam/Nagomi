/* Browser integration checks. Start preview:web and an isolated Chrome instance
 * with --headless=new --remote-debugging-port=9223 before running this script. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

(async () => {
    const pages = await (await fetch('http://127.0.0.1:9223/json')).json();
    const page = pages.find(item => item.type === 'page');
    assert(page, 'An isolated Chrome page must be available.');
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
    let sequence = 0;
    const pending = new Map();
    const exceptions = [];
    socket.addEventListener('message', event => {
        const data = JSON.parse(event.data);
        if (data.method === 'Runtime.exceptionThrown') exceptions.push(data.params.exceptionDetails);
        if (!data.id) return;
        const waiter = pending.get(data.id);
        pending.delete(data.id);
        if (data.error) waiter.reject(data.error); else waiter.resolve(data.result);
    });
    const command = (method, params = {}) => new Promise((resolve, reject) => {
        const id = ++sequence;
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
        const response = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (response.exceptionDetails) throw new Error(response.exceptionDetails.text + ': ' + response.exceptionDetails.exception?.description);
        return response.result.value;
    };
    const click = async selector => {
        assert(await evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`), `Missing element ${selector}`);
        await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
        await pause(90);
    };
    const input = async (selector, value) => {
        await evaluate(`(() => { const element = document.querySelector(${JSON.stringify(selector)}); const prototype = element.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(prototype,'value').set.call(element,${JSON.stringify(value)}); element.dispatchEvent(new Event('input',{bubbles:true})); element.focus(); })()`);
        await pause(50);
    };
    const key = async (key, code, modifiers = 0) => {
        await command('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers, windowsVirtualKeyCode: key === 'Enter' ? 13 : 27 });
        await command('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers, windowsVirtualKeyCode: key === 'Enter' ? 13 : 27 });
        await pause(100);
    };
    const screenshot = async name => {
        const result = await command('Page.captureScreenshot', { format: 'png' });
        fs.mkdirSync(path.resolve(__dirname, '../.chat-qa'), { recursive: true });
        fs.writeFileSync(path.resolve(__dirname, `../.chat-qa/${name}.png`), Buffer.from(result.data, 'base64'));
    };
    const chooseFile = async (selector, filename) => {
        const { root } = await command('DOM.getDocument');
        const { nodeId } = await command('DOM.querySelector', { nodeId: root.nodeId, selector });
        assert(nodeId, `Missing file input ${selector}`);
        await command('DOM.setFileInputFiles', { nodeId, files: [path.resolve(__dirname, filename)] });
        await pause(250);
    };
    try {
        await command('Page.enable'); await command('Runtime.enable');
        await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
        await command('Page.navigate', { url: 'http://127.0.0.1:4173/?demo=1' });
        await pause(1700);
        assert.equal(await evaluate('document.querySelector("h1").textContent'), 'Linh Nguyễn');
        assert.deepEqual(await evaluate('[".server-rail",".dm-sidebar",".profile-panel"].map(s => Math.round(document.querySelector(s).getBoundingClientRect().width))'), [72, 240, 340]);
        assert.deepEqual(await evaluate('[".server-rail",".dm-sidebar",".user-bar",".chat-topbar",".chat-composer"].map(s=>getComputedStyle(document.querySelector(s)).backgroundColor)'), ['rgb(30, 31, 34)', 'rgb(43, 45, 49)', 'rgb(35, 36, 40)', 'rgb(49, 51, 56)', 'rgb(56, 58, 64)']);
        assert.equal(await evaluate('document.querySelectorAll(".dm-row").length'), 4);
        assert.equal(await evaluate('document.querySelector("#message-l4").classList.contains("grouped")'), true);
        assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false);
        await screenshot('desktop');

        const heart = '#message-l5 .reaction-chip:first-child';
        assert.equal(await evaluate(`document.querySelector('${heart}').getAttribute('aria-pressed')`), 'true');
        await click(heart); assert.equal(await evaluate(`document.querySelector('${heart}').getAttribute('aria-pressed')`), 'false');
        await click(heart); assert.equal(await evaluate(`document.querySelector('${heart}').getAttribute('aria-pressed')`), 'true');
        await click('#message-l3 [aria-label="Trả lời tin nhắn"]');
        assert(await evaluate('Boolean(document.querySelector(".reply-bar"))'));
        await input('.chat-composer textarea', 'Kiểm tra trả lời'); await key('Enter', 'Enter');
        assert.equal(await evaluate('document.querySelectorAll(".message-reply-reference").length'), 1);
        await input('.chat-composer textarea', 'Tin nhắn liên tiếp'); await key('Enter', 'Enter');
        assert(await evaluate('document.querySelector(".typing-indicator").textContent.includes("đang nhập")'));
        await pause(2800);
        assert.equal(await evaluate('document.querySelector(".typing-indicator").textContent.includes("đang nhập")'), false);
        assert.equal(await evaluate('document.querySelectorAll(".message-row").length'), 12);
        assert.equal(await evaluate('document.querySelector(".chat-composer textarea").value'), '');

        await click('.dm-row:nth-child(2)');
        assert.equal(await evaluate('document.querySelector("h1").textContent'), 'Minh Anh');
        await input('.chat-composer textarea', 'Bản nháp của Minh');
        await click('.dm-row:first-child');
        assert.equal(await evaluate('document.querySelector(".chat-composer textarea").value'), '');
        await click('.dm-row:nth-child(2)');
        assert.equal(await evaluate('document.querySelector(".chat-composer textarea").value'), 'Bản nháp của Minh');
        await input('.chat-composer textarea', '');
        await click('.dm-row:first-child');

        await click('.message-image-button');
        assert(await evaluate('document.querySelector(".lightbox-dialog").open'));
        await key('Escape', 'Escape'); assert.equal(await evaluate('Boolean(document.querySelector(".lightbox-dialog"))'), false);
        await click('#message-l6 [aria-label="Thêm tùy chọn tin nhắn"]');
        await click('.message-menu-list button:nth-child(3)');
        await click('[aria-label="Tin nhắn đã ghim"]');
        assert.equal(await evaluate('document.querySelectorAll(".message-row").length'), 1);
        await click('[aria-label="Tin nhắn đã ghim"]');

        await input('.header-search input', 'moodboard');
        assert.equal(await evaluate('document.querySelectorAll(".message-row").length'), 1);
        await input('.header-search input', '');
        await click('[aria-label="Chọn emoji"]');
        await click('.emoji-grid button:first-child');
        assert.equal(await evaluate('document.querySelector(".chat-composer textarea").value'), '😊');
        await input('.chat-composer textarea', '');
        await click('[aria-label="Đính kèm ảnh hoặc tệp"]');
        await click('.sample-image-option');
        assert.equal(await evaluate('document.querySelectorAll(".message-image").length'), 2);
        await pause(2700);
        await click('[aria-label="Mở GIF và ảnh mẫu"]');
        assert(await evaluate('document.querySelector(".sample-gif-option img").naturalWidth > 0'), 'Local animated GIF must decode');
        await click('.sample-gif-option');
        assert.equal(await evaluate('document.querySelectorAll(".message-image").length'), 3);
        await pause(200);
        assert(await evaluate('[...document.querySelectorAll(".message-image")].every(image => image.naturalWidth > 0)'), 'Sent images and GIF must load');
        await pause(2700);

        await input('.profile-note', 'Ghi chú dành riêng cho Linh');
        await evaluate('document.querySelector(".profile-note").blur()'); await pause(80);
        await click('.dm-row:nth-child(2)'); assert.equal(await evaluate('document.querySelector(".profile-note").value'), '');
        await click('.dm-row:first-child'); assert.equal(await evaluate('document.querySelector(".profile-note").value'), 'Ghi chú dành riêng cho Linh');
        await chooseFile('[aria-label="Chọn ảnh nền riêng"]', '../.chat-qa/desktop.png');
        assert(await evaluate('document.querySelector(".chat-feed").style.backgroundImage.includes("data:image/png")'));
        await click('.dm-row:nth-child(2)');
        assert.equal(await evaluate('document.querySelector(".chat-feed").style.backgroundImage'), '');
        await click('.dm-row:first-child');
        assert(await evaluate('document.querySelector(".chat-feed").style.backgroundImage.includes("data:image/png")'));
        await chooseFile('[aria-label="Chọn tệp đính kèm"]', '../.chat-qa/desktop.png');
        assert.equal(await evaluate('document.querySelectorAll(".message-image").length'), 4);
        await pause(2700);

        await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
        await command('Emulation.setTouchEmulationEnabled', { enabled: true });
        await pause(200);
        if (await evaluate('Boolean(document.querySelector(".profile-panel"))')) await click('.profile-banner [aria-label="Đóng hồ sơ"]');
        assert.equal(await evaluate('getComputedStyle(document.querySelector(".desktop-navigation")).display'), 'none');
        assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false);
        await click('[aria-label="Mở danh sách trò chuyện"]');
        assert(await evaluate('document.querySelector(".drawer-dialog").open'));
        await screenshot('mobile-drawer');
        await click('.drawer-dialog .dm-row:nth-child(2)');
        assert.equal(await evaluate('document.querySelector("h1").textContent'), 'Minh Anh');
        assert.equal(await evaluate('Boolean(document.querySelector(".drawer-dialog"))'), false);
        await screenshot('mobile');
        await click('[aria-label="Hiện hồ sơ người dùng"]');
        assert((await evaluate('document.querySelector(".profile-panel").getBoundingClientRect().width')) <= 390);
        await click('.profile-banner [aria-label="Đóng hồ sơ"]');
        await click('[aria-label="Mở danh sách trò chuyện"]');
        await click('.drawer-dialog [aria-label="Design Studio"]');
        await click('.drawer-dialog .dm-row:nth-child(2)');
        assert.equal(await evaluate('document.querySelector("h1").textContent'), 'ý-tưởng');

        await command('Page.navigate', { url: 'http://127.0.0.1:4173/' });
        await pause(1200);
        assert.equal(await evaluate('Boolean(document.querySelector(".discord-app"))'), false);
        assert(await evaluate('document.body.innerText.includes("Đăng nhập")'));
        assert.deepEqual(exceptions, [], 'No browser runtime exceptions');
        console.log('PASS: palette and column widths; four conversations; grouping; reactions; replies; rapid-send typing; independent drafts; lightbox; pins; search; emoji; sample image; animated GIF; local upload; independent wallpapers and notes; mobile drawer; mobile profile; channels; original login; no runtime errors.');
    } finally { socket.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
