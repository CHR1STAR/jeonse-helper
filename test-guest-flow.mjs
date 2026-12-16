import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';

const { chromium } = await import(process.env.JEONSE_PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.JEONSE_TEST_URL || 'http://127.0.0.1:8080';

async function guestFlow(run) {
  const browser = await chromium.launch({
    executablePath: process.env.JEONSE_TEST_BROWSER || undefined,
  });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', reducedMotion: 'reduce' });
    page.setDefaultTimeout(8000);
    const proof = async id => {
      if (!process.env.JEONSE_EVIDENCE) return;
      await page.screenshot({ path: process.env.JEONSE_EVIDENCE + '/' + id + '.png', fullPage: true, animations: 'disabled' });
      console.log(id, new Date().toISOString());
    };
    // The guest test is deterministic without Supabase, OCR or CDN traffic.
    await page.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin
      ? route.continue() : route.abort());
    const click = name => page.getByRole('button', { name, exact: true }).click();
    const skip = () => click('아직 몰라요');
    const enterGuests = async () => {
      await click('비회원으로 계속하기');
      await click('확인');
      await click('집을 알아보고 있어요');
    };
    const add = async (name, kind) => {
      await click('+ 매물 등록');
      await page.getByRole('textbox', { name: '매물 이름' }).fill(name);
      await click('다음');
      await skip();
      await click(kind);
      await skip();
      if (kind === '월세') await skip();
      await click('사진은 나중에 등록할게요');
      await click('후보 매물 등록하기');
      await page.getByRole('button', { name: new RegExp(name) }).waitFor();
    };
    const open = name => page.locator('.listing-grid').getByRole('button', { name: new RegExp(name) }).click();
    const water = result => page.locator('input[data-visit-check][name="water"]').and(
      page.locator('input[value="' + result + '"]')
    );
    const response = await page.goto(base, {timeout: 90000});
    assert.equal(response.status(), 200);
    const source = await readFile(new URL('./index.html', import.meta.url), 'utf8');
    assert.equal((await response.text()).replaceAll('\r','') === source.replaceAll('\r',''), true, 'Unexpected web version');
    await enterGuests();
    await run({page, click, enterGuests, add, open, water, proof});
  } finally {
    await browser.close();
  }
}

test('guest registration, per-listing checks and resumption survive reload', () =>
  guestFlow(async ({page, click, enterGuests, add, open, water}) => {
    await add('테스트 전세', '전세');
    await add('테스트 월세', '월세');
    await open('테스트 전세');
    await page.locator('.visit-option').filter({ has: water('문제 있음') }).click();
    await click('← 후보 목록');
    await open('테스트 월세');
    assert.equal(await water('미확인').isChecked(), true);
    await click('← 후보 목록');
    await open('테스트 전세');
    assert.equal(await water('문제 있음').isChecked(), true);
    await click('이 집으로 계약할게요');
    await click('계약 준비 시작');
    await click('확인했어요');
    await click('아직 확인하지 못했어요');
    await click('확인하고 나중에 이어하기');

    await page.reload();
    await enterGuests();
    await open('테스트 전세');
    assert.equal(await water('문제 있음').isChecked(), true);
    await click('← 후보 목록');
    await click('테스트 전세 계약 준비 이어하기');
    await page.getByRole('heading', { name: '집주인에게 하자에 대해 물어봤나요?' }).waitFor();
  }));

test('03-02 input feedback, saved visit notes, 03-01 dates and 03-03 follow-up', () =>
  guestFlow(async ({page, click, enterGuests, add, open, water, proof}) => {
    const fill = (name, value) => page.locator('input[name="' + name + '"]').fill(value);
    const visible = text => page.getByText(text, {exact:true}).waitFor();
    const listing = '햇살 원룸';
    const note = '샤워기 물줄기가 약해요';
    await add('비교용 원룸', '월세');
    await click('+ 매물 등록');
    for (const [key, value] of [['value', '  햇살 원룸  '], ['address', '가상로 1']]) {
      const input = page.locator('input[name="' + key + '"]');
      for (const empty of ['', '   ']) {
        await input.fill(empty);
        await click('다음');
        assert.ok(await page.locator('.field-error:visible').innerText());
        assert.equal(await page.locator('input[aria-invalid=true]:focus').count(), 1);
        await proof('02A-' + key + (empty ? '-spaces' : '-empty'));
      }
      await input.fill(value);
      assert.equal(await page.locator('.field-error:visible').count(), 0);
      await click('다음');
      if (key === 'value') await proof('02B');
    }
    await click('← 뒤로');
    assert.equal(await page.locator('input[name=address]').inputValue(), '가상로 1');
    await click('← 뒤로');
    assert.equal(await page.locator('input[name=value]').inputValue(), listing);
    await proof('02C');
    await click('다음');
    await click('다음');
    await click('전세');
    await fill('value', '10000');
    await click('다음');
    await click('사진은 나중에 등록할게요');
    await click('후보 매물 등록하기');
    await open(listing);
    await page.locator('.visit-option').filter({has: water('문제 있음')}).click();
    await page.getByText('방문 메모 남기기').click();
    await page.locator('textarea[name=note]').fill(note);
    await click('메모 저장');
    await page.reload();
    await enterGuests();
    await open(listing);
    assert.ok(await water('문제 있음').isChecked());
    assert.equal(await page.locator('textarea[name=note]').inputValue(), note);
    await click('이 집으로 계약할게요');
    await click('계약 준비 시작');
    await click('확인했어요');
    await click('← 후보 목록');
    await proof('03A');
    await click(listing + ' 계약 준비 이어하기');
    await visible('내 방문 기록 · ' + note);
    await page.getByText('수압이 약한 원인').waitFor();
    await proof('Q1');
    for (let i=0; i<4; i++) await click('확인했어요');
    await click('계약 당일 안내 미리 보기');
    await fill('signed','2026-12-21');
    await fill('balance','2026-12-20');
    await click('계약서를 작성했어요');
    await page.getByText('잔금일이 계약일보다 빨라요', {exact:false}).waitFor();
    assert.equal(await page.locator('input[name=balance][aria-invalid=true]:focus').count(), 1);
    assert.equal(await page.locator('input[name=finalDeposit]').inputValue(), '10000');
    await proof('01A');
    for (const [balance, key] of [['2026-12-21','01B-same'], ['','01C'], ['2026-12-22','01B-later']]) {
      await fill('balance',balance);
      await click('계약서를 작성했어요');
      if (key==='01B-same') {
        await visible('계약을 마쳤어요!');
        await click('계약 후 할 일 보기');
      }
      await click('잔금·입주 준비 보기');
      await visible('계약일 2026-12-21 · 잔금일 ' + (balance || '미입력'));
      await proof(key);
      if (key!=='01B-later') {
        await click('← 이전 단계');
        await click('← 이전 단계');
      }
    }
    await click('입주 후 할 일 보기');
    await click('후보 목록으로');
    await page.reload();
    await enterGuests();
    assert.equal(await page.locator('.listing-grid button').count(), 2);
    assert.equal(await page.locator('.resume button').count(), 1);
    await proof('03C');
    await click(listing + ' 계약 후 할 일 보기');
    await visible(listing + ' · 입주 후 점검');
    await proof('03B');
    for (const stage of ['입주 후 점검','계약 직후','잔금·입주']) {
      await visible(listing + ' · ' + stage);
      const boxes = page.locator('input[data-task]');
      for (let count = await boxes.count(); count > 0; count--) await boxes.first().click();
      await visible('이 단계에서 확인할 일을 모두 마쳤어요.');
      await click('← 후보 목록');
      if (stage!=='잔금·입주') await click(listing + ' 계약 후 할 일 보기');
    }
    await visible(listing + ' · 점검 완료');
    await proof('complete');
  }));
