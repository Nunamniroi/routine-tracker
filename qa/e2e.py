# E2E за правилами. Кожен кейс: код, опис, PASS/FAIL. Вʼюпорт телефона 384×844, Europe/Kyiv.
import asyncio, datetime, json, os, time, traceback
from playwright.async_api import async_playwright, Locator, Page

# застосунок ставить нерозривні пробіли (типографіка переносів) — у перевірках тексту порівнюємо зі звичайними
def _nb(f):
    async def g(self, *a, **k):
        r = await f(self, *a, **k)
        return [x.replace('\xa0', ' ') if isinstance(x, str) else x for x in r] if isinstance(r, list) else (r.replace('\xa0', ' ') if isinstance(r, str) else r)
    return g
for _c, _m in [(Locator, 'inner_text'), (Locator, 'all_inner_texts'), (Locator, 'text_content'), (Locator, 'all_text_contents'), (Page, 'inner_text'), (Page, 'text_content')]:
    setattr(_c, _m, _nb(getattr(_c, _m)))
SEED = open('qa/seed.js').read()
URL = 'http://localhost:4173/'
OUT = '/tmp/qa/e2e'; os.makedirs(OUT, exist_ok=True)
R = []  # (code, title, ok, note)
ERRS = []
def rec(code, title, ok, note=''): R.append((code, title, bool(ok), str(note)[:160]))

async def state(pg, key='routine-tracker-state-v1'):
    return await pg.evaluate("""(k) => new Promise(r => { const q = indexedDB.open('keyval-store'); q.onsuccess = () => { const g = q.result.transaction('keyval').objectStore('keyval').get(k); g.onsuccess = () => r(g.result) } })""", key)
def tkey(dt=None, h=4):
    d = (dt or datetime.datetime.now()) - datetime.timedelta(hours=h); return d.strftime('%Y-%m-%d')

async def new(b, kind='today', clock=None, theme=None, extra=''):
    ctx = await b.new_context(viewport={'width': 384, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='Europe/Kyiv', locale='uk-UA', accept_downloads=True)
    await ctx.add_init_script("try { localStorage.setItem('swipe-hint', '1') } catch (e) {}")  # одноразовий натяк на свайп — окремий тест E-35
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: ERRS.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and 'vibrate' not in m.text and ERRS.append(m.text[:200]))
    pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.add_init_script("new MutationObserver(() => { if (window.__noAuto) return; const b = document.querySelector('.confirm-btns button:last-child'); if (b) b.click() }).observe(document, { subtree: true, childList: true })")
    if clock: await pg.clock.install(time=clock)
    await pg.goto(URL); await pg.add_script_tag(content=SEED)
    js = f"(() => {{ const s = seedState('{kind}'); {extra}; {('s.settings.theme=' + json.dumps(theme)) if theme else ''}; return writeState(s) }})()"
    await pg.evaluate(js); await pg.reload()
    if clock: await pg.clock.run_for(1500)
    else: await pg.wait_for_timeout(900)
    await dismiss(pg)
    return ctx, pg
async def dismiss(pg):
    for _ in range(3):
        if await pg.locator('.celebrate').count(): await pg.get_by_text('Круто').click(); await pg.wait_for_timeout(250)
async def expand(pg):
    while await pg.get_by_text('розгорнути').count():
        await pg.get_by_text('розгорнути').first.click(); await pg.wait_for_timeout(250)
def addays(k, n):
    d = datetime.date.fromisoformat(k) + datetime.timedelta(days=n); return d.isoformat()
async def hswipe(pg, loc, dx=-160, steps=10, wait=None):
    """горизонтальний свайп пальцем по елементу (CDP touch)"""
    cdp = await pg.context.new_cdp_session(pg)
    await loc.evaluate('e => e.scrollIntoView({ block: "center" })'); await pg.wait_for_timeout(100) if not wait else await wait(100)
    bx = await loc.bounding_box(); x0 = bx['x'] + bx['width'] * 0.7; y = bx['y'] + bx['height'] / 2
    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x0, 'y': y}]})
    for i in range(1, steps + 1):
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x0 + dx * i / steps, 'y': y}]})
        if wait: await wait(16)
    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    if wait: await wait(400)
async def open_settings(pg, name, wait):
    await hswipe(pg, pg.locator('.hrow-wrap').filter(has_text=name), wait=wait)
    await pg.locator('.hrow-wrap').filter(has_text=name).get_by_role('button', name='Налаштування справи').click(); await wait(500)
async def manual_time(pg, name, wait):
    await pg.locator('.hrow').filter(has_text=name).locator('.pill').click(); await wait(400)
    await pg.get_by_text('Ввести час вручну').click(); await wait(400)
async def case(code, title, fn):
    try: await fn()
    except Exception as e: rec(code, title, False, 'CRASH ' + str(e).splitlines()[0])

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

        # E-01 Онбординг
        async def e01():
            ctx, pg = await new(b, 'fresh')
            prim = await pg.locator('.btn.primary').first.inner_text()
            ok1 = prim.strip() == 'Почати з нуля' and await pg.get_by_text('Спробувати приклад').count() == 1 and await pg.get_by_text('Відновити з резервної копії').count() == 1 and await pg.get_by_text('мою рутину').count() == 0
            await pg.get_by_text('Спробувати приклад').click(); await pg.wait_for_timeout(500)
            st = await state(pg)
            rec('E-01', 'Перший запуск: головна — «Почати з нуля», приклад створює 4 загальні справи, є відновлення з копії (аудит №12)', ok1 and len(st['habits']) == 4 and any(h['name'] == 'Склянка води' for h in st['habits']), f"prim={prim} habits={len(st['habits'])}")
            await ctx.close()
        await case('E-01', 'Онбординг', e01)

        # E-02/03 Відмітки, значення, збереження
        async def e02():
            ctx, pg = await new(b, 'today')
            T = tkey()
            await pg.locator('.hrow').filter(has_text='Масаж Живота').locator('.check').click(); await pg.wait_for_timeout(400)
            await pg.reload(); await pg.wait_for_timeout(800); await dismiss(pg)
            st = await state(pg)
            rec('E-02', 'Відмітка справи зберігається після перезапуску', st['days'].get(T, {}).get('entries', {}).get('h1', {}).get('done'))
            await expand(pg)
            await manual_time(pg, 'Стояння на цвяхах', pg.wait_for_timeout)
            await pg.locator('.sheet input').first.fill('7'); await pg.get_by_text('Зберегти', exact=True).click(); await pg.wait_for_timeout(400)
            st = await state(pg); v = st['days'][T]['entries'].get('h2', {}).get('value')
            rec('E-03', 'Поле «хв»: 7 → 7:00', v == 420, v)
            await pg.locator('.hrow').filter(has_text='Прогулянка').locator('.pill').click(); await pg.wait_for_timeout(300)
            await pg.locator('.sheet input').first.fill('2,5'); await pg.get_by_text('Зберегти', exact=True).click(); await pg.wait_for_timeout(400)
            st = await state(pg); v = st['days'][T]['entries'].get('h8', {}).get('value')
            rec('E-03b', 'Кома в числі (2,5 км)', v == 2.5, v)
            await dismiss(pg)
            await pg.locator('.hrow').filter(has_text='Прогулянка').locator('.check').click(); await pg.wait_for_timeout(400)
            st = await state(pg)
            rec('E-03c', 'Зняття відмітки прибирає запис', not st['days'][T]['entries'].get('h8'), st['days'][T]['entries'].get('h8'))
            await ctx.close()
        await case('E-02', 'Відмітки', e02)

        # E-04 Таймер переживає перезапуск
        async def e04():
            ctx, pg = await new(b, 'today')
            await pg.locator('.hrow').filter(has_text='Холодний душ').locator('.pill').click(); await pg.wait_for_timeout(400)
            await pg.locator('.timer .big-btn').click(); await pg.wait_for_timeout(2200)
            await pg.reload(); await pg.wait_for_timeout(900); await dismiss(pg)
            await pg.locator('.hrow').filter(has_text='Холодний душ').locator('.pill').click(); await pg.wait_for_timeout(1200)
            txt = await pg.locator('.timer').inner_text()
            running = await pg.locator('.timer .big-btn.pause').count() == 1
            rec('E-04', 'Таймер продовжує йти після перезапуску застосунку', running and '00:00' not in txt.split('\n')[2:4], txt.replace('\n', ' ')[:60])
            await ctx.close()
        await case('E-04', 'Таймер', e04)

        # E-05 Межа дня 04:00
        async def e05():
            clk = datetime.datetime.fromisoformat('2026-12-02T02:30:00+02:00')
            ctx, pg = await new(b, 'today', clock=clk)
            head = await pg.locator('.page-head').inner_text()
            await pg.locator('.hrow').filter(has_text='Масаж Живота').locator('.check').click(); await pg.clock.run_for(500)
            st = await state(pg)
            rec('E-05', 'О 02:30 — ще вчорашній день; відмітка йде у вчора', '1 грудня' in head and st['days'].get('2026-12-01', {}).get('entries', {}).get('h1', {}).get('done'), head.split('\n')[0])
            await ctx.close()
        await case('E-05', 'Межа дня', e05)

        # E-06/07 Минулі дні
        async def e06():
            ctx, pg = await new(b, 'today')
            await pg.get_by_text('Відмітити вчора').click(); await pg.wait_for_timeout(400)
            await pg.locator('.mini .check').nth(0).click(); await pg.locator('.mini .check').nth(6).click()
            await pg.get_by_text('Зберегти день').click(); await pg.wait_for_timeout(500); await dismiss(pg)
            st = await state(pg); Y = (datetime.datetime.now() - datetime.timedelta(hours=4, days=1)).strftime('%Y-%m-%d')
            created = {h['id']: h['createdAt'] for h in st['habits']}
            rec('E-06', 'Відмітка вчора до створення справ: зберігається, відлік зсувається на вчора', len(st['days'].get(Y, {}).get('entries', {})) == 2 and created['h0'] == Y and created['h5'] == Y, f"h0={created['h0']}")
            await pg.locator('.tab').nth(3).click(); await pg.wait_for_timeout(400)
            fut = pg.locator('.cal .cal-cell.future').first
            dis = await fut.is_disabled() if await fut.count() else True
            if not await pg.locator('.cal .cal-cell.full').count():
                await pg.locator('.cal-head .icon-btn').first.click(); await pg.wait_for_timeout(300)
            await pg.locator('.cal .cal-cell.full').first.click(); await pg.wait_for_timeout(400)
            opened = await pg.locator('.screen-overlay').count() == 1
            rec('E-07', 'Календар: минулий день відкривається, майбутній неактивний', dis and opened)
            await ctx.close()
        await case('E-06', 'Минулі дні', e06)

        # E-08 Правила дня → банер
        async def e08():
            ctx, pg = await new(b, 'today')
            T = tkey()
            await pg.locator('.hrow').filter(has_text='Масаж Живота').locator('.check').click(); await pg.wait_for_timeout(300)
            await pg.locator('.hrow').filter(has_text='Спорт').locator('.check').click(); await pg.wait_for_timeout(300)
            await pg.locator('.hrow').filter(has_text='Медитація вечірня').locator('.check').click(); await pg.wait_for_timeout(500); await dismiss(pg)
            full1 = await pg.get_by_text('День зараховано').count() == 1
            await pg.locator('[aria-label="Налаштування"]').first.click(); await pg.wait_for_timeout(400)
            st0 = pg.locator('.screen-overlay .stepper').nth(1)
            await st0.locator('button').nth(1).click(); await pg.wait_for_timeout(200)  # вечірніх мінімум 2
            await pg.go_back(); await pg.wait_for_timeout(400)
            full2 = await pg.get_by_text('День зараховано').count() == 0
            rec('E-08', 'Зміна правил (вечірніх мін. 2) знімає «День зараховано»', full1 and full2)
            await ctx.close()
        await case('E-08', 'Правила', e08)

        # E-09 Пауза
        async def e09():
            ctx, pg = await new(b, 'today')
            await pg.locator('[aria-label="Налаштування"]').first.click(); await pg.wait_for_timeout(400)
            await pg.locator('.screen-overlay').get_by_text('Пауза').last.click(); await pg.wait_for_timeout(400)
            await pg.locator('.sheet button.btn').filter(has_text='Поставити паузу').click(); await pg.wait_for_timeout(400)
            await pg.go_back(); await pg.wait_for_timeout(300)
            if await pg.locator('.screen-overlay').count(): await pg.go_back(); await pg.wait_for_timeout(300)
            rec('E-09', 'Пауза з сьогодні → банер «Пауза» на «Сьогодні»', await pg.locator('.banner.pause').count() == 1)
            await ctx.close()
        await case('E-09', 'Пауза', e09)

        # E-10 Перетягування між групами (мишею)
        async def e10():
            ctx, pg = await new(b, 'today')
            await pg.set_viewport_size({'width': 384, 'height': 1600}); await pg.wait_for_timeout(300)
            hint0 = await pg.get_by_text('Утримуй справу, щоб перетягнути').count() == 1
            src = await pg.locator('.hrow').filter(has_text='Спорт').bounding_box()
            dst = await pg.locator('.hrow').filter(has_text='Асани').bounding_box()
            await pg.mouse.move(src['x'] + 150, src['y'] + 30); await pg.mouse.down()
            for i in range(1, 25):
                await pg.mouse.move(src['x'] + 150, src['y'] + 30 + (dst['y'] - src['y']) * i / 24); await pg.wait_for_timeout(16)
            await pg.mouse.up(); await pg.wait_for_timeout(600)
            await pg.reload(); await pg.wait_for_timeout(800)
            st = await state(pg); h = [x for x in st['habits'] if x['name'] == 'Спорт'][0]
            hint1 = await pg.get_by_text('Утримуй справу, щоб перетягнути').count() == 0  # після першого перетягування підказки немає (аудит №23)
            rec('E-10', 'Перетягування справи в іншу групу зберігається; підказка «Утримуй…» зникає після першого перетягування', h['routine'] == 'evening' and hint0 and hint1, [h['routine'], hint0, hint1])
            await ctx.close()
        await case('E-10', 'Перетягування', e10)

        # E-11 Не роблю: зрив, відміна, день у календарі
        async def e11():
            ctx, pg = await new(b, 'today', extra="const now=Date.now(); s.abstains=[{id:'a',name:'Тест',startAt:now-10*86400000,relapses:[],order:0}]")
            await pg.locator('.tab').nth(1).click(); await pg.wait_for_timeout(300)
            card = pg.locator('.card.abst').first
            await card.get_by_text('Зірвався').click(); await pg.wait_for_timeout(300); await pg.get_by_text('Так, зірвався').click(); await pg.wait_for_timeout(600)
            zero = (await card.locator('.big-num').inner_text()).strip() == '0'
            await card.get_by_text('Скасувати останній зрив').click(); await pg.wait_for_timeout(400)
            back10 = (await card.locator('.big-num').inner_text()).strip() == '10'
            rec('E-11', 'Зрив обнуляє серію; «Скасувати» повертає 10 днів', zero and back10)
            await card.click(); await pg.wait_for_timeout(400)
            n = await pg.locator('.cal button.cal-cell:not([disabled])').count()
            if n < 10:
                await pg.locator('.cal-head .icon-btn').first.click(); await pg.wait_for_timeout(300)
                n += await pg.locator('.cal button.cal-cell:not([disabled])').count()
            rec('E-11b', 'Календар звички: минулі дні клікабельні', n >= 10, n)
            await ctx.close()
        await case('E-11', 'Не роблю', e11)

        # E-12 Досягнення: зникають після зриву; немає повторного вітання після зняти/поставити
        async def e12():
            ctx, pg = await new(b, 'history')
            await pg.evaluate("localStorage.removeItem('ach-celebrated')")
            st = await state(pg); before = [k for k in st['achievements'] if k.startswith('abst:a1:')]
            await pg.locator('.tab').nth(1).click(); await pg.wait_for_timeout(300)
            await pg.locator('.card.abst').filter(has_text='Алкоголь').get_by_text('Зірвався').click(); await pg.wait_for_timeout(300)
            await pg.get_by_text('Так, зірвався').click(); await pg.wait_for_timeout(900)
            st = await state(pg); after = [k for k in st['achievements'] if k.startswith('abst:a1:')]
            rec('E-12', 'Зрив прибирає медалі «не роблю» (з 1-го дня заново)', len(before) > 3 and len(after) == 0, f'{len(before)}→{len(after)}')
            await pg.locator('.tab').nth(0).click(); await pg.wait_for_timeout(300); await expand(pg)
            row = pg.locator('.hrow').filter(has_text='Масаж Живота')
            await row.locator('.check').click(); await pg.wait_for_timeout(700)
            c1 = await pg.locator('.celebrate').count(); await dismiss(pg)
            await row.locator('.check').click(); await pg.wait_for_timeout(500)
            await row.locator('.check').click(); await pg.wait_for_timeout(700)
            c2 = await pg.locator('.celebrate').count()
            rec('E-12b', 'Зняв і знову поставив галочку — без повторного вітання', c2 == 0, f'first={c1} second={c2}')
            await ctx.close()
        await case('E-12', 'Досягнення', e12)

        # E-13 Теми
        async def e13():
            res = []
            for t, want in [('07:45', 'morning'), ('11:30', 'day'), ('14:00', 'noon'), ('16:00', 'evening'), ('22:00', 'night')]:
                ctx, pg = await new(b, 'today', clock=datetime.datetime.fromisoformat(f'2026-12-01T{t}:00+02:00'))
                res.append(await pg.evaluate('document.documentElement.dataset.theme') == want); await ctx.close()
            ctx, pg = await new(b, 'today', theme='noon', clock=datetime.datetime.fromisoformat('2026-12-01T22:00:00+02:00'))
            pinned = await pg.evaluate('document.documentElement.dataset.theme') == 'noon'; await ctx.close()
            rec('E-13', 'Тема за часом доби (5 режимів) + закріплення в налаштуваннях', all(res) and pinned, res)
        await case('E-13', 'Теми', e13)

        # E-14 Самопочуття і нотатки
        async def e14():
            ctx, pg = await new(b, 'today')
            await pg.locator('.mood-dot').nth(4).click(); await pg.get_by_text('+ нотатка').click()
            await pg.locator('.mood textarea').fill('Тест нотатки'); await pg.wait_for_timeout(400)
            col = await pg.locator('.mood-dot.on').evaluate('e => getComputedStyle(e).backgroundColor')
            tab_hidden = await pg.locator('.tabbar').is_hidden()
            await pg.get_by_text('Готово').click(); await pg.wait_for_timeout(300)
            await pg.locator('.tab').nth(3).click(); await pg.locator('.seg button').nth(2).click(); await pg.wait_for_timeout(400)
            shown = await pg.get_by_text('Тест нотатки').count() == 1
            rec('E-14', 'Оцінка 5 зелена; нотатка видна в Статистика → Самопочуття', shown and col.replace(' ', '') in ('rgb(61,220,132)',), col)
            rec('E-14b', 'Поки відкрита клавіатура, нижнє меню сховане (не лізе над клавіатурою)', tab_hidden)
            await ctx.close()
        await case('E-14', 'Самопочуття', e14)

        # E-15 Назад на Android
        async def e15():
            ctx, pg = await new(b, 'today')
            await pg.locator('[aria-label="Налаштування"]').first.click(); await pg.wait_for_timeout(300)
            await pg.locator('.screen-overlay').get_by_text('Асани').first.click(); await pg.wait_for_timeout(300)
            n2 = await pg.locator('.screen-overlay').count()
            await pg.go_back(); await pg.wait_for_timeout(300); n1 = await pg.locator('.screen-overlay').count()
            await pg.go_back(); await pg.wait_for_timeout(300); n0 = await pg.locator('.screen-overlay').count()
            rec('E-15', '«Назад» закриває екрани по одному і не виходить із застосунку', (n2, n1, n0) == (2, 1, 0) and 'localhost' in pg.url, (n2, n1, n0))
            await ctx.close()
        await case('E-15', 'Назад', e15)

        # E-16 Редагування і архів справи
        async def e16():
            ctx, pg = await new(b, 'history')
            await pg.locator('[aria-label="Налаштування"]').first.click(); await pg.wait_for_timeout(300)
            await pg.locator('.screen-overlay').get_by_text('Асани').first.click(); await pg.wait_for_timeout(300)
            await pg.locator('.screen-overlay').last.locator('input').first.fill('Асани ранкові')
            await pg.locator('.screen-overlay').last.get_by_text('Зберегти').last.click(); await pg.wait_for_timeout(400)
            renamed = await pg.locator('.screen-overlay').get_by_text('Асани ранкові').count() >= 1
            await pg.locator('.screen-overlay').get_by_text('Асани ранкові').first.click(); await pg.wait_for_timeout(300)
            await pg.get_by_text('Архівувати справу').click(); await pg.wait_for_timeout(400)
            st = await state(pg); h = [x for x in st['habits'] if x['id'] == 'h9'][0]
            kept = sum(1 for d in st['days'].values() if d['entries'].get('h9', {}).get('done'))
            await pg.go_back(); await pg.wait_for_timeout(300)
            gone = await pg.locator('.hrow').filter(has_text='Асани ранкові').count() == 0
            rec('E-16', 'Перейменування й архів: справа зникає, історія відміток лишається', renamed and h.get('archived') and kept > 10 and gone, f'kept={kept}')
            await ctx.close()
        await case('E-16', 'Редагування справи', e16)

        # E-17 Офлайн
        async def e17():
            ctx, pg = await new(b, 'today')
            await pg.wait_for_timeout(1500); await pg.reload(); await pg.wait_for_timeout(1500)
            await ctx.set_offline(True); await pg.reload(); await pg.wait_for_timeout(1500)
            ok = await pg.locator('.hrow').count() >= 5
            rec('E-17', 'Працює без інтернету (service worker)', ok, await pg.locator('.hrow').count())
            await ctx.close()
        await case('E-17', 'Офлайн', e17)

        # E-18 Список не стрибає, коли день стає повним
        async def e18():
            res = []
            for t in ['15:00', '19:30']:
                ctx, pg = await new(b, 'today', clock=datetime.datetime.fromisoformat(f'2026-12-01T{t}:00+02:00'))
                await expand(pg)
                await pg.locator('.hrow').filter(has_text='Масаж Живота').locator('.check').click(); await pg.clock.run_for(400)
                row = pg.locator('.hrow').filter(has_text='Медитація вечірня')
                await row.scroll_into_view_if_needed()
                y0 = (await row.bounding_box())['y'] + await pg.evaluate('scrollY')
                await pg.locator('.hrow').filter(has_text='Медитація вечірня').locator('.check').click(); await pg.clock.run_for(600)
                await dismiss(pg)
                y1 = (await row.bounding_box())['y'] + await pg.evaluate('scrollY')
                full = await pg.get_by_text('День зараховано').count() >= 1
                res.append((t, round(y1 - y0), full)); await ctx.close()
            rec('E-18', 'Коли день стає повним, список під пальцем не зсувається (день і вечір)', all(abs(d) <= 1 and f for _, d, f in res), res)
        await case('E-18', 'Без стрибків', e18)

        # E-19 Пріоритетні: обираються в правилах; мінімум рутини набирається спершу з них
        async def e19():
            ctx, pg = await new(b, 'today', clock=datetime.datetime.fromisoformat('2026-12-01T19:30:00+02:00'))
            T = '2026-12-01'
            await expand(pg)
            async def rules_do(fn):
                await pg.locator('.page-head .icon-btn').first.click(); await pg.clock.run_for(500)
                r = await fn(pg.locator('.rule-block').first); await pg.go_back(); await pg.clock.run_for(500); return r
            async def chip(name):
                async def f(rb):
                    await rb.locator('.rule-chip', has_text=name).click(); await pg.clock.run_for(200)
                return await rules_do(f)
            ok0 = await pg.locator('.hrow.mand').count() == 0
            await chip('Масаж Живота')
            st = await state(pg)
            ok1 = st.get('mandatoryLog') == [{'from': T, 'habitId': 'h1', 'on': True}]
            ok2 = await pg.locator('.hrow.mand').count() == 1 and await pg.locator('.hrow.mand').filter(has_text='Масаж Живота').count() == 1 and 'inset' in await pg.locator('.hrow.mand').evaluate('e => getComputedStyle(e).boxShadow')
            nudge = await pg.locator('.banner.evening').inner_text() if await pg.locator('.banner.evening').count() else ''
            ok3 = '«Масаж Живота»' in nudge and 'вечірн' in nudge and 'ранков' not in nudge
            # мінімум 1 + пріоритетна «Масаж»: інша ранкова справа її не замінює
            await pg.locator('.hrow').filter(has_text='Кіртан вечірній').locator('.check').click(); await pg.clock.run_for(300)
            await pg.locator('.hrow').filter(has_text='Холодний душ').locator('.check').click(); await pg.clock.run_for(400); await dismiss(pg)
            ok4 = await pg.get_by_text('День зараховано').count() == 0
            await pg.locator('.hrow').filter(has_text='Масаж Живота').locator('.check').click(); await pg.clock.run_for(600); await dismiss(pg)
            ok5 = await pg.get_by_text('День зараховано').count() >= 1
            # друга пріоритетна при мінімумі 1 — досить однієї з двох
            await chip('Спорт')
            ok6 = await pg.locator('.hrow.mand').count() == 2
            ok7 = await pg.get_by_text('День зараховано').count() >= 1
            # мінімум 2 → пріоритетні першими: потрібні обидві
            async def plus(rb):
                await rb.locator('.stepper').get_by_role('button', name='Більше').click(); await pg.clock.run_for(200)
                return await rb.locator('.rule-sum').inner_text()
            summ = await rules_do(plus)
            ok8 = 'Масаж Живота і Спорт' in summ
            badge = (await pg.locator('.section-head, .collapsed').filter(has_text='Ранок').locator('.badge').inner_text()).replace('\xa0', ' ')
            ok9 = await pg.get_by_text('День зараховано').count() == 0 and badge == '1 з 2'  # пріоритетні — першими: зараховано лише одну
            # у формі справи перемикача пріоритету більше немає
            await hswipe(pg, pg.locator('.hrow-wrap').filter(has_text='Спорт'), wait=pg.clock.run_for)
            await pg.locator('.hrow-wrap').filter(has_text='Спорт').get_by_role('button', name='Налаштування справи').click(); await pg.clock.run_for(500)
            ok10 = await pg.get_by_text('Пріоритетна справа').count() == 0
            rec('E-19', 'Пріоритетні: обираються в правилах, обведені, банер називає їх; мінімум 1 з двома — будь-яка одна, мінімум 2 — обидві; інша справа не замінює; підсумок «Для вогника»',
                all([ok0, ok1, ok2, ok3, ok4, ok5, ok6, ok7, ok8, ok9, ok10]), [ok0, ok1, ok2, ok3, ok4, ok5, ok6, ok7, ok8, summ, ok9, ok10, nudge])
            await ctx.close()
        await case('E-19', 'Пріоритетні справи', e19)

        # E-20 Календар справи: відкривається, стани днів збігаються з даними, тап по дню відмічає
        async def e20():
            ctx, pg = await new(b, 'history', clock=datetime.datetime.fromisoformat('2026-12-01T12:00:00+02:00'))
            await expand(pg)
            await pg.locator('.hrow').filter(has_text='Масаж Живота').locator('.hrow-body').click(); await pg.clock.run_for(500)
            ok1 = await pg.locator('.topbar-title').inner_text() == 'Масаж Живота' and await pg.locator('.sheet').count() == 0
            await pg.get_by_role('button', name='Попередній місяць').click(); await pg.clock.run_for(300)
            st = await state(pg)
            cells = await pg.locator('.hc-cell').evaluate_all('es => es.map(e => [e.dataset.key, e.className])')
            mism = [(k, c) for k, c in cells if (' done' in c) != bool(st['days'].get(k, {}).get('entries', {}).get('h1', {}).get('done'))]
            ok2 = len(cells) == 30 and not mism
            miss = next(k for k, c in cells if 'missed' in c)
            await pg.locator(f'.hc-cell[data-key="{miss}"]').click(); await pg.clock.run_for(400)
            await pg.get_by_role('button', name='Відмітити ✓').click(); await pg.clock.run_for(500)
            st = await state(pg)
            ok3 = st['days'][miss]['entries']['h1']['done'] and 'done' in await pg.locator(f'.hc-cell[data-key="{miss}"]').get_attribute('class')
            await pg.go_back(); await pg.clock.run_for(500)
            ok4 = await pg.locator('.screen-overlay').count() == 0 and await pg.locator('.sheet').count() == 0
            rec('E-20', 'Календар справи: відкривається тапом по назві справи, дні збігаються з даними, тап по пропуску відмічає, «Назад» повертає на «Сьогодні»',
                all([ok1, ok2, ok3, ok4]), [ok1, ok2, mism[:3], ok3, ok4])
            await ctx.close()
        await case('E-20', 'Календар справи', e20)

        # E-21 Статистика: коротко, рік, усі справи (перемикач періоду), тап → календар
        async def e21():
            ctx, pg = await new(b, 'history', clock=datetime.datetime.fromisoformat('2026-12-01T12:00:00+02:00'))
            await pg.get_by_role('button', name='Статистика').click(); await pg.clock.run_for(500)
            g = await pg.locator('.glance').inner_text()
            ok1 = 'у стріку' in g and 'під загрозою' in g
            y = await pg.locator('.card.year').inner_text()
            collapsed = await pg.locator('.yh').count() == 0
            await pg.locator('.year-more').click(); await pg.wait_for_timeout(200)
            y = await pg.locator('.card.year').inner_text()
            ok2 = collapsed and 'Твій 2026' in y and await pg.locator('.yh').count() == 12 and 'NaN' not in y and 'undefined' not in y
            vals = []
            for per in ['Сьогодні', '30 днів', '7 днів']:
                await pg.locator('.seg-item', has_text=per).last.click(); await pg.clock.run_for(200)
                t = await pg.locator('.all-pct b').inner_text(); vals.append(t)
            import re
            ok3 = all(v == '—' or (re.fullmatch(r'\d{1,3}%', v) and 0 <= int(v[:-1]) <= 100) for v in vals)
            ok4 = await pg.locator('.ah-row').count() == 11
            await pg.locator('.ah-row').filter(has_text='Прогулянка').click(); await pg.clock.run_for(500)
            ok5 = await pg.locator('.topbar-title').inner_text() == 'Прогулянка' and await pg.get_by_text('Значення · 14 днів').count() == 1
            rec('E-21', 'Статистика: «коротко», «Твій 2026» згорнутий, «Детальніше» — 12 місяців без NaN, відсоток за 1/7/30 днів, 11 справ, тап відкриває календар зі значеннями',
                all([ok1, ok2, ok3, ok4, ok5]), [ok1, ok2, vals, ok4, ok5])
            await ctx.close()
        await case('E-21', 'Статистика', e21)

        # E-22 Нова справа: форма з днями тижня і датою початку
        async def e22():
            ctx, pg = await new(b, 'today', clock=datetime.datetime.fromisoformat('2026-12-01T12:00:00+02:00'))
            await pg.locator('.dashed').click(); await pg.clock.run_for(400)
            await pg.locator('.hf-save').click(); await pg.clock.run_for(300)  # без назви — підказка біля поля, справа не створюється
            ok0 = await pg.get_by_text('Введи назву справи').count() == 1 and len((await state(pg))['habits']) == 11
            await pg.locator('.hf-name').fill('Тестова справа')
            await pg.locator('.hf-day', has_text='Сб').click(); await pg.locator('.hf-day', has_text='Нд').click()
            ok1 = await pg.get_by_text('Пн, Вт, Ср, Чт, Пт · 5 днів на тиждень').count() == 1
            await pg.locator('.hf-date').fill('2026-12-03')
            await pg.locator('.hf-save').click(); await pg.clock.run_for(500)
            st = await state(pg)
            h = next((x for x in st['habits'] if x['name'] == 'Тестова справа'), None)
            ok2 = h and h['schedule'] == {'type': 'weekdays', 'days': [0, 1, 2, 3, 4]} and h['createdAt'] == '2026-12-03'
            await expand(pg)
            ok3 = await pg.locator('.hrow').filter(has_text='Тестова справа').count() == 0  # зʼявиться 3 грудня
            # «N разів на тиждень» і повернення до днів
            await pg.locator('.dashed').click(); await pg.clock.run_for(400)
            await pg.get_by_text('Або N разів на тиждень').click()
            ok4 = await pg.locator('.stepper').count() == 1 and await pg.get_by_text('3 рази на тиждень').count() == 1
            await pg.get_by_text('Обрати конкретні дні').click()
            ok5 = await pg.locator('.hf-day.on').count() == 7 and await pg.get_by_text('Щодня', exact=True).count() == 1
            rec('E-22', 'Нова справа: без назви — підказка «Введи назву справи» біля поля; дні тижня кружечками; дата початку в майбутньому — справа ще не показується; «N разів на тиждень»',
                all([ok0, ok1, ok2, ok3, ok4, ok5]), [ok0, ok1, h and (h['schedule'], h['createdAt']), ok3, ok4, ok5])
            await ctx.close()
        await case('E-22', 'Форма справи', e22)

        # E-23 Кнопка «Додати справу» читабельна: контраст тексту з фоном ≥ 4.5 у всіх темах
        async def e23():
            res = {}
            for th in ['morning', 'day', 'noon', 'evening', 'night', 'dark']:
                ctx, pg = await new(b, 'today', theme=th)
                c = await pg.locator('.dashed').evaluate("""e => { const s = getComputedStyle(e); return [s.color, s.backgroundColor] }""")
                res[th] = c; await ctx.close()
            def lum(c):
                import re
                v = [float(x) for x in re.findall(r'[\d.]+', c)][:4]
                rgb = [x / 255 for x in v[:3]]; rgb = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in rgb]
                return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2], (v[3] if len(v) > 3 else 1)
            ratios = {}
            for th, (fg, bg) in res.items():
                (lf, _), (lb, a) = lum(fg), lum(bg)
                ratios[th] = round((max(lf, lb) + .05) / (min(lf, lb) + .05), 1) if a > .6 else 'прозорий'
            rec('E-23', 'Кнопка «Додати справу» читабельна в усіх 6 темах (контраст ≥ 4.5)', all(isinstance(r, float) and r >= 4.5 for r in ratios.values()), ratios)
        await case('E-23', 'Контраст кнопки', e23)

        # E-24 Другорядні кнопки читаються: «Скасувати»/«Скинути»/«Зберегти» (неактивна)/«Архівувати справу» — контраст ≥ 4.5 у всіх темах
        async def e24():
            import re
            def parse(c):
                v = [float(x) for x in re.findall(r'[\d.]+', c.replace('srgb', ''))]
                if c.startswith('color('): v = [x * 255 for x in v[:3]] + v[3:]
                return v[:3], (v[3] if len(v) > 3 else 1.0)
            def lum(rgb):
                x = [c / 255 for c in rgb]; x = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in x]
                return 0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2]
            def contrast(fg, bg):
                (f, fa), (bb, ba) = parse(fg), parse(bg)
                worst = 99
                for under in ([255, 255, 255], [0, 0, 0]):  # фон кнопки поверх найсвітлішого і найтемнішого можливого фону
                    b2 = [bb[i] * ba + under[i] * (1 - ba) for i in range(3)]
                    f2 = [f[i] * fa + b2[i] * (1 - fa) for i in range(3)]
                    l1, l2 = lum(f2), lum(b2); worst = min(worst, (max(l1, l2) + .05) / (min(l1, l2) + .05))
                return round(worst, 1)
            css = "e => { const s = getComputedStyle(e); return [s.color, s.backgroundColor, s.opacity] }"
            res = {}
            for th in ['morning', 'day', 'noon', 'evening', 'night', 'dark']:
                ctx, pg = await new(b, 'today', theme=th)
                await expand(pg)
                out = {}
                await pg.locator('.hrow').filter(has_text='Лежання на голках').locator('.pill').click(); await pg.wait_for_timeout(500)
                for name in ['Скинути', 'Зберегти']:
                    c = await pg.locator('.timer .btn', has_text=name).evaluate(css); out[name] = contrast(c[0], c[1]) if c[2] == '1' else 'opacity ' + c[2]
                await pg.go_back(); await pg.wait_for_timeout(400)
                await open_settings(pg, 'Масаж Живота', pg.wait_for_timeout)
                c = await pg.locator('.btn', has_text='Архівувати справу').evaluate(css); out['Архівувати'] = contrast(c[0], c[1])
                await pg.locator('.hf-name').fill('')
                c = await pg.locator('.hf-save').evaluate(css); out['Зберегти (неакт.)'] = contrast(c[0], c[1])
                res[th] = out; await ctx.close()
            ok = all(isinstance(v, float) and v >= 4.5 for o in res.values() for v in o.values())
            rec('E-24', 'Другорядні й неактивні кнопки читаються в усіх 6 темах (контраст ≥ 4.5, без прозорості)', ok, res)
            print('E-24', res)
        await case('E-24', 'Контраст кнопок', e24)

        # E-25 Шторка справи не відкриває клавіатуру сама
        async def e25():
            ctx, pg = await new(b, 'today')
            await expand(pg)
            res = {}
            await pg.locator('.hrow').filter(has_text='Прогулянка').locator('.pill').click(); await pg.wait_for_timeout(500)
            res['Прогулянка'] = await pg.evaluate("document.activeElement && document.activeElement.tagName")
            await pg.go_back(); await pg.wait_for_timeout(400)
            await manual_time(pg, 'Холодний душ', pg.wait_for_timeout)
            res['Холодний душ'] = await pg.evaluate("document.activeElement && document.activeElement.tagName")
            ok_sheet = await pg.locator('.sheet input').count() == 2  # хв і с
            await pg.go_back(); await pg.wait_for_timeout(400)
            rec('E-25', 'Шторка справи (число; час — через «Ввести час вручну» з таймера) відкривається без клавіатури', all(v != 'INPUT' for v in res.values()) and ok_sheet, res)
            await ctx.close()
        await case('E-25', 'Без автоклавіатури', e25)

        # E-26 Справа: тап по назві — сторінка справи; свайп уліво — дві кнопки-значки без підписів
        async def e26():
            ctx, pg = await new(b, 'today')
            await expand(pg)
            w = pg.locator('.hrow-wrap').filter(has_text='Масаж Живота')
            await w.locator('.hrow-body').click(); await pg.wait_for_timeout(500)
            ok1 = await pg.locator('.topbar-title').inner_text() == 'Масаж Живота'
            await pg.go_back(); await pg.wait_for_timeout(400)
            await hswipe(pg, w, wait=pg.wait_for_timeout)
            acts = w.locator('.hrow-act')
            vis = await acts.evaluate_all('es => es.map(e => [getComputedStyle(e.parentElement).opacity, e.innerText.trim(), e.getAttribute("aria-label"), e.getBoundingClientRect().width])')
            ok2 = len(vis) == 1 and vis[0][2] == 'Налаштування справи' and all(v[0] == '1' and v[1] == '' and v[3] >= 48 for v in vis)
            await acts.nth(0).click(); await pg.wait_for_timeout(500)
            ok3 = await pg.locator('.hf-name').input_value() == 'Масаж Живота'
            await pg.go_back(); await pg.wait_for_timeout(400)
            ok4 = await w.locator('.hrow').evaluate('e => getComputedStyle(e).transform') in ('none', 'matrix(1, 0, 0, 1, 0, 0)')
            # відкритий рядок закривається, коли свайпнеш інший; короткий рух — не свайп
            await hswipe(pg, w, wait=pg.wait_for_timeout)
            w2 = pg.locator('.hrow-wrap').filter(has_text='Спорт')
            await hswipe(pg, w2, wait=pg.wait_for_timeout)
            t1 = await w.locator('.hrow').evaluate('e => getComputedStyle(e).transform')
            t2 = await w2.locator('.hrow').evaluate('e => getComputedStyle(e).transform')
            ok5 = t1 in ('none', 'matrix(1, 0, 0, 1, 0, 0)') and t2 not in ('none', 'matrix(1, 0, 0, 1, 0, 0)')
            await hswipe(pg, w2, dx=200, wait=pg.wait_for_timeout)  # свайп назад закриває
            ok6 = await w2.locator('.hrow').evaluate('e => getComputedStyle(e).transform') in ('none', 'matrix(1, 0, 0, 1, 0, 0)') and await pg.locator('.screen-overlay').count() == 0
            rec('E-26', 'Тап по назві — сторінка справи з календарем; свайп уліво — лише налаштування (великий значок без підпису); відкритий лише один рядок; свайп назад закриває',
                all([ok1, ok2, ok3, ok4, ok5, ok6]), [ok1, vis, ok3, ok4, t1, t2, ok6])
            await ctx.close()
        await case('E-26', 'Свайп по справі', e26)

        # E-27 Без скорочень у підписах: «рек.», «дн.», «тиж.», «міс.», «Сер.», «обовʼязк.», «хв» окремо
        async def e27():
            import re
            bad = re.compile(r'(\bрек\.|\bдн\.?(?=\s|$)|\bтиж\.?(?=\s|$)|\bміс\.|\bСер\.|обовʼязк\.|▶ хв|\bхв:сек|\bНапр\.|\bнапр\.|/тиж)')
            found = []
            ctx, pg = await new(b, 'history', theme='night')
            await expand(pg)
            async def scan(where):
                t = await pg.evaluate("document.body.innerText + ' ' + [...document.querySelectorAll('input')].map(i => i.placeholder).join(' ')")
                for m in bad.finditer(t): found.append((where, t[max(0, m.start() - 20):m.end() + 10].replace('\n', ' ')))
            await scan('Сьогодні')
            for tab in ['Звички', 'Досягнення', 'Статистика']:
                await pg.locator('.tab', has_text=tab).click(); await pg.wait_for_timeout(500); await dismiss(pg); await scan(tab)
            for seg in ['Звички', 'Самопочуття']:
                await pg.locator('.seg-item', has_text=seg).click(); await pg.wait_for_timeout(300); await scan('Статистика/' + seg)
            await pg.locator('.seg-item', has_text='Рутина').click(); await pg.wait_for_timeout(300)
            await pg.locator('.ah-row').first.click(); await pg.wait_for_timeout(400); await scan('Сторінка справи')
            await pg.go_back(); await pg.wait_for_timeout(300)
            await pg.locator('.tab', has_text='Звички').click(); await pg.wait_for_timeout(300)
            await pg.locator('.card.abst').first.click(); await pg.wait_for_timeout(500); await scan('Не роблю/деталі')
            await pg.go_back(); await pg.wait_for_timeout(300)
            await pg.locator('.tab', has_text='Рутина').click(); await pg.wait_for_timeout(300)
            await pg.locator('.page-head .icon-btn').first.click(); await pg.wait_for_timeout(500); await scan('Налаштування')
            await pg.go_back(); await pg.wait_for_timeout(300)
            await pg.locator('.dashed').click(); await pg.wait_for_timeout(400); await scan('Нова справа')
            await pg.get_by_role('button', name='Час').click(); await pg.wait_for_timeout(200); await scan('Нова справа/час')
            await ctx.close()
            rec('E-27', 'Ніде немає скорочених підписів (рек., дн., тиж., міс., Сер., обовʼязк., «▶ хв», хв:сек, Напр.)', not found, found[:6])
        await case('E-27', 'Без скорочень', e27)

        # E-28 Збої сховища: не показуємо «перший запуск» і не пишемо поверх; помилка збереження видна; новіша запасна копія не губиться
        async def e28():
            FAIL = """(() => { const f = JSON.parse(sessionStorage.getItem('__fail') || '{}'); window.__fail = f;
              const o = indexedDB.open.bind(indexedDB); indexedDB.open = (...a) => { if (window.__fail.open) throw new Error('blocked'); return o(...a) };
              const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (...a) { if (window.__fail.put) throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, a) };
              const si = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (window.__fail.ls && k !== '__fail') throw new DOMException('full', 'QuotaExceededError'); return si.call(this, k, v) } })()"""
            setf = lambda pg, f: pg.evaluate(f"(f) => {{ window.__fail = f; sessionStorage.setItem('__fail', JSON.stringify(f)) }}", f)
            ctx, pg = await new(b, 'today')
            await pg.add_init_script(FAIL)
            await pg.reload(); await pg.wait_for_timeout(800)
            n0 = await pg.locator('.hrow').count()
            # а) читання не вдалося, запасної копії немає → екран помилки, не «перший запуск», нічого не записано
            await setf(pg, {'open': True}); await pg.reload(); await pg.wait_for_timeout(800)
            ok1 = await pg.get_by_text('Не вдалося відкрити твої дані').count() == 1 and await pg.get_by_text('Почати з нуля').count() == 0
            ok2 = await pg.evaluate("localStorage.getItem('routine-tracker-state-v1')") is None
            await setf(pg, {}); await pg.get_by_role('button', name='Спробувати ще').click(); await pg.wait_for_timeout(800)
            await expand(pg)
            ok3 = await pg.locator('.hrow').count() == n0 and n0 > 0
            # б) запис не вдався нікуди → червона смужка; повтор після відновлення — смужка зникає, дані на місці
            await setf(pg, {'put': True, 'ls': True})
            await pg.locator('.hrow').filter(has_text='Масаж Живота').locator('.check').click(); await pg.wait_for_timeout(600)
            ok4 = await pg.locator('.save-error').count() == 1
            await setf(pg, {}); await pg.locator('.save-error button').click(); await pg.wait_for_timeout(600)
            st = await state(pg)
            ok5 = await pg.locator('.save-error').count() == 0 and st['days'][tkey()]['entries'].get('h1', {}).get('done')
            # в) IndexedDB не прийняв запис, localStorage прийняв → після перезапуску береться новіша (запасна) версія, смужки немає
            await setf(pg, {'put': True})
            await pg.locator('.hrow').filter(has_text='Спорт').locator('.check').click(); await pg.wait_for_timeout(600)
            ok6 = await pg.locator('.save-error').count() == 0 and await pg.evaluate("localStorage.getItem('routine-tracker-state-v1') !== null")
            await setf(pg, {}); await pg.reload(); await pg.wait_for_timeout(900); await dismiss(pg); await expand(pg)
            ok7 = await pg.locator('.hrow').filter(has_text='Спорт').locator('.check.done').count() == 1
            await pg.wait_for_timeout(500)
            ok8 = await pg.evaluate("localStorage.getItem('routine-tracker-state-v1') === null")  # після вдалого запису запасна копія прибрана
            rec('E-28', 'Збої сховища: при помилці читання — екран «Не вдалося відкрити» без запису поверх і з повтором; помилка запису — червона смужка з повтором; новіша запасна копія не губиться',
                all([ok1, ok2, ok3, ok4, ok5, ok6, ok7, ok8]), [ok1, ok2, ok3, ok4, ok5, ok6, ok7, ok8])
            await ctx.close()
        await case('E-28', 'Збої сховища', e28)

        # E-29 Нагадування: банер з'являється в час із налаштувань; вимкнене — банера немає (аудит №2)
        async def e29():
            res = {}
            async def at(t, extra=''):
                ctx, pg = await new(b, 'today', clock=datetime.datetime.fromisoformat(f'2026-12-01T{t}:00+02:00'), extra=extra)
                return ctx, pg
            ctx, pg = await at('08:30'); res['08:30 до ранку'] = await pg.locator('.banner.evening').count() == 0; await ctx.close()
            ctx, pg = await at('09:10')
            res['09:10 ранок'] = await pg.get_by_text('Сьогодні ще нічого не відмічено').count() == 1
            await expand(pg); await pg.locator('.hrow').filter(has_text='Масаж Живота').locator('.check').click(); await pg.clock.run_for(400)
            res['після відмітки банер лишається на місці'] = await pg.get_by_text('День ще не зараховано').count() == 1
            await ctx.close()
            ctx, pg = await at('10:00', "s.settings.remindMorning.on = false"); res['ранок вимкнено'] = await pg.locator('.banner.evening').count() == 0; await ctx.close()
            ctx, pg = await at('21:10', "s.settings.remindMorning.on = false"); res['21:10 вечір'] = await pg.locator('.banner.evening').count() == 1; await ctx.close()
            ctx, pg = await at('21:10', "s.settings.remindMorning.on = false; s.settings.remindEvening.on = false"); res['обидва вимкнено'] = await pg.locator('.banner.evening').count() == 0
            await pg.locator('.page-head .icon-btn').first.click(); await pg.clock.run_for(400)
            res['без примітки про push'] = await pg.get_by_text('Push-сповіщення').count() == 0
            await ctx.close()
            rec('E-29', 'Нагадування: ранковий і вечірній банер з часу з налаштувань; вимкнений — без банера; службової примітки немає', all(res.values()), res)
        await case('E-29', 'Нагадування за часом', e29)

        # E-30 Відмітка: зона натискання 48×48 (аудит №3)
        async def e30():
            ctx, pg = await new(b, 'today')
            await expand(pg)
            chk = pg.locator('.hrow').filter(has_text='Масаж Живота').locator('.check')
            await chk.scroll_into_view_if_needed()
            bx = await chk.bounding_box(); cx, cy = bx['x'] + bx['width'] / 2, bx['y'] + bx['height'] / 2
            hits = await pg.evaluate("([x, y]) => [[-23,0],[23,0],[0,-23],[0,23],[-16,-16],[16,16]].map(([dx, dy]) => !!document.elementFromPoint(x + dx, y + dy)?.closest('.check'))", [cx, cy])
            await pg.mouse.click(cx + 21, cy); await pg.wait_for_timeout(400)
            st = await state(pg)
            ok = all(hits) and st['days'].get(tkey(), {}).get('entries', {}).get('h1', {}).get('done')
            rec('E-30', 'Кружечок відмітки: зона натискання 48×48 (влучання за 23 px від центру зараховується)', ok, hits)
            await ctx.close()
        await case('E-30', 'Зона відмітки', e30)

        # E-31 Час двома полями «хв» і «с», цифрова клавіатура, помилка біля поля (аудит №5)
        async def e31():
            ctx, pg = await new(b, 'today')
            T = tkey(); await expand(pg); res = {}
            await manual_time(pg, 'Стояння на цвяхах', pg.wait_for_timeout)
            mins, secs = pg.get_by_label('Час: хвилини'), pg.get_by_label('Час: секунди')
            res['цифрова клавіатура'] = await mins.get_attribute('inputmode') == 'numeric' and await secs.get_attribute('inputmode') == 'numeric'
            await secs.fill('75'); await pg.wait_for_timeout(100)
            await pg.get_by_role('button', name='Зберегти', exact=True).click(); await pg.wait_for_timeout(200)
            res['секунди > 59 — помилка біля поля, не зберігається'] = await pg.get_by_text('Секунди — від 0 до 59').count() == 1 and await pg.locator('.sheet').count() == 1 and not (await state(pg))['days'].get(T, {}).get('entries', {}).get('h2')
            await pg.get_by_role('button', name='5 хвилин', exact=True).click(); await pg.wait_for_timeout(100)
            res['чип 5 хвилин → 5 / пусто'] = await mins.input_value() == '5' and await secs.input_value() == ''
            await mins.fill('7'); await secs.fill('30'); await pg.get_by_role('button', name='Зберегти', exact=True).click(); await pg.wait_for_timeout(400)
            st = await state(pg); res['7 хв 30 с = 450 с'] = st['days'][T]['entries']['h2'].get('value') == 450
            # ціль у формі справи
            await hswipe(pg, pg.locator('.hrow-wrap').filter(has_text='Холодний душ'), wait=pg.wait_for_timeout)
            await pg.locator('.hrow-wrap').filter(has_text='Холодний душ').get_by_role('button', name='Налаштування справи').click(); await pg.wait_for_timeout(400)
            await pg.get_by_text('Додати ціль').click()
            await pg.get_by_label('Ціль на день: хвилини').fill('3'); await pg.get_by_label('Ціль на день: секунди').fill('5')
            await pg.locator('.hf-save').click(); await pg.wait_for_timeout(400)
            st = await state(pg); res['ціль 3:05 = 185 с'] = next(h for h in st['habits'] if h['name'] == 'Холодний душ').get('goal') == 185
            # редагування дня
            await pg.get_by_role('button', name='Відмітити вчора').click(); await pg.wait_for_timeout(400)
            await pg.get_by_label('Медитація ранкова: хвилини').fill('12'); await pg.get_by_text('Зберегти день').click(); await pg.wait_for_timeout(400)
            st = await state(pg); y = sorted(st['days'])[-2] if len(st['days']) > 1 else None
            res['редагування дня 12 хв'] = any(d['entries'].get('h5', {}).get('value') == 720 for k, d in st['days'].items() if k != T)
            rec('E-31', 'Час: поля «хв» і «с» з цифровою клавіатурою; секунди > 59 — помилка біля поля; працює в шторці, формі й редагуванні дня', all(res.values()), res)
            await ctx.close()
        await case('E-31', 'Час двома полями', e31)

        # E-32 Контраст світлих тем: текст ≥ 4.5:1 (великий ≥ 3:1) у ключових місцях (аудит №4)
        async def e32():
            JS = """() => { const parse = c => { let v = (c.match(/[\\d.]+/g) || []).map(Number); if (c.startsWith('color(')) v = [v[0]*255, v[1]*255, v[2]*255, v[3] ?? 1]; return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 } }
              const lum = c => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b) }
              const over = (t, u) => ({ r: t.r * t.a + u.r * (1 - t.a), g: t.g * t.a + u.g * (1 - t.a), b: t.b * t.a + u.b * (1 - t.a), a: 1 })
              const bg = e => { const L = []; for (let p = e; p; p = p.parentElement) { const c = parse(getComputedStyle(p).backgroundColor); if (c.a > 0) { L.push(c); if (c.a >= .99) break } }
                const h = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); const n = parseInt(h.slice(1), 16); let b = { r: n >> 16 & 255, g: n >> 8 & 255, b: n & 255, a: 1 }
                for (let i = L.length - 1; i >= 0; i--) b = over(L[i], b); return b }
              const out = {}; for (const [name, sel] of Object.entries({ 'Відмітити вчора': '.page-head .link', 'Плашка рутини': '.section-head .badge.done', 'Плашка (не почато)': '.badge.none', 'Ранок 1/1': '.part.ok-m', 'Додати справу': '.dashed' })) {
                const e = document.querySelector(sel); if (!e) { out[name] = 'нема'; continue } const s = getComputedStyle(e); const b = bg(e); const f = over(parse(s.color), b)
                const x = lum(f), y = lum(b); out[name] = Math.round((Math.max(x, y) + .05) / (Math.min(x, y) + .05) * 10) / 10 } return out }"""
            res = {}
            for th in ['morning', 'day', 'noon']:
                ctx, pg = await new(b, 'history', theme=th, clock=datetime.datetime.fromisoformat('2026-12-01T12:00:00+02:00'), extra="s.mandatoryLog=[{from:'2026-10-01',habitId:'h1',on:true}]")
                await expand(pg)
                res[th] = await pg.evaluate(JS)
                await pg.locator('.hrow').filter(has_text='Масаж Живота').locator('.hrow-body').click(); await pg.wait_for_timeout(400)
                res[th]['виконано (календар)'] = await pg.evaluate("() => { const e = document.querySelector('.hc-cell.done'); const s = getComputedStyle(e); return s.color + ' / ' + s.backgroundColor }")
                await ctx.close()
            nums = [v for o in res.values() for k, v in o.items() if isinstance(v, float)]
            dark = all('rgb(255, 255, 255)' not in o['виконано (календар)'].split(' / ')[0] for o in res.values())
            rec('E-32', 'Світлі теми: посилання, зелений/помаранчевий текст, підписи рутин — контраст ≥ 4.5; на помаранчевих клітинках темний текст', all(x >= 4.5 for x in nums) and dark, {t: {k: v for k, v in o.items() if isinstance(v, float) and v < 4.5} for t, o in res.items()})
        await case('E-32', 'Контраст світлих тем', e32)

        # E-33 Великий системний шрифт (200%): нічого не вилазить за екран і не обрізається (аудит №6)
        async def e33():
            SCALE_JS = """(k) => { const els = [...document.querySelectorAll('body *')].filter(e => !e.dataset.ts); const sz = els.map(e => parseFloat(getComputedStyle(e).fontSize)); els.forEach((e, i) => { e.style.fontSize = (sz[i] * k) + 'px'; e.dataset.ts = 1 }) }"""
            ctx, pg = await new(b, 'history', theme='day')
            await expand(pg); res = {}
            async def chk(name):
                await pg.evaluate(SCALE_JS, 2.0); await pg.wait_for_timeout(200)
                res[name] = await pg.evaluate("() => document.documentElement.scrollWidth <= document.documentElement.clientWidth && [...document.querySelectorAll('.tab span, .hc-num, .clock, .part')].every(e => e.getBoundingClientRect().right <= document.documentElement.clientWidth + 1)")
            await chk('Сьогодні')
            await pg.locator('.hrow-body').nth(2).click(); await pg.wait_for_timeout(400); await chk('Сторінка справи')
            await pg.go_back(); await pg.wait_for_timeout(300)
            await pg.locator('.tab').nth(1).click(); await pg.wait_for_timeout(300); await pg.locator('.card.abst').first.click(); await pg.wait_for_timeout(400); await chk('Не роблю/деталі')
            await pg.go_back(); await pg.wait_for_timeout(300)
            await pg.locator('.tab').nth(3).click(); await pg.wait_for_timeout(400); await chk('Статистика')
            rec('E-33', 'Шрифт 200%: немає горизонтальної прокрутки, меню й великі числа в межах екрана', all(res.values()), res)
            await ctx.close()
        await case('E-33', 'Великий шрифт', e33)

        # E-34 Незбережені зміни: «Зберегти зміни?» при виході з форми (аудит №7)
        async def e34():
            ctx, pg = await new(b, 'today'); await expand(pg); res = {}
            await pg.evaluate('window.__noAuto = true')
            async def open_form():
                await open_settings(pg, 'Спорт', pg.wait_for_timeout)
            async def name_of():
                return next(h['name'] for h in (await state(pg))['habits'] if h['id'] == 'h3')
            await open_form()
            await pg.locator('.topbar .icon-btn').first.click(); await pg.wait_for_timeout(300)
            res['без змін — закривається одразу'] = await pg.locator('.confirm').count() == 0 and await pg.locator('.hf').count() == 0
            await open_form(); await pg.locator('.hf-name').fill('Спорт 2')
            await pg.locator('.topbar .icon-btn').first.click(); await pg.wait_for_timeout(300)
            res['кнопка «назад» — питає'] = await pg.get_by_text('Зберегти зміни?').count() == 1
            await pg.get_by_role('button', name='Не зберігати').click(); await pg.wait_for_timeout(300)
            res['«Не зберігати» — закрито, назва стара'] = await pg.locator('.hf').count() == 0 and await name_of() == 'Спорт'
            await open_form(); await pg.locator('.hf-name').fill('Спорт 3')
            await pg.go_back(); await pg.wait_for_timeout(400)
            res['Android «Назад» — питає, форма лишається'] = await pg.get_by_text('Зберегти зміни?').count() == 1 and await pg.locator('.hf').count() == 1
            await pg.locator('.confirm-wrap').click(position={'x': 10, 'y': 10}); await pg.wait_for_timeout(300)
            res['тап повз вікно — лишаюсь у формі'] = await pg.locator('.hf').count() == 1 and await pg.locator('.confirm').count() == 0
            await pg.go_back(); await pg.wait_for_timeout(400)
            await pg.locator('.confirm').get_by_role('button', name='Зберегти', exact=True).click(); await pg.wait_for_timeout(400)
            res['«Зберегти» з Android «Назад» — збережено й закрито'] = await pg.locator('.hf').count() == 0 and await name_of() == 'Спорт 3'
            res['історія на головному рівні (наступний «Назад» — вихід, як у будь-якому застосунку)'] = not await pg.evaluate('history.state && history.state.overlay')
            # «не роблю»: шторка нової звички
            await pg.locator('.tab').nth(1).click(); await pg.wait_for_timeout(300)
            await pg.get_by_text('Додати звичку').click(); await pg.wait_for_timeout(400)
            await pg.locator('.sheet input').first.fill('Тест')
            await pg.get_by_role('button', name='Закрити').click(); await pg.wait_for_timeout(300)
            res['«не роблю»: питає'] = await pg.get_by_text('Зберегти зміни?').count() == 1
            await pg.get_by_role('button', name='Не зберігати').click(); await pg.wait_for_timeout(400)
            res['«не роблю»: не збережено'] = await pg.locator('.sheet').count() == 0 and not any(a['name'] == 'Тест' for a in (await state(pg))['abstains'])
            rec('E-34', 'Незбережені зміни: без змін — закриття одразу; із змінами — «Зберегти зміни?» (кнопка, Android «Назад», шторка); «Не зберігати» / «Зберегти» / лишитися', all(res.values()), res)
            await ctx.close()
        await case('E-34', 'Незбережені зміни', e34)

        # E-35 Помилки біля полів, «Скасувати» після зняття відмітки, попередження про дату початку (аудит №8, №10, №11)
        async def e35():
            ctx, pg = await new(b, 'history'); await expand(pg); res = {}
            T = tkey()
            await pg.locator('.hrow').filter(has_text='Холодний душ').locator('.check').click(); await pg.wait_for_timeout(300)
            res['№10 тост «Відмітку знято»'] = await pg.get_by_text('Відмітку знято: Холодний душ').count() == 1
            await pg.locator('.toast button').click(); await pg.wait_for_timeout(300)
            res['№10 «Скасувати» повертає 3:05'] = (await state(pg))['days'][T]['entries'].get('h0', {}).get('value') == 185
            await pg.locator('.hrow').filter(has_text='Прогулянка').locator('.pill').click(); await pg.wait_for_timeout(400)
            await pg.get_by_role('button', name='Зберегти', exact=True).click(); await pg.wait_for_timeout(200)
            res['№8 шторка: «Введи число більше нуля»'] = await pg.get_by_text('Введи число більше нуля').count() == 1 and await pg.locator('.sheet').count() == 1
            await pg.go_back(); await pg.wait_for_timeout(300)
            await pg.evaluate('window.__noAuto = true')
            await open_settings(pg, 'Масаж Живота', pg.wait_for_timeout)
            await pg.locator('.hf-name').fill('')
            await pg.locator('.hf-save').click(); await pg.wait_for_timeout(200)
            res['№8 форма: «Введи назву справи»'] = await pg.get_by_text('Введи назву справи').count() == 1
            await pg.locator('.hf-name').fill('Масаж Живота')
            await pg.locator('.hf-date').fill(addays(T, -5))
            await pg.locator('.hf-save').click(); await pg.wait_for_timeout(300)
            txt = await pg.locator('.confirm p').inner_text() if await pg.locator('.confirm').count() else ''
            res['№11 попередження з кількістю відміток'] = 'перестануть рахуватися' in txt and 'не видаляються' in txt
            await pg.get_by_role('button', name='Скасувати').click(); await pg.wait_for_timeout(300)
            st = await state(pg); h = next(x for x in st['habits'] if x['id'] == 'h1')
            res['№11 «Скасувати» — дата не змінилась, форма відкрита'] = h['createdAt'] != addays(T, -5) and await pg.locator('.hf').count() == 1
            rec('E-35', 'Скасування зняття відмітки зі значенням; помилки біля полів замість неактивної кнопки; попередження про пізнішу дату початку', all(res.values()), [res, txt[:80]])
            await ctx.close()
        await case('E-35', 'Помилки й попередження', e35)

        # E-36 Стан дня формою, зони натискання, підписи для читача екрана, значки й заголовки (аудит №13, №14, №15, №18, №19)
        async def e36():
            ctx, pg = await new(b, 'history', extra="s.pauses=[{id:'p',from:addD(today,-12),to:addD(today,-11),reason:''}]" if False else ''); await expand(pg); res = {}
            # №15
            lab = await pg.locator('.hrow').filter(has_text='Прогулянка').locator('.check').get_attribute('aria-label')
            res['№15 відмітка з назвою справи'] = lab in ('Відмітити: Прогулянка', 'Зняти відмітку: Прогулянка')
            # №19
            res['№19 шестерня для застосунку'] = (await pg.locator('.page-head .icon-btn path').get_attribute('d')).startswith('M12 15.5')
            # №14
            await pg.evaluate('window.scrollTo(0, 0)'); await pg.wait_for_timeout(100)
            link = pg.locator('.page-head .link'); bx = await link.bounding_box()
            res['№14 «Відмітити вчора» — зона ≥ 44 px заввишки'] = await pg.evaluate("([x, y]) => [-13, 12].every(d => !!document.elementFromPoint(x, y + d)?.closest('.link'))", [bx['x'] + bx['width'] / 2, bx['y'] + bx['height'] / 2])
            md = pg.locator('.mood-dot').first; await md.evaluate('e => e.scrollIntoView({ block: "center" })'); await pg.wait_for_timeout(100); mb = await md.bounding_box()
            res['№14 нотатка не перекриває оцінку'] = await pg.evaluate("([x, y]) => !!document.elementFromPoint(x, y)?.closest('.mood-dot')", [mb['x'] + mb['width'] / 2, mb['y'] + mb['height'] - 3])
            # №13, №16
            await pg.locator('.tab', has_text='Статистика').click(); await pg.wait_for_timeout(400)
            res['№15 стрілки місяців підписані'] = await pg.get_by_role('button', name='Попередній місяць').count() >= 1
            await pg.get_by_role('button', name='Попередній місяць').first.click(); await pg.wait_for_timeout(300)
            bgs = await pg.evaluate("() => ({ partial: getComputedStyle(document.querySelector('.legend .dot.partial')).backgroundImage, miss: getComputedStyle(document.querySelector('.legend .dot.empty')).height, cell: [...document.querySelectorAll('.cal-cell.empty')].map(e => getComputedStyle(e).backgroundImage)[0] || '' })")
            res['№13 пощада — половина, зрив — риска/штрихування'] = 'linear-gradient' in bgs['partial'] and bgs['miss'] == '3px' and ('repeating-linear-gradient' in bgs['cell'] or bgs['cell'] == '')
            dots = await pg.evaluate("() => [...document.querySelectorAll('.ah-row .dot.miss')].map(e => getComputedStyle(e).height)")
            res['№13 крапки пропуску — риски'] = all(d == '3px' for d in dots)
            # №18
            await pg.locator('.tab', has_text='Рутина').click(); await pg.wait_for_timeout(300)
            await pg.locator('.page-head .icon-btn').first.click(); await pg.wait_for_timeout(400)
            ff = await pg.locator('.group-title').first.evaluate("e => { const c = getComputedStyle(e); return [c.fontFamily.split(',')[0], c.fontSize, c.textTransform] }")
            res['№18 заголовки налаштувань як у формі (шрифт застосунку, 12 px, великими)'] = ff == ['Onest', '12px', 'uppercase']
            await pg.go_back(); await pg.wait_for_timeout(300)
            # №19 олівець у свайпі
            await hswipe(pg, pg.locator('.hrow-wrap').filter(has_text='Прогулянка'), wait=pg.wait_for_timeout)
            d = await pg.locator('.hrow-wrap').filter(has_text='Прогулянка').locator('.hrow-act path').get_attribute('d')
            res['№19 олівець для налаштувань справи'] = d.startswith('M4 20h4')
            rec('E-36', 'Стан дня формою; зони натискання без перекриття; підписи для читача екрана; шестерня/олівець; заголовки налаштувань', all(res.values()), res)
            await ctx.close()
        await case('E-36', 'Форма, зони, підписи, значки', e36)

        # E-37 Повідомлення замість системних вікон, порожній стан досягнень, натяк на свайп, «прибрати анімацію» (аудит №17, №20, №21, №22)
        async def e37():
            res = {}
            ctx, pg = await new(b, 'today')
            await pg.locator('.page-head .icon-btn').first.click(); await pg.wait_for_timeout(400)
            await pg.evaluate('window.__noAuto = true')
            await pg.locator('input[type=file]').last.set_input_files(files=[{'name': 'notes.txt', 'mimeType': 'application/json', 'buffer': b'hello'}])
            await pg.wait_for_timeout(400)
            res['№17 власне вікно з підказкою про файл'] = await pg.locator('.confirm').filter(has_text='routine-backup-').count() == 1
            await ctx.close()
            ctx, pg = await new(b, 'fresh'); await pg.get_by_text('Почати з нуля').click(); await pg.wait_for_timeout(400)
            await pg.locator('.tab', has_text='Досягнення').click(); await pg.wait_for_timeout(300)
            res['№21 порожні досягнення підказують наступний крок'] = await pg.get_by_text('першу медаль отримаєш за 1 день поспіль').count() == 1
            await ctx.close()
            # №20: окремий контекст без позначки «натяк показано»
            c2 = await b.new_context(viewport={'width': 384, 'height': 844}, is_mobile=True, has_touch=True, timezone_id='Europe/Kyiv', locale='uk-UA')
            pg = await c2.new_page(); await pg.goto(URL); await pg.add_script_tag(content=SEED)
            await pg.evaluate("writeState(seedState('today'))"); await pg.reload(); await pg.wait_for_timeout(1500)
            tr = await pg.locator('.hrow').first.evaluate('e => e.style.transform')
            await pg.wait_for_timeout(1500)
            tr2 = await pg.locator('.hrow').first.evaluate('e => e.style.transform')
            flag = await pg.evaluate("localStorage.getItem('swipe-hint')")
            await pg.reload(); await pg.wait_for_timeout(1500)
            tr3 = await pg.locator('.hrow').first.evaluate('e => e.style.transform')
            res['№20 натяк: виїхав, повернувся, лише раз'] = 'translateX(-' in tr and tr2 == '' and flag == '1' and tr3 == ''
            await pg.emulate_media(reduced_motion='reduce')
            dur = await pg.evaluate("() => { const e = document.querySelector('.flame .t') || document.querySelector('.dashed'); return getComputedStyle(e).animationDuration + ' ' + getComputedStyle(document.querySelector('.switch, .dashed')).transitionDuration }")
            import re as _re
            res['№22 «прибрати анімацію» вимикає анімації'] = all(float(v) <= 0.001 for v in _re.findall(r'[\d.e+-]+(?=s)', dur))
            await c2.close()
            rec('E-37', 'Власне вікно замість alert з підказкою; порожні досягнення з наступним кроком; одноразовий натяк на свайп; «прибрати анімацію»', all(res.values()), [res, tr, tr2, tr3, dur])
        await case('E-37', 'Повідомлення, натяк, анімації', e37)

        # E-38 Пошкоджена резервна копія з правильною версією не підмінює дані (QA №1)
        async def e38():
            res = {}
            for label, content in [('days — рядок, abstains — null', {'version': 1, 'habits': [], 'days': 'oops', 'abstains': None}),
                                   ('days: null', {'version': 1, 'habits': [], 'days': None}),
                                   ('справа без полів', {'version': 1, 'habits': [{'id': 'x'}], 'days': {}})]:
                ctx, pg = await new(b, 'today')
                await pg.locator('.page-head .icon-btn').first.click(); await pg.wait_for_timeout(400)
                await pg.evaluate('window.__noAuto = true')
                await pg.locator('input[type=file]').last.set_input_files(files=[{'name': 'routine-backup-x.json', 'mimeType': 'application/json', 'buffer': json.dumps(content).encode()}])
                await pg.wait_for_timeout(500)
                msg = await pg.locator('.confirm').filter(has_text='Не вдалося прочитати файл').count() == 1
                await pg.reload(); await pg.wait_for_timeout(900)
                st = await state(pg)
                res[label] = msg and len(st['habits']) == 11 and isinstance(st['days'], dict) and await pg.locator('.hrow').count() > 0
                await ctx.close()
            rec('E-38', 'Пошкоджена копія: повідомлення «Не вдалося прочитати файл», дані й екран цілі після перезапуску', all(res.values()), res)
        await case('E-38', 'Пошкоджена копія', e38)

        # E-39 Ціль часової справи з секундами > 59 не стирається (QA №2)
        async def e39():
            res = {}
            ctx, pg = await new(b, 'today'); await expand(pg)
            goal = lambda st: [h.get('goal') for h in st['habits'] if h['name'] == 'Стояння на цвяхах'][0]
            await open_settings(pg, 'Стояння на цвяхах', pg.wait_for_timeout)
            sec = pg.locator('input[aria-label="Ціль на день: секунди"]')
            await sec.fill('75'); await pg.locator('.hf-save').click(); await pg.wait_for_timeout(400)
            errs = await pg.locator('.field-error').all_inner_texts()
            res['форма лишилась відкритою'] = await pg.locator('.hf-save').count() == 1
            res['одна помилка про секунди'] = errs == ['Секунди — від 0 до 59']
            res['ціль 7 хв не змінилась'] = goal(await state(pg)) == 420
            # «Назад» → «Зберегти» теж не зберігає некоректне
            await pg.evaluate('window.__noAuto = true')
            await pg.go_back(); await pg.wait_for_timeout(400)
            await pg.locator('.confirm').get_by_role('button', name='Зберегти').click(); await pg.wait_for_timeout(400)
            res['«Назад» → «Зберегти»: форма відкрита, ціль та сама'] = await pg.locator('.hf-save').count() == 1 and goal(await state(pg)) == 420
            await pg.evaluate('window.__noAuto = false')
            await sec.fill('30'); await pg.locator('.hf-save').click(); await pg.wait_for_timeout(400)
            res['7:30 зберігається як 450 с'] = goal(await state(pg)) == 450 and await pg.locator('.hf-save').count() == 0
            await ctx.close()
            rec('E-39', 'Ціль з секундами > 59: форма не зберігається, одна помилка біля поля, ціль не стирається (і через «Назад» → «Зберегти»)', all(res.values()), [res, errs])
        await case('E-39', 'Ціль з секундами > 59', e39)

        # E-40 Подвійний тап по кнопці шторки: другий тап не влучає в картку; швидке закрити → відкрити не ламає «Назад» (QA №3)
        async def e40():
            res = {}
            ctx, pg = await new(b, 'history'); await pg.locator('.tab').nth(1).click(); await pg.wait_for_timeout(300)
            n0 = len((await state(pg))['abstains'][0]['relapses'])
            await pg.locator('.card.abst').first.get_by_role('button', name='Зірвався').click(); await pg.wait_for_timeout(400)
            await pg.get_by_role('button', name='Так, зірвався').dblclick(); await pg.wait_for_timeout(600)
            res['один зрив'] = len((await state(pg))['abstains'][0]['relapses']) - n0 == 1
            res['другий тап не відкрив сторінку'] = await pg.locator('.screen-overlay').count() == 0
            await pg.wait_for_timeout(400)
            await pg.locator('.card.abst').first.click(position={'x': 40, 'y': 20}); await pg.wait_for_timeout(500)
            res['звичайний тап після паузи працює'] = await pg.locator('.screen-overlay').count() == 1
            await pg.go_back(); await pg.wait_for_timeout(400)
            # гонка історії без захисту від тапів: закрити шторку і в ту ж мить відкрити сторінку
            await pg.locator('.card.abst').first.get_by_role('button', name='Зірвався').click(); await pg.wait_for_timeout(400)
            await pg.evaluate("""() => { let t = 1e12; performance.now = () => (t += 1000);
                [...document.querySelectorAll('.sheet button')].find(b => b.textContent.includes('Так, зірвався')).click();
                document.querySelector('.card.abst').click() }""")
            await pg.wait_for_timeout(600)
            res['сторінка відкрита, запис історії є'] = await pg.locator('.screen-overlay').count() == 1 and await pg.evaluate('history.state && history.state.overlay') == 1
            await pg.go_back(); await pg.wait_for_timeout(500)
            res['«Назад» закрив сторінку, а не застосунок'] = pg.url.startswith(URL) and await pg.locator('.screen-overlay').count() == 0 and await pg.locator('.card.abst').count() > 0
            await ctx.close()
            rec('E-40', 'Подвійний тап «Так, зірвався»: один зрив, сторінка не відкривається; швидке закрити→відкрити — «Назад» закриває сторінку', all(res.values()), res)
        await case('E-40', 'Подвійний тап і «Назад»', e40)

        # E-41 Низько: редагування дня не стирає значення некоректним вводом; пауза пояснює дати; 400 цифр не стає Infinity; graces (QA №6–8)
        async def e41():
            res = {}
            T = tkey()
            ctx, pg = await new(b, 'today', extra=f"s.days['{T}'] = {{ entries: {{ h8: {{ done: true, value: 3 }}, h0: {{ done: true, value: 300 }} }} }}")
            ent = lambda st, h: st['days'][T]['entries'].get(h)
            # №6 редагування дня
            await pg.locator('.tab', has_text='Статистика').click(); await pg.wait_for_timeout(400)
            await pg.locator('.cal-cell.today, .cal-cell.full, .cal-cell.partial').last.click(); await pg.wait_for_timeout(500)
            walk = pg.locator('.mini').filter(has_text='Прогулянка').locator('input')
            await walk.fill('abc'); await pg.get_by_role('button', name='Зберегти день').click(); await pg.wait_for_timeout(400)
            res['№6 abc: помилка, екран відкритий, 3 км на місці'] = (await pg.locator('.field-error', has_text='Введи число більше нуля').count() == 1
                and await pg.get_by_role('button', name='Зберегти день').count() == 1 and ent(await state(pg), 'h8') == {'done': True, 'value': 3})
            await pg.locator('.mini').filter(has_text='Холодний душ').locator('input[aria-label$="секунди"]').fill('75')
            await walk.fill('4,5'); await pg.get_by_role('button', name='Зберегти день').click(); await pg.wait_for_timeout(400)
            res['№6 секунди 75: не зберігається, 5:00 на місці'] = await pg.get_by_role('button', name='Зберегти день').count() == 1 and ent(await state(pg), 'h0') == {'done': True, 'value': 300}
            await pg.locator('.mini').filter(has_text='Холодний душ').locator('input[aria-label$="секунди"]').fill('30')
            await pg.get_by_role('button', name='Зберегти день').click(); await pg.wait_for_timeout(500)
            st = await state(pg)
            res['№6 після виправлення: 4.5 км і 5:30'] = ent(st, 'h8') == {'done': True, 'value': 4.5} and ent(st, 'h0') == {'done': True, 'value': 330}
            # №8 400 цифр у шторці значення
            await pg.locator('.tab', has_text='Рутина').click(); await pg.wait_for_timeout(400); await expand(pg)
            await pg.locator('.hrow').filter(has_text='Прогулянка').locator('.pill').click(); await pg.wait_for_timeout(400)
            await pg.locator('.sheet input').first.fill('9' * 400); await pg.get_by_role('button', name='Зберегти', exact=True).click(); await pg.wait_for_timeout(400)
            res['№8 400 цифр: «Завелике число», значення 4.5 не змінилось'] = await pg.locator('.sheet .field-error').all_inner_texts() == ['Завелике число'] and ent(await state(pg), 'h8')['value'] == 4.5
            await pg.keyboard.press('Escape'); await pg.wait_for_timeout(500)
            # шторка часу: секунди > 59 — одна помилка (поле), а не дві
            await manual_time(pg, 'Кіртан ранковий', pg.wait_for_timeout)
            await pg.locator('.sheet input[aria-label="Час: секунди"]').fill('75'); await pg.locator('.sheet').get_by_role('button', name='Зберегти').click(); await pg.wait_for_timeout(400)
            res['шторка часу: одна помилка «Секунди — від 0 до 59»'] = await pg.locator('.sheet .field-error').all_inner_texts() == ['Секунди — від 0 до 59']
            await ctx.close()
            # №7 пауза
            ctx, pg = await new(b, 'today')
            await pg.locator('.page-head .icon-btn').first.click(); await pg.wait_for_timeout(400)
            await pg.get_by_text('Пауза', exact=True).first.click(); await pg.wait_for_timeout(400)
            d = pg.locator('.sheet input[type=date]'); btn = pg.locator('.btn.pause-fill')
            async def chk(v):
                await d.nth(1).fill(v); await pg.wait_for_timeout(200)
                return (await pg.locator('.sheet .field-error').all_inner_texts(), await btn.inner_text(), await btn.is_disabled())
            r1 = await chk('2026-01-01'); r2 = await chk(''); r3 = await chk(addays(T, 90))
            r4 = await chk(addays(T, 2))
            res['№7 пояснення замість -333 / NaN / >60'] = (r1 == (['Дата «По» не може бути раніше за «З»'], 'Поставити паузу', True) and r2 == (['Обери обидві дати'], 'Поставити паузу', True)
                and r3[0] == ['Пауза — не довше 60 днів, зараз 91'] and r3[2] and r4 == ([], 'Поставити паузу на 3 дні', False))
            await ctx.close()
            rec('E-41', 'Редагування дня не стирає значення некоректним вводом; пауза пояснює дати; 400 цифр — помилка, а не Infinity', all(res.values()), [res, r1, r2, r3, r4])
        await case('E-41', 'Низько №6–8', e41)

        # E-42 Запасний екран при падінні: замість білого екрана — «Щось пішло не так», копія даних, перезапуск
        async def e42():
            res = {}
            e0 = len(ERRS)
            ctx, pg = await new(b, 'today', extra="s.habits[0].schedule = null")  # зламані дані прямо в сховищі
            await pg.wait_for_timeout(800)
            res['замість білого екрана — запасний'] = await pg.get_by_text('Щось пішло не так').count() == 1
            async with pg.expect_download() as dl:
                await pg.get_by_role('button', name='Зберегти резервну копію').click()
            data = json.loads(open(await (await dl.value).path(), encoding='utf-8').read())
            res['копія — сирі дані зі сховища'] = len(data['habits']) == 11
            await pg.add_script_tag(content=SEED); await pg.evaluate("writeState(seedState('today'))"); await pg.get_by_role('button', name='Перезапустити').click(); await pg.wait_for_timeout(1200)
            res['«Перезапустити» відкриває застосунок'] = await pg.locator('.hrow').count() > 0
            await ctx.close()
            del ERRS[e0:]  # очікувані помилки падіння
            rec('E-42', 'Падіння екрана: «Щось пішло не так» з копією даних і перезапуском, а не білий екран', all(res.values()), res)
        await case('E-42', 'Запасний екран', e42)

        # E-43 Нова версія вмикається одразу після запуску, а не з наступного (QA: оновлення на телефоні)
        async def e43():
            res = {}
            ctx = await b.new_context(viewport={'width': 384, 'height': 844})
            pg = await ctx.new_page()
            await pg.goto(URL); await pg.wait_for_function('navigator.serviceWorker.controller !== null', timeout=15000)
            await pg.reload(); await pg.wait_for_timeout(1500)
            sw = open('dist/sw.js', encoding='utf-8').read()
            try:
                open('dist/sw.js', 'w', encoding='utf-8').write(sw + '\n// нова версія')
                navs = []
                pg.on('framenavigated', lambda f: f == pg.main_frame and navs.append(1))
                await pg.reload(); await pg.wait_for_timeout(8000)
                res['після оновлення сторінка перезапустилась сама'] = len(navs) == 2
                n = len(navs); await pg.wait_for_timeout(4000)
                res['лише один раз'] = len(navs) == n
                res['застосунок працює'] = await pg.locator('body').inner_text() != ''
            except Exception as ex:
                res['після оновлення сторінка перезапустилась сама'] = False; res['err'] = str(ex)[:120]
            finally:
                open('dist/sw.js', 'w', encoding='utf-8').write(sw)
            await ctx.close()
            rec('E-43', 'Нова версія сервіс-воркера: сторінка перезапускається одразу після старту, один раз', all(v is True for v in res.values()), res)
        await case('E-43', 'Оновлення версії', e43)

        # E-44 Типографіка: один шрифт тексту, розміри лише зі шкали, однакові поля форми, рівні назви в «Усі справи»
        async def e44():
            res = {}; bad = set()
            SCALE = {'12px', '14px', '16px', '18px', '22px', '30px'}
            JS = """() => { const r = []; document.querySelectorAll('body *').forEach(e => { if (e.closest('.badge-medal, .medal')) return; if (/^[+−✓▶×-]$/.test(e.textContent.trim())) return; if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && e.getClientRects().length) { const c = getComputedStyle(e); r.push([c.fontFamily.split(',')[0].replace(/"/g, ''), c.fontSize, e.className + ' «' + e.textContent.trim().slice(0, 20) + '»']) } }); return r }"""
            async def scan(where):
                for fam, size, who in await pg.evaluate(JS):
                    if fam == 'Unbounded': continue
                    if fam != 'Onest' or size not in SCALE: bad.add(f'{where}: {fam} {size} {who}')
            ctx, pg = await new(b, 'history'); await expand(pg); await scan('Сьогодні')
            for i, n in [(1, 'Не роблю'), (2, 'Досягнення'), (3, 'Статистика')]:
                await pg.locator('.tab').nth(i).click(); await pg.wait_for_timeout(400); await dismiss(pg); await scan(n)
            xs = await pg.evaluate("() => [...document.querySelectorAll('.ah-row .ah-main')].map(e => Math.round(e.getBoundingClientRect().left))")
            res['«Усі справи»: назви з одного краю'] = len(set(xs)) == 1 and len(xs) > 3
            await pg.locator('.tab').nth(0).click(); await pg.wait_for_timeout(300)
            await pg.locator('.page-head .icon-btn').first.click(); await pg.wait_for_timeout(400); await scan('Налаштування')
            await pg.go_back(); await pg.wait_for_timeout(300); await expand(pg)
            await open_settings(pg, 'Прогулянка', pg.wait_for_timeout); await scan('Форма справи')
            fields = await pg.evaluate("() => [...document.querySelectorAll('.hf input')].map(e => { const c = getComputedStyle(e); return [c.fontSize, c.paddingLeft, c.borderTopWidth] })")
            res['поля форми однакові (назва, одиниця, дата)'] = len(fields) == 3 and len({tuple(f) for f in fields}) == 1
            await pg.get_by_text('Додати ціль').click(); await pg.wait_for_timeout(300)
            f2 = await pg.evaluate("() => [...document.querySelectorAll('.hf input')].map(e => getComputedStyle(e).fontSize + ' ' + getComputedStyle(e).paddingLeft)")
            res['поле цілі таке саме'] = len(set(f2)) == 1
            hint = await pg.evaluate("() => { const r = document.querySelector('.hf-row'); const t = r.querySelector('.list-main > div'), h = r.querySelector('.hf-hint'); return Math.round(h.getBoundingClientRect().left - t.getBoundingClientRect().left) }")
            res['підказка в рядку вирівняна з назвою'] = hint == 0
            await ctx.close()
            res['текст лише шрифтом застосунку й розмірами зі шкали'] = not bad
            rec('E-44', 'Типографіка: Onest + шкала 12/14/16/18/22/30, без моноширинного; поля форми однакові; назви в «Усі справи» рівно', all(res.values()), [sorted(bad)[:8], res])
        await case('E-44', 'Типографіка', e44)

        # E-45 «Не роблю»: колір серії за стадією вогника, а не за рекордом; «чисті дні за 30» не обнуляються після зриву
        async def e45():
            import re
            res = {}
            def rgb(c): return [float(x) for x in re.findall(r'[\d.]+', c)][:3]
            def lum(c):
                x = [v / 255 for v in c]; x = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in x]
                return 0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2]
            def ratio(a, b): l1, l2 = lum(a), lum(b); return (max(l1, l2) + .05) / (min(l1, l2) + .05)
            for theme, bg in [('night', [0x16, 0x18, 0x1E]), ('morning', [255, 255, 255])]:
                ctx, pg = await new(b, 'history', extra=f"s.settings.theme = '{theme}'")
                await pg.locator('.tab').nth(1).click(); await pg.wait_for_timeout(400)
                card = lambda n: pg.locator('.card.abst').filter(has_text=n)
                cls = {n: await card(n).locator('.big-num').get_attribute('class') for n in ['Алкоголь', 'Травка', 'Дуже довга']}
                if theme == 'night':
                    # 20 днів при рекорді 30: раніше сіре, тепер помаранчеве; 0 днів — звичайне; 400 — золоте
                    res['20 днів (рекорд 30) — помаранчевий'] = 'heat2' in cls['Алкоголь']
                    res['щойно зірвався — без кольору'] = 'heat' not in cls['Травка']
                    res['400 днів — золотий'] = 'heat4' in cls['Дуже довга']
                    clean = {n: await card(n).locator('.clean-num').inner_text() for n in ['Алкоголь', 'Травка', 'Дуже довга']}
                    res['чисті дні: 29/30, 0/1, 30/30'] = [clean[n].replace('\n', '') for n in ['Алкоголь', 'Травка', 'Дуже довга']] == ['29/30', '0/1', '30/30']
                    await card('Алкоголь').get_by_role('button', name='Зірвався').click(); await pg.wait_for_timeout(400)
                    await pg.get_by_role('button', name='Так, зірвався').click(); await pg.wait_for_timeout(600)
                    res['після зриву: серія 0, а чистих 28/30, не 0'] = (await card('Алкоголь').locator('.big-num').inner_text() == '0'
                        and (await card('Алкоголь').locator('.clean-num').inner_text()).replace('\n', '') == '28/30')
                for n in ['Алкоголь', 'Дуже довга']:
                    c = await card(n).locator('.big-num').evaluate('e => getComputedStyle(e).color')
                    if 'heat' in (await card(n).locator('.big-num').get_attribute('class')):
                        res[f'{theme}: контраст «{n}» ≥ 3'] = round(ratio(rgb(c), bg), 1) >= 3
                await ctx.close()
            rec('E-45', '«Не роблю»: колір серії за стадією вогника; чисті дні за 30 після зриву −1 день, а не 0; контраст кольорів', all(res.values()), res)
        await case('E-45', 'Чисті дні й колір серії', e45)

        # E-46 Переноси: без розриву слів, без «…», прийменник і число не відриваються, тире не починає рядок
        WRAP_JS = r"""() => {
  const out = []
  const els = [...document.querySelectorAll('body *')].filter(e => e.getClientRects().length && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
  for (const e of els) {
    const cs = getComputedStyle(e)
    if (cs.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1) out.push(['ELLIPSIS', e.className, e.textContent.trim().slice(0, 60)])
    // рядки всього блоку (включно з дочірніми інлайнами)
    const blk = e.closest('div,button,p,span.small,label,h1,h2,b,li') || e
    const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT)
    const lines = []; let n
    while ((n = walker.nextNode())) {
      if (n.parentElement !== e && getComputedStyle(n.parentElement).display !== 'inline') continue
      const r = document.createRange()
      for (let i = 0; i < n.length; i++) {
        r.setStart(n, i); r.setEnd(n, i + 1)
        const b = r.getClientRects()[0]; if (!b) continue
        const top = Math.round(b.bottom)
        let L = lines.find(l => Math.abs(l.top - top) < 10)
        if (!L) { L = { top, s: '', prev: i > 0 ? n.data[i - 1] : ' ' }; lines.push(L) }
        L.s += n.data[i]
      }
    }
    lines.sort((a, b) => a.top - b.top)
    if (lines.length > 1) {
      const txt = lines.map(l => l.s.trim())
      const last = txt[txt.length - 1].replace(/[\s·.,:;—-]/g, '')
      const first = txt[0]
      const bad = []
      if (last.length <= 3) bad.push('ORPHAN')
      if (lines.slice(1).some(l => !/\s/.test(l.prev) && /[\p{L}\d]/u.test(l.prev) && /^[\p{L}\d]/u.test(l.s))) bad.push('MIDWORD')
      if (txt.some((t, i) => i < txt.length - 1 && /(^|\s)(з|і|й|в|у|до|на|та|о|а|по|за|від)$/i.test(t))) bad.push('DANGLING')
      if (txt.slice(1).some(t => /^[—–·]/.test(t))) bad.push('DASH-START')
      if (txt.some((t, i) => i < txt.length - 1 && /·$/.test(t) && /^\d{1,2}:\d\d$/.test(txt[i + 1]))) bad.push('TIME-ALONE')
      if (txt.some((t, i) => i < txt.length - 1 && /\d$/.test(t) && /^(з|днів|дні|день|хв|с|км|тижн|раз|%|\/)/.test(txt[i + 1]))) bad.push('NUM-UNIT')
      if (bad.length) out.push([bad.join(','), e.className, txt.join(' ⏎ ')])
    }
  }
  return out
}"""
        async def e46():
            bad = []
            for w in [384, 360]:
                ctx, pg = await new(b, 'history', extra="s.habits.find(h=>h.name==='Спорт').name='Ранкова зарядка з дихальними вправами і розтяжкою'")
                await pg.set_viewport_size({'width': w, 'height': 844})
                async def scan(where):
                    await pg.wait_for_timeout(300)
                    for kind, cls, txt in await pg.evaluate(WRAP_JS):
                        kinds = [k for k in kind.split(',') if k != 'ORPHAN']  # коротке останнє слово назви справи — допустимо
                        if kinds: bad.append(f'{w} {where}: {",".join(kinds)} «{txt[:60]}»')
                await scan('Сьогодні згорнуто'); await expand(pg); await scan('Сьогодні')
                for i, n in [(1, 'Не роблю'), (2, 'Досягнення'), (3, 'Статистика')]:
                    await pg.locator('.tab').nth(i).click(); await dismiss(pg); await scan(n)
                await pg.get_by_text('Детальніше').click(); await scan('Статистика/рік')
                await pg.locator('.tab').nth(0).click(); await pg.wait_for_timeout(300)
                await pg.locator('.page-head .icon-btn').first.click(); await scan('Налаштування'); await pg.go_back(); await pg.wait_for_timeout(300)
                await pg.get_by_text('Відмітити вчора').click(); await scan('Редагування дня')
                await ctx.close()
            rec('E-46', 'Переноси тексту: без розриву слів і «…», прийменники й числа не відриваються, тире не на початку рядка (384 і 360 px)', not bad, bad[:6])
        await case('E-46', 'Переноси тексту', e46)

        # E-47 Цифри-табло однакові: усі числа шрифтом Unbounded витягнуті по висоті так само, як велика серія
        async def e47():
            JS = """() => { const bad = []; document.querySelectorAll('body *').forEach(e => { if (!e.getClientRects().length || !/\\d/.test([...e.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join(''))) return;
              if (!/Unbounded/.test(getComputedStyle(e).fontFamily.split(',')[0])) return; let ok = false
              for (let p = e; p && p !== document.body; p = p.parentElement) { const m = getComputedStyle(p).transform; if (m !== 'none') { ok = Math.abs(new DOMMatrix(m).d - 1.22) < .01; break } }
              if (!ok) bad.push(e.className + ' «' + e.textContent.trim().slice(0, 12) + '»') }); return bad }"""
            bad = []
            ctx, pg = await new(b, 'history'); await expand(pg)
            async def scan(w):
                await pg.wait_for_timeout(300)
                bad.extend(w + ': ' + x for x in await pg.evaluate(JS))
            await scan('Сьогодні')
            for i, n in [(1, 'Не роблю'), (2, 'Досягнення'), (3, 'Статистика')]:
                await pg.locator('.tab').nth(i).click(); await dismiss(pg); await scan(n)
            await pg.get_by_text('Детальніше').click(); await scan('Статистика/рік')
            await pg.locator('.ah-row').first.click(); await scan('Сторінка справи'); await pg.go_back(); await pg.wait_for_timeout(300)
            await pg.locator('.tab').nth(1).click(); await pg.wait_for_timeout(300); await pg.locator('.card.abst').first.click(); await scan('Не роблю/сторінка')
            await ctx.close()
            rec('E-47', 'Цифри-табло (Unbounded) скрізь однакової висоти: витягнуті, як серія «Не роблю»', not bad, bad[:6])
        await case('E-47', 'Цифри-табло', e47)

        # E-48 Архів: архівовану справу можна повернути з історією; порожній «Не роблю» пояснює і підказує
        async def e48():
            res = {}
            ctx, pg = await new(b, 'history')
            st0 = await state(pg); hid = [h['id'] for h in st0['habits'] if h['name'] == 'Асани'][0]
            hist0 = sum(1 for d in st0['days'].values() if d['entries'].get(hid, {}).get('done'))
            await expand(pg); await open_settings(pg, 'Асани', pg.wait_for_timeout)
            await pg.get_by_role('button', name='Архівувати справу').click(); await pg.wait_for_timeout(600)
            res['справа зникла з «Сьогодні»'] = await pg.locator('.hrow').filter(has_text='Асани').count() == 0
            await pg.locator('.page-head .icon-btn').first.click(); await pg.wait_for_timeout(400)
            row = pg.locator('.list-row').filter(has_text='Асани').filter(has=pg.get_by_role('button', name='Повернути'))
            res['в «Налаштуваннях» є «Архів» зі справою'] = await pg.get_by_text('АРХІВ', exact=True).count() == 1 and await row.count() == 1
            await row.get_by_role('button', name='Повернути').click(); await pg.wait_for_timeout(500)
            st1 = await state(pg)
            res['повернена: не в архіві, історія та сама'] = (not [h for h in st1['habits'] if h['id'] == hid][0].get('archived')
                and sum(1 for d in st1['days'].values() if d['entries'].get(hid, {}).get('done')) == hist0)
            res['в архіві лишилась тільки стара справа'] = await pg.locator('.list-row').filter(has=pg.get_by_role('button', name='Повернути')).count() == 1
            await pg.go_back(); await pg.wait_for_timeout(300); await expand(pg)
            res['знову на «Сьогодні»'] = await pg.locator('.hrow').filter(has_text='Асани').count() == 1
            await ctx.close()
            ctx, pg = await new(b, 'today', extra="s.abstains = []")
            await pg.locator('.tab').nth(1).click(); await pg.wait_for_timeout(400)
            res['порожній «Не роблю»: пояснення'] = await pg.get_by_text('Скільки ти вже без').count() == 1
            await pg.get_by_role('button', name='Солодке').click(); await pg.wait_for_timeout(400)
            res['підказка вписує назву'] = await pg.locator('.sheet input').first.input_value() == 'Солодке'
            await pg.locator('.sheet').get_by_role('button', name='Зберегти').click(); await pg.wait_for_timeout(500)
            res['після першої звички пояснення зникає'] = await pg.get_by_text('Скільки ти вже без').count() == 0 and await pg.locator('.card.abst').count() == 1
            await ctx.close()
            rec('E-48', 'Архів: справу можна повернути з історією; порожній «Не роблю» пояснює і підказує назви', all(res.values()), [k for k, v in res.items() if not v])
        await case('E-48', 'Архів і порожній «Не роблю»', e48)

        # E-49 Демо-версія …/demo/: окремі дані й назва, гарний приклад, скидання; основні дані не чіпає
        async def e49():
            res = {}; DK = 'routine-tracker-demo-v1'
            ctx, pg = await new(b, 'today')
            main0 = await state(pg); ls0 = await pg.evaluate("JSON.stringify(Object.entries(localStorage).filter(([k]) => !k.startsWith('demo:')).sort())")
            await pg.goto(URL + 'demo/'); await pg.wait_for_timeout(1200)
            res['позначка «Демо» і назва'] = await pg.locator('.demo-chip').count() == 1 and await pg.title() == 'Рутина · Демо'
            res['свій маніфест (окрема іконка)'] = await pg.evaluate("fetch(document.querySelector('link[rel=manifest]').href).then(r => r.json()).then(j => j.name + '|' + j.start_url + '|' + document.querySelectorAll('link[rel=manifest]').length)") == 'Рутина · Демо|./|1'
            d0 = await state(pg, DK)
            res['гарні дані: 6 справ, 3 звички, історія 2+ міс, медалі'] = len(d0['habits']) == 6 and len(d0['abstains']) == 3 and len(d0['days']) >= 60 and len(d0.get('achievements', {})) >= 20
            res['без салюту привітань'] = await pg.locator('.celebrate').count() == 0
            res['жодних справ «Масаж…» з основного профілю'] = await pg.get_by_text('Масаж Живота').count() == 0
            await expand(pg)  # ранок у демо виконано — після обіду секція згорнута
            await pg.locator('.hrow').filter(has_text='Медитація').locator('.check').click(); await pg.wait_for_timeout(600)
            res['відмітка дає нову медаль (21 день)'] = await pg.locator('.celebrate').count() == 1
            await dismiss(pg)
            ch = await state(pg, DK); T = tkey()
            res['у демо можна відмічати'] = ch['days'][T]['entries'].get('d3', {}).get('done') is True
            await pg.locator('.page-head .icon-btn').first.click(); await pg.wait_for_timeout(400)
            res['у налаштуваннях — пояснення демо'] = await pg.get_by_text('Це демо-версія').count() == 1
            await pg.get_by_role('button', name='Скинути демо').click(); await pg.wait_for_timeout(600)
            rs = await state(pg, DK)
            res['«Скинути демо» повертає початковий вигляд'] = not rs['days'][T]['entries'].get('d3') and len(rs['habits']) == 6
            # наступного дня демо оновлюється саме
            await pg.evaluate("localStorage.setItem('demo-day', '2000-01-01')")
            await pg.reload(); await pg.wait_for_timeout(1000)
            res['демо оновлюється щодня'] = len((await state(pg, DK))['habits']) == 6
            await pg.goto(URL); await pg.wait_for_timeout(1000)
            res['основна версія без позначки «Демо»'] = await pg.locator('.demo-chip').count() == 0 and await pg.get_by_text('Масаж Живота').count() == 1
            res['основні дані не змінились'] = json.dumps(await state(pg), sort_keys=True) == json.dumps(main0, sort_keys=True)
            res['ключі localStorage основної не змінені демо'] = await pg.evaluate("JSON.stringify(Object.entries(localStorage).filter(([k]) => !k.startsWith('demo:')).sort())") == ls0
            await ctx.close()
            rec('E-49', 'Демо …/demo/: свої дані, назва й іконка; гарний приклад; скидання; основні дані не змінюються', all(res.values()), [k for k, v in res.items() if not v])
        await case('E-49', 'Демо-версія', e49)

        # E-50 Коментар до справи у вікні значення: зберігається одразу, переживає зняття відмітки, не зараховує справу
        async def e50():
            res = {}
            ctx, pg = await new(b, 'today'); T = tkey()
            await pg.locator('.hrow').filter(has_text='Прогулянка').locator('.pill').click(); await pg.wait_for_timeout(400)
            ta = pg.locator('.sheet textarea')
            res['поле коментаря перед кнопками'] = await ta.count() == 1 and await pg.evaluate("(() => { const t = document.querySelector('.sheet textarea'), b = [...document.querySelectorAll('.sheet button')].find(x => x.textContent.includes('Відмітити без цифри')); return !!b && !!(t.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) })()")
            await ta.fill('по 12 повторів, коліно ниє'); await pg.wait_for_timeout(300)
            e = (await state(pg))['days'][T]['entries'].get('h8', {})
            res['зберігся одразу, справа не зарахована'] = e.get('note') == 'по 12 повторів, коліно ниє' and e.get('done') is False
            await pg.locator('.sheet input').first.fill('5'); await pg.get_by_text('Зберегти', exact=True).click(); await pg.wait_for_timeout(400)
            e = (await state(pg))['days'][T]['entries']['h8']
            res['значення + коментар разом'] = e == {'done': True, 'value': 5, 'note': 'по 12 повторів, коліно ниє'}
            await dismiss(pg)
            await pg.locator('.hrow').filter(has_text='Прогулянка').locator('.pill').click(); await pg.wait_for_timeout(400)
            res['видно при повторному відкритті'] = await pg.locator('.sheet textarea').input_value() == 'по 12 повторів, коліно ниє'
            await pg.locator('.sheet').get_by_text('Зняти відмітку').click(); await pg.wait_for_timeout(400)
            e = (await state(pg))['days'][T]['entries'].get('h8', {})
            res['після зняття відмітки коментар лишився'] = e.get('note') == 'по 12 повторів, коліно ниє' and not e.get('done')
            await pg.locator('.hrow').filter(has_text='Прогулянка').locator('.check').click(); await pg.wait_for_timeout(400)
            e = (await state(pg))['days'][T]['entries'].get('h8', {})
            res['галочка в рядку не стирає коментар'] = e.get('done') is True and e.get('note') == 'по 12 повторів, коліно ниє'
            await pg.locator('.hrow').filter(has_text='Прогулянка').locator('.pill').click(); await pg.wait_for_timeout(400)
            await pg.locator('.sheet textarea').fill(''); await pg.wait_for_timeout(300)
            e = (await state(pg))['days'][T]['entries'].get('h8', {})
            res['очищене поле прибирає коментар'] = 'note' not in e and e.get('done') is True
            await ctx.close()
            # редагування дня: зняти/поставити відмітку й очистити значення — коментар лишається
            ctx, pg = await new(b, 'today', extra=f"s.days['{T}'] = {{ entries: {{ h8: {{ done: true, value: 3, note: 'коліно' }} }} }}")
            await pg.locator('.tab', has_text='Статистика').click(); await pg.wait_for_timeout(400)
            await pg.locator('.cal-cell.today').click(); await pg.wait_for_timeout(500)
            mini = pg.locator('.mini').filter(has_text='Прогулянка')
            await mini.locator('input').fill(''); await pg.get_by_role('button', name='Зберегти день').click(); await pg.wait_for_timeout(500)
            e = (await state(pg))['days'][T]['entries'].get('h8', {})
            res['день: очищене значення — коментар лишився'] = e == {'done': True, 'note': 'коліно'}
            await pg.locator('.cal-cell.today').click(); await pg.wait_for_timeout(500)
            await pg.locator('.mini').filter(has_text='Прогулянка').locator('.check').click(); await pg.get_by_role('button', name='Зберегти день').click(); await pg.wait_for_timeout(500)
            e = (await state(pg))['days'][T]['entries'].get('h8', {})
            res['день: знята відмітка — коментар лишився'] = e == {'done': False, 'note': 'коліно'}
            await ctx.close()
            rec('E-50', 'Коментар до справи: зберігається одразу, разом зі значенням, переживає зняття відмітки', all(res.values()), [k for k, v in res.items() if not v])
        await case('E-50', 'Коментар до справи', e50)

        # E-51 Коментарі в календарі справи: крапки на днях, список (нові зверху), тап відкриває день
        async def e51():
            res = {}; T = tkey(); Y = addays(T, -1); Y3 = addays(T, -3)
            ctx, pg = await new(b, 'today')
            await expand(pg); await pg.locator('.hrow').filter(has_text='Прогулянка').locator('.hrow-body').click(); await pg.wait_for_timeout(500)
            res['без коментарів — підказка, де їх додати'] = await pg.get_by_text('Коментар додається у вікні справи').count() == 1
            await ctx.close()
            ctx, pg = await new(b, 'today', extra=f"s.days['{T}'] = {{ entries: {{ h8: {{ done: true, value: 5, note: 'сьогодні' }} }} }}; s.days['{Y}'] = {{ entries: {{ h8: {{ done: false, note: 'пропустив — коліно' }} }} }}; s.days['{Y3}'] = {{ entries: {{ h8: {{ done: true, value: 4, note: 'легко' }}, h1: {{ done: true, note: 'чужа справа' }} }} }}")
            await expand(pg); await pg.locator('.hrow').filter(has_text='Прогулянка').locator('.hrow-body').click(); await pg.wait_for_timeout(500)
            rows = await pg.locator('.hc-notes .note-row').all_inner_texts()
            res['список: тільки ця справа, нові зверху, зі значенням'] = len(rows) == 3 and 'сьогодні' in rows[0] and '5 км' in rows[0] and 'не зроблено' in rows[1] and 'легко' in rows[2] and '4 км' in rows[2]
            on_month = sum(1 for k in (T, Y, Y3) if k[:7] == T[:7])
            res['крапки на днях з коментарем'] = await pg.locator('.hc-cell.has-note').count() == on_month
            await pg.locator('.hc-notes .note-row').nth(1).click(); await pg.wait_for_timeout(500)
            res['тап відкриває той день з коментарем'] = await pg.locator('.sheet textarea').input_value() == 'пропустив — коліно'
            await pg.locator('.sheet textarea').fill('пропустив — коліно, вже краще'); await pg.wait_for_timeout(300)
            await pg.go_back(); await pg.wait_for_timeout(500)
            res['виправлений коментар одразу в списку'] = 'вже краще' in (await pg.locator('.hc-notes .note-row').nth(1).inner_text())
            await ctx.close()
            rec('E-51', 'Коментарі в календарі справи: крапки, список нові зверху, тап — редагувати день', all(res.values()), [k for k, v in res.items() if not v])
        await case('E-51', 'Коментарі в календарі', e51)

        # E-52 Перерва справи: додати вручну (стрік і календар), архів → повернення
        async def e52():
            res = {}; T = tkey()
            seed = f"s.habits.find(h => h.id === 'h8').createdAt = '{addays(T, -20)}'; " + ' '.join(f"(s.days['{addays(T, -o)}'] ??= {{ entries: {{}} }}).entries.h8 = {{ done: true }};" for o in (1, 2, 9, 10, 11, 12))
            ctx, pg = await new(b, 'today', extra=seed)
            await expand(pg); await pg.locator('.hrow').filter(has_text='Прогулянка').locator('.hrow-body').click(); await pg.wait_for_timeout(500)
            num = lambda: pg.locator('.hc-top .hc-num.fire .num').inner_text()
            res['без перерви стрік 2'] = await num() == '2'
            await pg.locator('.topbar-right').get_by_role('button', name='Налаштування справи').click(); await pg.wait_for_timeout(500)
            await pg.get_by_text('+ Додати перерву').click()
            d = pg.locator('input[type=date]')
            n = await d.count()
            await d.nth(n - 2).fill(addays(T, -8)); await d.nth(n - 1).fill(addays(T, -3))
            await pg.get_by_role('button', name='Додати 6 днів').click(); await pg.wait_for_timeout(300)
            res['перерва в списку'] = await pg.get_by_role('button', name='Видалити перерву').count() == 1
            await pg.get_by_role('button', name='Зберегти', exact=True).click(); await pg.wait_for_timeout(600)
            await dismiss(pg)  # стрік відновився — може вискочити медаль
            h8 = next(h for h in (await state(pg))['habits'] if h['id'] == 'h8')
            res['збережено в даних'] = h8.get('breaks') == [{'from': addays(T, -8), 'to': addays(T, -3)}]
            res['стрік тягнеться через перерву: 6'] = await num() == '6'
            in_month = sum(1 for o in range(3, 9) if addays(T, -o)[:7] == T[:7])
            res['у календарі дні перерви позначені'] = await pg.locator('.hc-cell.break').count() == in_month and (in_month == 0 or await pg.get_by_text('Перерва', exact=True).count() >= 1)
            # архів і повернення в той самий день — зайвої перерви не лишається
            await pg.locator('.topbar-right').get_by_role('button', name='Налаштування справи').click(); await pg.wait_for_timeout(500)
            await pg.get_by_role('button', name='Архівувати справу').click(); await pg.wait_for_timeout(500)
            h8 = next(h for h in (await state(pg))['habits'] if h['id'] == 'h8')
            res['архів відкриває перерву'] = h8.get('archived') is True and {'from': T} in h8.get('breaks', [])
            await pg.goto(URL); await pg.wait_for_timeout(800)
            await pg.locator('.page-head .icon-btn').first.click(); await pg.wait_for_timeout(500)
            await pg.locator('.list-row').filter(has_text='Прогулянка').get_by_role('button', name='Повернути').click(); await pg.wait_for_timeout(400)
            h8 = next(h for h in (await state(pg))['habits'] if h['id'] == 'h8')
            res['повернення того ж дня — перерви архіву немає'] = not h8.get('archived') and h8.get('breaks') == [{'from': addays(T, -8), 'to': addays(T, -3)}]
            await ctx.close()
            # повернення після кількох днів в архіві — перерва закрита вчорашнім днем
            ctx, pg = await new(b, 'today', extra=f"const h = s.habits.find(h => h.id === 'h8'); h.archived = true; h.breaks = [{{ from: '{addays(T, -4)}' }}]")
            await pg.locator('.page-head .icon-btn').first.click(); await pg.wait_for_timeout(500)
            await pg.locator('.list-row').filter(has_text='Прогулянка').get_by_role('button', name='Повернути').click(); await pg.wait_for_timeout(400)
            h8 = next(h for h in (await state(pg))['habits'] if h['id'] == 'h8')
            res['повернення: перерва до вчора'] = h8.get('breaks') == [{'from': addays(T, -4), 'to': addays(T, -1)}]
            await ctx.close()
            rec('E-52', 'Перерва справи: вручну (стрік, календар), архів відкриває, повернення закриває', all(res.values()), [k for k, v in res.items() if not v])
        await case('E-52', 'Перерва справи', e52)

        # E-53 Звичка: підсумок чистих днів і зривів за місяць під календарем, стрілками — інший місяць
        async def e53():
            res = {}
            # початок 45 днів тому; зриви: 2 дні тому (двічі в один день) і 40 днів тому
            js = """const D = 86400000, at = (d, h) => { const x = new Date(Date.now() - d * D); x.setHours(h, 0, 0, 0); return x.getTime() };
              s.abstains = [{ id: 'ab1', name: 'Солодке', startAt: at(45, 9), order: 0, relapses: [{ at: at(2, 20), loggedAt: at(2, 20) }, { at: at(2, 22), loggedAt: at(2, 22) }, { at: at(40, 20), loggedAt: at(40, 20) }] }];"""
            ctx, pg = await new(b, 'today', extra=js)
            exp = await pg.evaluate("""() => { const D = 86400000, t = new Date(); t.setHours(0,0,0,0)
              const st = new Date(Date.now() - 45 * D); st.setHours(0,0,0,0)
              const r2 = new Date(Date.now() - 2 * D), r40 = new Date(Date.now() - 40 * D)
              const calc = (y, m) => { let tot = 0, cl = 0, rel = 0; const n = new Date(y, m + 1, 0).getDate()
                for (let i = 1; i <= n; i++) { const d = new Date(y, m, i); if (d < st || d > t) continue; tot++
                  const k = [r2, r2, r40].filter(r => r.getFullYear() === y && r.getMonth() === m && r.getDate() === i).length; rel += k; if (!k) cl++ }
                return cl + '/' + tot + '|' + rel }
              const p = new Date(t.getFullYear(), t.getMonth() - 1, 1)
              return [calc(t.getFullYear(), t.getMonth()), calc(p.getFullYear(), p.getMonth())] }""")
            await pg.locator('.tab', has_text='Звички').click(); await pg.wait_for_timeout(400)
            await pg.locator('.abst-card, .card').filter(has_text='Солодке').first.locator('.abst-name, b, .ell').first.click(); await pg.wait_for_timeout(600)
            got = lambda: pg.evaluate("(() => { const b = document.querySelectorAll('.abst-month b'); return b.length ? b[0].textContent + '|' + b[1].textContent : '' })()")
            res['цей місяць'] = await got() == exp[0]
            await pg.get_by_role('button', name='Попередній місяць').click(); await pg.wait_for_timeout(300)
            res['попередній місяць'] = await got() == exp[1]
            for _ in range(3): await pg.get_by_role('button', name='Попередній місяць').click()
            await pg.wait_for_timeout(300)
            res['до початку звички — підсумку немає'] = await pg.locator('.abst-month').count() == 0
            await pg.goto(URL); await pg.wait_for_timeout(600); await pg.locator('.tab', has_text='Звички').click(); await pg.wait_for_timeout(400)
            res['на картці видно період'] = await pg.get_by_text('чистих за 30 днів').count() >= 1
            await ctx.close()
            rec('E-53', 'Звичка: чисті дні й зриви за обраний місяць; підпис періоду на картці', all(res.values()), [k for k, v in res.items() if not v] + [str(exp)])
        await case('E-53', 'Чисті дні за місяць', e53)

        # E-54 «Темна» тема: вибір у налаштуваннях, чорний фон з малюнками, не з'являється в «Авто»
        async def e54():
            res = {}
            night = datetime.datetime.fromisoformat('2026-12-01T22:00:00+02:00')
            ctx, pg = await new(b, 'today', clock=night)
            res['авто вночі — «Ніч», не «Темна»'] = await pg.evaluate('document.documentElement.dataset.theme') == 'night'
            await pg.locator('.page-head .icon-btn').first.click(); await pg.clock.run_for(500)
            await pg.locator('.chip', has_text='Темна').click(); await pg.clock.run_for(800)
            look = "() => [document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('.doodle')).backgroundImage.includes('url('), document.querySelector('meta[name=theme-color]').content]"
            res['обрано — темна, фон чорний, малюнки є, рядок стану чорний'] = await pg.evaluate(look) == ['dark', 'rgb(0, 0, 0)', True, '#000000']
            await pg.reload(); await pg.clock.run_for(1500)
            res['після перезавантаження лишається'] = await pg.evaluate('document.documentElement.dataset.theme') == 'dark'
            res['збережено в стані'] = (await state(pg))['settings'].get('theme') == 'dark'
            await ctx.close()
            rec('E-54', '«Темна» тема: ручний вибір, чорний фон з малюнками, зберігається; в «Авто» не бере участі', all(res.values()), [k for k, v in res.items() if not v])
        await case('E-54', 'Темна тема', e54)

        # E-55 Пауза: виконаний день зараховується (+1), невиконаний — банер паузи
        async def e55():
            res = {}; T = tkey()
            pause = f"s.pauses = [{{ id: 'p1', from: '{addays(T, -2)}', to: '{T}', reason: 'Відпустка' }}];"
            ctx, pg = await new(b, 'today', extra=pause)
            res['пауза без відміток — банер «Пауза»'] = await pg.locator('.banner.pause').count() == 1 and await pg.locator('.banner.ok').count() == 0
            n0 = int(await pg.locator('.streak-num .big-num').inner_text())
            await ctx.close()
            ctx, pg = await new(b, 'today', extra=pause + f" s.days['{T}'] = {{ entries: Object.fromEntries(s.habits.map(h => [h.id, {{ done: true, value: h.kind === 'check' ? undefined : (h.goal ?? 1) }}])) }};")
            res['виконаний день на паузі — «День зараховано»'] = await pg.locator('.banner.ok').count() + await pg.get_by_text('День зараховано').count() >= 1 and await pg.locator('.banner.pause').count() == 0
            n1 = int(await pg.locator('.streak-num .big-num').inner_text())
            res['стрік +1'] = n1 == n0 + 1
            await pg.locator('.tab', has_text='Статистика').click(); await pg.wait_for_timeout(400); await dismiss(pg)
            res['у календарі день повний'] = 'full' in (await pg.locator('.cal-cell.today, .cal-cell').filter(has_text=str(int(T[8:]))).first.get_attribute('class'))
            await ctx.close()
            rec('E-55', 'Пауза: виконаний день іде в стрік, невиконаний не рахується', all(res.values()), [k for k, v in res.items() if not v] + [f'{n0}->{n1}'])
        await case('E-55', 'Пауза зараховує виконаний день', e55)

        await b.close()

try:
    asyncio.run(main())
except Exception as e:  # падіння поза окремим тестом (напр., не запустився браузер) — все одно пишемо результати
    rec('E-00', 'Прогін завершився без аварії', False, 'CRASH ' + (str(e).splitlines() or [repr(e)])[0])
rec('E-99', 'Без помилок у консолі за весь прогін', not ERRS, ERRS[:3])
json.dump(R, open('/tmp/qa/e2e_results.json', 'w'), ensure_ascii=False, indent=1)
for c, t, ok, n in R: print(('PASS' if ok else 'FAIL'), c, t, ('' if ok else '| ' + n))
import sys
sys.exit(0 if all(ok for _, _, ok, _ in R) else 1)
