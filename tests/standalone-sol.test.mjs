import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {execFileSync} from 'node:child_process';import worker from '../sol-jussco-site/worker.mjs';
const h='https://sol.jussco.company';const req=(p,m='GET',host=h)=>worker.fetch(new Request(host+p,{method:m}));
test('standalone is real HTML with distinct local navigation and art',async()=>{const r=await req('/?ref=home');assert.equal(r.status,200);const s=await r.text();assert.match(s,/Your future remembers/);assert.match(s,/id="product"/);assert.doesNotMatch(s,/class="hit|mockup\/landing/);for(const p of ['/sol.css','/sol-horizon.svg','/evidence.html','/site.css'])assert.equal((await req(p)).status,200,p);});
test('account UI is preview only, with credentials disabled',async()=>{for(const p of ['/signin.html','/signup.html']){const r=await req(p);assert.equal(r.status,200);assert.match(r.headers.get('Content-Security-Policy'),/form-action 'none'/);const s=await r.text();assert.doesNotMatch(s,/<form\b|<script\b/i);const inputs=[...s.matchAll(/<input type="(?:text|email|password)"[^>]*>/gi)];assert.equal(inputs.length,p==='/signin.html'?2:4);for(const m of inputs)assert.match(m[0],/ disabled>/);}});
test('standalone is isolated from FCR and denies nonpublic requests',async()=>{for(const p of ['/api/overview','/admin','/dashboard','/constructor','/__proto__','/mockup/landing.png'])assert.equal((await req(p)).status,404,p);assert.equal((await req('/','GET','https://sol.foundercontrolroom.org')).status,404);assert.equal((await req('/signup.html','POST')).status,404);assert.equal(await (await req('/','HEAD')).text(),'');});
test('generated assets equal reviewed sources and only exact custom domain is configured',()=>{execFileSync(process.execPath,['scripts/build-standalone-sol.mjs','--check']);const c=JSON.parse(readFileSync(new URL('../sol-jussco-site/wrangler.jsonc',import.meta.url)));assert.deepEqual(c.routes,[{pattern:'sol.jussco.company',custom_domain:true}]);assert.equal(c.workers_dev,false);});

test('public scenery keeps the full viewBox on all standalone routes',async()=>{for(const p of ['/','/signin.html','/signup.html','/sol-horizon.svg']){const r=await req(p);assert.equal(r.status,200);const html=await r.text();assert.match(html,/preserveAspectRatio="xMidYMid meet"/);assert.doesNotMatch(html,/preserveAspectRatio="[^"]*slice"/);}});

test('canonical SOL landing offers contact without claiming booking or checkout', async () => {
  const response = await req('/');
  const html = await response.text();
  assert.match(html, /href="#book"/);
  const panel = html.match(/<section id="book"[^>]*>([\s\S]*?)<\/section>/)?.[1];
  assert.ok(panel, 'missing Book / Contact section on sol.jussco.company');
  assert.match(panel, /Book \/ Contact/);
  assert.match(panel, /href="https:\/\/www\.jussco\.company\/contact\.html\?intent=sol"/);
  assert.match(panel, /href="https:\/\/www\.instagram\.com\/jussnco"/);
  assert.match(panel, /href="mailto:founder@jussco\.company\?subject=SOL%20inquiry"/);
  assert.match(panel, /No booking is confirmed and no payment is collected/);
  assert.doesNotMatch(panel, /<form\b|<script\b|href="[^"]*\/checkout/i);
});

test('scenic plate is real first-party image bytes without altering account authority', async () => {
  const image = await req('/sol-scene.webp');
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('Content-Type'), 'image/webp');
  const bytes = Buffer.from(await image.arrayBuffer());
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  assert.ok(bytes.length < 600_000);
  const css = await (await req('/sol.css')).text();
  assert.match(css, /url\('sol-scene\.webp'\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.equal((await req('/sol-scene.webp','POST')).status, 404);
  assert.equal(await (await req('/sol-scene.webp','HEAD')).text(), '');
});

test('all SOL screens retain separate native layouts and a full-width portrait panorama', async () => {
  for (const [path, screen] of [['/', 'sol-landing'], ['/signin.html', 'sol-account sol-signin'], ['/signup.html', 'sol-account sol-signup']]) {
    const html = await (await req(path)).text();
    assert.ok(html.includes('<body class="' + screen + '">'));
    assert.doesNotMatch(html, /mockup\/(?:landing|welcome|create)\.png/);
  }
  const css = await (await req('/sol.css')).text();
  assert.match(css, /max-aspect-ratio: 4\/5/);
  assert.match(css, /url\('sol-scene\.webp'\) center \/ contain no-repeat/);
  assert.match(css, /prefers-reduced-transparency: reduce/);
});
