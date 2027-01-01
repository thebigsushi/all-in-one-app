// End-to-end checks in a real browser. Start tests/server.js first, on an empty database.
const {chromium} = require('playwright'), assert = require('assert'), U = process.env.APP_URL || 'http://localhost:4100/';
let n = 0; const ok = (name, v) => { assert(v, name); console.log('ok', ++n, name); };
(async () => {
  const b = await chromium.launch({args: ['--no-proxy-server']}), errors = [];
  const person = async (email, width = 390) => {
    const c = await b.newContext({viewport: {width, height: 844}, acceptDownloads: true}); await c.grantPermissions(['clipboard-read', 'clipboard-write']);
    await c.route(/fonts\.g/, r => r.abort());
    const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(String(e)));
    await p.goto(U); await p.fill('#gate [name=email]', email); await p.fill('#gate [name=password]', 'test-password'); await p.click('#gate button'); await p.waitForSelector('#gate', {state: 'detached'}); return p;
  };
  const call = (p, app, f, arg) => p.evaluate(f, arg);
  // sign-in
  const c0 = await b.newContext(), p0 = await c0.newPage(); await p0.goto(U + 'weight/');
  ok('signed-out visitor sees the sign-in screen', await p0.isVisible('#gate h1'));
  await p0.fill('#gate [name=email]', 'a@example.com'); await p0.fill('#gate [name=password]', 'wrong'); await p0.click('#gate button');
  await p0.waitForFunction(() => document.querySelector('#gate [role=alert]').textContent); ok('wrong password is refused', (await p0.textContent('#gate [role=alert]')).includes("don't match"));
  const a = await person('a@example.com'), other = await person('b@example.com');
  ok('home links stay inside the app', (await a.$$eval('.links a', x => x.map(e => e.href))).filter(h => h.startsWith(U)).length === 5);
  if (process.env.SHOTS) await a.screenshot({path: process.env.SHOTS + '/home.png', fullPage: true});
  // peloton
  await a.click('text=Peloton Goals'); await a.waitForURL(/peloton/); await a.waitForFunction(() => !document.getElementById('week').hidden);
  await a.setInputFiles('#csv', {name: 'w.csv', mimeType: 'text/csv', buffer: Buffer.from('Workout Timestamp,Instructor Name,Length (minutes),Fitness Discipline,Distance (mi)\n2026-12-01 07:00 (PST),Anna Greenberg,20,Strength,\n2026-12-02 07:00 (PST),X,30,Cycling,8.5\n')});
  await a.click('text="Save"'); await a.waitForSelector('text=Saved.'); await a.reload(); await a.waitForFunction(() => document.getElementById('g-min').value);
  ok('peloton import survives a reload', await a.inputValue('#g-min') === '50' && await a.inputValue('#g-anna') === '20');
  await a.click('text="Home"'); await a.waitForURL(U); ok('Home button returns to the home page', true);
  // weight
  await a.click('text=Weight Tracker'); await a.waitForURL(/weight/); await a.waitForFunction(() => !document.getElementById('msg')?.textContent.includes('Loading'));
  await a.evaluate(async () => { const db = await claude.use('db'); await db.doc('months/2026-12').set({days: {'01': {lb: 200, note: ''}}}); await db.doc('months/2026-12').update({days: {'02': {lb: 199, note: 'x'}}}); await db.doc('months/2026-12').update({days: {'01': null}}); });
  const m = await a.evaluate(async () => (await (await claude.use('db')).doc('months/2026-12').get()).data());
  ok('updates merge into saved data and keep nulls', m.days['01'] === null && m.days['02'].lb === 199);
  ok('updating something missing fails', await a.evaluate(async () => { try { await (await claude.use('db')).doc('months/none').update({}); return false; } catch { return true; } }));
  if (process.env.SHOTS) await a.screenshot({path: process.env.SHOTS + '/weight.png', fullPage: true});
  // recipes
  await a.goto(U + 'recipes/'); await a.waitForFunction(() => document.getElementById('count').textContent === 'Nothing saved yet'); await a.click('text="Add recipe"');
  await a.fill('#f-title', 'Test Soup'); await a.fill('#f-servings', '4'); await a.fill('#f-ingredients', '2 cups stock\n1 onion'); await a.fill('#f-steps', 'Boil'); await a.fill('#f-notes', 'private note'); await a.fill('#f-kcal', '250');
  await a.setInputFiles('#f-file', U && 'shared/icon-512.png'); await a.waitForSelector('#f-pics img'); await a.click('#f-save'); await a.waitForSelector('text=Saved.');
  await a.reload(); await a.waitForSelector('#r-pics img'); ok('recipe and photo survive a reload', await a.textContent('#r-title') === 'Test Soup' && await a.$eval('#r-pics img', async i => { await i.decode(); return i.naturalWidth > 0; }));
  await a.click('#r-fav'); await a.click('#r-share'); await a.waitForSelector('text=Link copied'); const link = await a.evaluate(() => navigator.clipboard.readText());
  const g = await (await b.newContext()).newPage(); await g.goto(link); await g.waitForSelector('text=Test Soup');
  ok('shared link opens without signing in and hides notes', (await g.textContent('body')).includes('2 cups stock') && !(await g.content()).includes('private note'));
  if (process.env.SHOTS) { await a.screenshot({path: process.env.SHOTS + '/recipe.png', fullPage: true}); await g.screenshot({path: process.env.SHOTS + '/share.png', fullPage: true}); }
  await a.click('text="Stop sharing"'); await a.waitForSelector('text=Stopped sharing'); await g.reload(); await g.waitForSelector("text=isn't shared"); ok('a stopped link no longer opens', true);
  // espresso settings
  await a.click('text="All recipes"'); await a.click('#cats [data-v="=Espresso"]'); ok('Espresso section starts empty', (await a.textContent('#none')).includes('No recipes in Espresso yet'));
  await a.click('text="Add recipe"'); await a.waitForSelector('#f-shot'); ok('adding from the Espresso section shows the shot settings', await a.isVisible('#f-shot') && await a.getAttribute('#f-cats [data-c="Espresso"]', 'aria-pressed') === 'true');
  for (const [k, v] of Object.entries({title: 'Test Latte', shot_beans: 'Roaster <b>Blend</b>', shot_roasted: '2026-12-20', shot_size: 'Double', shot_grind: '12', shot_in_g: '18', shot_out_g: 'lots', shot_sec: '28', shot_milk: '6 oz whole'})) await a.fill('#f-' + k, v);
  await a.selectOption('#f-shot_rating', '4'); await a.click('#f-save'); await a.waitForSelector('text=Espresso out needs to be a number.'); await a.fill('#f-shot_out_g', '36'); await a.click('#f-save'); await a.waitForSelector('text=Saved.');
  await a.reload(); await a.waitForSelector('#e-fig dd'); const shot = await a.innerText('#e-fig');
  ok('shot settings survive a reload', ['Roaster <b>Blend</b>', 'Dec 20, 2026', 'Double', '18 g', '36 g', '1 to 2', '28 sec', '6 oz whole', '4 of 5'].every(x => shot.includes(x)));
  if (process.env.SHOTS) { await a.screenshot({path: process.env.SHOTS + '/espresso.png', fullPage: true}); await a.click('#r-edit'); await a.waitForSelector('#f-shot'); await a.screenshot({path: process.env.SHOTS + '/espresso-form.png', fullPage: true}); await a.click('#f-cancel'); await a.setViewportSize({width: 1200, height: 844}); await a.screenshot({path: process.env.SHOTS + '/espresso-wide.png', fullPage: true}); await a.setViewportSize({width: 390, height: 844}); }
  await a.click('text="All recipes"'); await a.click('#cats [data-v="=Espresso"]'); const row = await a.innerText('#ul'); ok('the Espresso list shows settings and only espresso', row.includes('Grind 12') && row.includes('18 g in') && !row.includes('Test Soup'));
  if (process.env.SHOTS) await a.screenshot({path: process.env.SHOTS + '/espresso-list.png'});
  await a.click('#cats [data-v=""]'); await a.click('#ul >> text=Test Soup'); ok('other recipes have no shot settings', await a.isHidden('#r-shot') && await a.evaluate(async () => (await (await claude.use('db')).collection('recipes').get()).docs.every(d => d.data().title !== 'Test Soup' || !('shot_beans' in d.data()))));
  // random recipe
  const ids = await a.evaluate(async () => { const db = await claude.use('db'), id = {}; for (const [t, c] of [['Meal A', ['Main Course']], ['Meal B', ['Soups', 'Air Fryer']], ['Cake', ['Desserts']], ['Pie', ['Desserts']]]) { id[t] = crypto.randomUUID(); await db.doc('recipes/' + id[t]).set({title: t, categories: c, ingredients: [], steps: [], photos: [], created_at: new Date().toISOString()}); } return id; });
  await a.goto(U + 'recipes/'); await a.reload(); await a.waitForSelector('#rand'); await a.click('#rand'); const got = [], title = () => a.textContent('#r-title');
  for (let i = 0; i < 3; i++) { await a.waitForSelector('#r-again'); got.push(await title()); await a.click('#r-again'); await a.waitForFunction(t => document.getElementById('r-title').textContent !== t, got[i]); }
  ok('random recipe shows every meal once, no desserts', [...got].sort().join() === 'Meal A,Meal B,Test Soup');
  if (process.env.SHOTS) await a.screenshot({path: process.env.SHOTS + '/random.png'});
  await a.click('text="All recipes"'); await a.waitForSelector('#rand'); if (process.env.SHOTS) await a.screenshot({path: process.env.SHOTS + '/random-list.png'});
  await a.click('#cats [data-v="=Desserts"]'); await a.click('#rand'); await a.waitForSelector('#r-again'); ok('random recipe stays in the chosen category', ['Cake', 'Pie'].includes(await title()));
  await a.click('text="All recipes"'); await a.click('#cats [data-v=""]'); await a.click('#ul >> text=Test Soup'); ok('no Another one button on a recipe opened by hand', await a.isHidden('#r-again'));
  await a.evaluate(async ids => { const db = await claude.use('db'); for (const i of Object.values(ids)) await db.doc('recipes/' + i).delete(); }, ids);
  // recipe to calorie tracker
  await a.click('#n-send'); await a.waitForURL(/calories/); await a.waitForSelector('#d-t:has-text("Test Soup")'); ok('recipe reaches the calorie tracker', true);
  await a.click('#d-save'); await a.waitForFunction(() => document.body.textContent.includes('Test Soup')); await a.waitForTimeout(500);
  const day = await a.evaluate(async () => (await (await claude.use('db')).collection('days').where('date', '>', '2000-01-01').orderBy('date').limit(5).get()).docs.map(d => d.data()));
  ok('the meal was logged', day.length === 1 && Object.values(day[0].entries)[0].kcal === 250);
  await a.evaluate(async d => (await claude.use('db')).doc('days/' + d).update({water_oz: 24}), day[0].date); await a.waitForFunction(() => /24/.test(document.body.innerText)); ok('water updates on screen', true);
  await a.fill('#q', 'banana'); await a.waitForFunction(() => /banana/i.test(document.body.innerText)); ok('food search works from shipped files', true);
  const [dl] = await Promise.all([a.waitForEvent('download'), a.click('#exp')]); ok('CSV export downloads', dl.suggestedFilename().endsWith('.csv'));
  if (process.env.SHOTS) await a.screenshot({path: process.env.SHOTS + '/calories.png', fullPage: true});
  // range log
  await a.goto(U); await a.click('text="Range Log"'); await a.waitForSelector('text=+ Add your first session'); await a.click('text="+ Add your first session"');
  await a.fill('#pastebox', 'Date: 2026-12-20\nClub Type,Carry Distance,Total Distance,Ball Speed,Side Carry\n7i,150,158,110,L 4\n7i,154,161,112,R 2\nPW,110,114,90,1\n'); await a.click('text="Read pasted data"'); await a.click('text="Save session"'); await a.waitForURL(/#s-/);
  await a.reload(); await a.waitForSelector('h1:has-text("December 20, 2026")'); await a.goto(U + 'range/#overview'); await a.waitForSelector('td:has-text("7i")'); ok('range session survives a reload', (await a.textContent('main')).includes('152.0'));
  if (process.env.SHOTS) await a.screenshot({path: process.env.SHOTS + '/range.png', fullPage: true});
  await a.fill('#goal', 'tempo'); await a.click('text="Save focus"'); await a.waitForSelector('text=Focus saved'); await a.reload(); await a.waitForFunction(() => document.getElementById('goal')?.value === 'tempo'); ok('practice focus survives a reload', true);
  // privacy between accounts
  await other.goto(U + 'recipes/'); await other.waitForFunction(() => document.getElementById('count').textContent !== 'Loading your recipes');
  ok('another account sees nothing', await other.textContent('#count') === 'Nothing saved yet');
  ok('another account cannot write as someone else', await other.evaluate(async () => { const s = JSON.parse(localStorage.getItem('all-in-one-auth')), r = await fetch('/rest/v1/docs', {method: 'POST', headers: {authorization: 'Bearer ' + s.access_token, 'content-type': 'application/json'}, body: JSON.stringify({user_id: '11111111-1111-1111-1111-111111111111', app: 'recipes', col: 'recipes', id: 'x', data: {}})}); return r.status === 403; }));
  // two devices
  const a2 = await person('a@example.com', 1100); await a2.goto(U + 'recipes/'); await a2.waitForSelector('text=Test Soup');
  await a.goto(U + 'recipes/'); await a.waitForSelector('text=Test Soup'); await a.evaluate(async () => { const db = await claude.use('db'), id = (await db.collection('recipes').get()).docs[0].id; await db.doc('recipes/' + id).update({title: 'Renamed Soup'}); });
  await a2.waitForTimeout(2100); await a2.evaluate(() => dispatchEvent(new Event('focus'))); await a2.waitForSelector('text=Renamed Soup'); ok('a second device catches up when you return to it', true);
  for (const p of ['', 'peloton/', 'weight/', 'calories/', 'recipes/', 'range/']) { await a.goto(U + p); await a.waitForTimeout(400); ok('no sideways scroll on a phone: /' + p, await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); }
  await a.goto(U); await a.click('#out'); await a.waitForSelector('#gate h1'); ok('sign out works', true);
  ok('no script errors ' + errors.join(), !errors.length);
  await b.close();
})().catch(e => { console.error('FAILED', e.stack); process.exit(1); });
