/* Home first: the app opens on Home — after being left on another screen, after a reload,
 * and every share carries the plain home page link. Run with: node tests/home-first.cjs */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.TEST_BASE_URL || 'http://localhost:8889';
(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const init = () => {
      localStorage.setItem('mhs:ftue:v1', JSON.stringify({ intro: 1, tour: 1, tips: {} }));
      localStorage.setItem('muhasabah:data:v1', JSON.stringify({ lang: 'en', onboarded: true, habits: [], todos: [], ledger: [] }));
      // A controllable clock and page visibility, so "away for six minutes" takes no time.
      const real = Date.now.bind(Date); let offset = 0, hidden = false; Date.now = () => real() + offset;
      Object.defineProperty(document, 'hidden', { get: () => hidden, configurable: true });
      Object.defineProperty(document, 'visibilityState', { get: () => (hidden ? 'hidden' : 'visible'), configurable: true });
      window.__away = ms => { hidden = true; document.dispatchEvent(new Event('visibilitychange')); offset += ms; hidden = false; document.dispatchEvent(new Event('visibilitychange')); };
      window.__shares = [];
      navigator.share = d => { window.__shares.push({ text: d.text, files: (d.files || []).map(f => f.name) }); return Promise.resolve(); };
      navigator.canShare = () => true;
    };
    const open = async (options, url) => {
      const context = await browser.newContext({ serviceWorkers: 'block', ...options });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(init);
      await page.goto(base + (url || '/?source=pwa'));
      await page.locator('#mhs-startup').waitFor({ state: 'detached' });
      await page.waitForFunction(() => window.MHSApp && window.MHSHomeFirst && window.MHSShare && window.MHSActions && window.MHSActions.__shareHooked);
      await page.waitForTimeout(800);
      return { context, page, errors };
    };
    const tab = page => page.evaluate(() => window.MHSApp.tab);
    const nav = async (page, name) => { await page.locator(`[data-tour="nav-${name}"]:visible`).first().click(); await page.waitForTimeout(250); };
    const away = async (page, ms) => { await page.evaluate(ms => window.__away(ms), ms); await page.waitForTimeout(300); };
    const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

    // Phone / installed app: Settings is never the screen the app comes back to.
    let { context, page, errors } = await open(phone);
    assert.equal(await tab(page), 'home');
    await nav(page, 'settings');
    await away(page, 1000); assert.equal(await tab(page), 'settings', 'a one-second blink changes nothing');
    await away(page, 5000); assert.equal(await tab(page), 'home', 'left on Settings, opens on Home');
    // Other screens survive a short break, not a long one.
    await nav(page, 'today');
    await away(page, 60000); assert.equal(await tab(page), 'today');
    await away(page, 6 * 60000); assert.equal(await tab(page), 'home');
    // Work in progress is left alone: an open mini-app, a file picker the app opened, a half-typed field.
    await nav(page, 'settings');
    await page.evaluate(() => window.MHSSheet.open({ id: 'mhs-test-sheet', title: 'Test' })); await page.waitForTimeout(300);
    await away(page, 60000); assert.equal(await tab(page), 'settings', 'open mini-app keeps its screen');
    await page.evaluate(() => document.getElementById('mhs-test-sheet').close()); await page.waitForTimeout(500);
    await page.evaluate(() => { const input = document.createElement('input'); input.type = 'file'; input.addEventListener('click', e => e.preventDefault()); input.click(); });
    await away(page, 30000); assert.equal(await tab(page), 'settings', 'returning from a file picker keeps Settings');
    await away(page, 5000); assert.equal(await tab(page), 'home');
    await nav(page, 'today');
    await page.locator('.mhs-todo-quick input').first().fill('half typed');
    await away(page, 10 * 60000); assert.equal(await tab(page), 'today', 'a half-typed field keeps its screen');
    assert.deepEqual(errors, []);
    await context.close();

    // Desktop browser tab: switching tabs for a moment does not move the page; a long break does.
    ({ context, page, errors } = await open({ viewport: { width: 1280, height: 800 } }));
    await nav(page, 'settings');
    await away(page, 30000); assert.equal(await tab(page), 'settings');
    await away(page, 6 * 60000); assert.equal(await tab(page), 'home');
    assert.deepEqual(errors, []);
    await context.close();

    // A deliberate link (notification, widget) still opens its screen; reloading that page opens Home.
    ({ context, page, errors } = await open(phone, '/?tab=today&source=push'));
    assert.equal(await tab(page), 'today');
    await page.reload(); await page.locator('#mhs-startup').waitFor({ state: 'detached' });
    await page.waitForFunction(() => window.MHSApp); await page.waitForTimeout(600);
    assert.equal(await tab(page), 'home');
    assert.equal(await page.evaluate(() => new URLSearchParams(location.search).get('tab')), null);
    assert.deepEqual(errors, []);
    await context.close();

    // Sharing: text, image and legacy helpers all end with the home page link — once, with nothing added to it.
    ({ context, page, errors } = await open(phone));
    const home = await page.evaluate(() => window.MHSShareConfig.url);
    const shared = await page.evaluate(async () => {
      await window.MHSActions.share('Actions are by intentions.\n— Bukhari 1', 'Hadith');
      await window.MHSX.share('A private note', 'Note');
      await window.MHSShare.invite();
      await window.MHSShare.share({ medium: 'reminder', text: 'Reminder', src: 'Source', link: { id: 'abc' } });
      await window.MHSShare.shareCard({ medium: 'quran', ar: 'إِنَّ مَعَ الْعُسْرِ يُسْرًا', text: 'With hardship comes ease.', src: 'Quran 94:6' });
      return window.__shares;
    });
    assert.equal(shared.length, 5);
    shared.forEach((s, i) => {
      assert.ok(s.text.endsWith('\n' + home), `share ${i} ends with the home page link`);
      assert.equal((s.text.match(/https?:\/\//g) || []).length, 1, `share ${i} carries one link`);
      assert.ok(!/[?&#]/.test(s.text.slice(s.text.lastIndexOf('http'))), `share ${i} link has no parameters`);
    });
    assert.deepEqual(shared[4].files, ['muhasabah-plus-quran.png'], 'image share sends the picture with the text');
    // When the device refuses to share the picture it is saved and the text with the link is copied.
    const refused = await page.evaluate(async () => {
      navigator.share = () => Promise.reject(new Error('refused'));
      let copied = null; navigator.clipboard.writeText = text => { copied = text; return Promise.resolve(); };
      const saved = []; const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () { if (this.download) saved.push(this.download); else click.call(this); };
      const result = await window.MHSShare.shareCard({ medium: 'hadith', text: 'Actions are by intentions.', src: 'Bukhari 1' });
      return { result, copied, saved };
    });
    assert.equal(refused.result, 'downloaded'); assert.equal(refused.saved.length, 1);
    assert.ok(refused.copied.endsWith('\n' + home));
    assert.deepEqual(errors, []);
    await context.close();
    console.log('Home first: return to Home, short breaks, work in progress, deliberate links, reload and share links passed');
  } finally {
    await browser.close();
  }
})();
