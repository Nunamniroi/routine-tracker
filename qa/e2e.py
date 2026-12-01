# E2E за правилами. Кожен кейс: код, опис, PASS/FAIL. Вʼюпорт телефона 384×844, Europe/Kyiv.
import asyncio, datetime, json, os, time, traceback
from playwright.async_api import async_playwright
SEED = open('qa/seed.js').read()
URL = 'http://localhost:4173/'
OUT = '/tmp/qa/e2e'; os.makedirs(OUT, exist_ok=True)
R = []  # (code, title, ok, note)
ERRS = []
def rec(code, title, ok, note=''): R.append((code, title, bool(ok), str(note)[:160]))

async def state(pg):
    return await pg.evaluate("""() => new Promise(r => { const q = indexedDB.open('keyval-store'); q.onsuccess = () => { const g = q.result.transaction('keyval').objectStore('keyval').get('routine-tracker-state-v1'); g.onsuccess = () => r(g.result) } })""")
def tkey(dt=None, h=4):
    d = (dt or datetime.datetime.now()) - datetime.timedelta(hours=h); return d.strftime('%Y-%m-%d')

async def new(b, kind='today', clock=None, theme=None, extra=''):
    ctx = await b.new_context(viewport={'width': 384, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='Europe/Kyiv', locale='uk-UA', accept_downloads=True)
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: ERRS.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and 'vibrate' not in m.text and ERRS.append(m.text[:200]))
    pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.add_init_script("new MutationObserver(() => { const b = document.querySelector('.confirm-btns button:last-child'); if (b) b.click() }).observe(document, { subtree: true, childList: true })")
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
async def case(code, title, fn):
    try: await fn()
    except Exception as e: rec(code, title, False, 'CRASH ' + str(e).splitlines()[0])

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

        # E-01 Онбординг
        async def e01():
            ctx, pg = await new(b, 'fresh')
            ok1 = await pg.get_by_text('Завантажити мою рутину').count() == 1 and await pg.get_by_text('Відновити з резервної копії').count() == 1
            await pg.get_by_text('Завантажити мою рутину').click(); await pg.wait_for_timeout(500)
            st = await state(pg)
            rec('E-01', 'Онбординг: «моя рутина» створює 11 справ, є відновлення з копії', ok1 and len(st['habits']) == 11, f"habits={len(st['habits'])}")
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
            await pg.locator('.hrow').filter(has_text='Стояння на цвяхах').locator('.hrow-body').click(); await pg.wait_for_timeout(300)
            await pg.locator('.sheet input').first.fill('7'); await pg.get_by_text('Зберегти', exact=True).click(); await pg.wait_for_timeout(400)
            st = await state(pg); v = st['days'][T]['entries'].get('h2', {}).get('value')
            rec('E-03', 'Число без двокрапки = хвилини (7 → 7:00)', v == 420, v)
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
            src = await pg.locator('.hrow').filter(has_text='Спорт').bounding_box()
            dst = await pg.locator('.hrow').filter(has_text='Асани').bounding_box()
            await pg.mouse.move(src['x'] + 150, src['y'] + 30); await pg.mouse.down()
            for i in range(1, 25):
                await pg.mouse.move(src['x'] + 150, src['y'] + 30 + (dst['y'] - src['y']) * i / 24); await pg.wait_for_timeout(16)
            await pg.mouse.up(); await pg.wait_for_timeout(600)
            await pg.reload(); await pg.wait_for_timeout(800)
            st = await state(pg); h = [x for x in st['habits'] if x['name'] == 'Спорт'][0]
            rec('E-10', 'Перетягування справи в іншу групу зберігається', h['routine'] == 'evening', h['routine'])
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

        await b.close()

asyncio.run(main())
rec('E-99', 'Без помилок у консолі за весь прогін', not ERRS, ERRS[:3])
json.dump(R, open('/tmp/qa/e2e_results.json', 'w'), ensure_ascii=False, indent=1)
for c, t, ok, n in R: print(('PASS' if ok else 'FAIL'), c, t, ('' if ok else '| ' + n))
