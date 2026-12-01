import asyncio, os, json
from playwright.async_api import async_playwright
SEED = open('qa/seed.js').read()
OUT='/tmp/qa/flow'; os.makedirs(OUT, exist_ok=True)
res=[]
def ok(name, cond, extra=''):
    res.append(('PASS' if cond else 'FAIL') + f' {name} {extra}')
async def state(pg):
    return await pg.evaluate("""() => new Promise(r => { const q = indexedDB.open('keyval-store'); q.onsuccess = () => { const g = q.result.transaction('keyval').objectStore('keyval').get('routine-tracker-state-v1'); g.onsuccess = () => r(g.result) } })""")
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':384,'height':844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='uk-UA', timezone_id='Europe/Kyiv', accept_downloads=True)
        pg = await ctx.new_page(); errs=[]
        await ctx.add_init_script("try { localStorage.setItem('swipe-hint', '1') } catch (e) {}")
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.add_init_script("new MutationObserver(() => { const b = document.querySelector('.confirm-btns button:last-child'); if (b) b.click() }).observe(document, { subtree: true, childList: true })")
        await pg.goto('http://localhost:4173/'); await pg.add_script_tag(content=SEED)
        await pg.evaluate("writeState(seedState('today'))"); await pg.reload(); await pg.wait_for_timeout(800)
        today = await pg.evaluate("(() => { const d=new Date(); d.setHours(d.getHours()-4); return d.toISOString().slice(0,10) })()")
        # розгорнути ранок, якщо згорнутий
        if await pg.get_by_text('розгорнути').count(): await pg.get_by_text('розгорнути').first.click(); await pg.wait_for_timeout(300)
        await pg.screenshot(path=f'{OUT}/start.png'); res.append('rows '+str(await pg.locator('.hrow').count()))
        # 1. check-справа
        row = pg.locator('.hrow').filter(has_text='Масаж Живота')
        await row.locator('.check').click(); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f'{OUT}/after_check.png')
        st = await state(pg); ok('check toggles on', st['days'].get(today,{}).get('entries',{}).get('h1',{}).get('done') == True)
        await row.locator('.check').click(); await pg.wait_for_timeout(400)
        st = await state(pg); ok('check toggles off', not st['days'].get(today,{}).get('entries',{}).get('h1'))
        # 2. значення вручну
        await pg.locator('.hrow').filter(has_text='Стояння на цвяхах').locator('.pill').click(); await pg.wait_for_timeout(400)
        await pg.get_by_text('Ввести час вручну').click(); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f'{OUT}/value.png')
        await pg.get_by_label('Час: хвилини').fill('5'); await pg.get_by_label('Час: секунди').fill('30'); await pg.get_by_text('Зберегти', exact=True).click(); await pg.wait_for_timeout(500)
        st = await state(pg); e = st['days'][today]['entries'].get('h2', {})
        ok('manual value 5:30', e.get('value') == 330 and e.get('done'), str(e))
        ok('sheet closed after save', await pg.locator('.sheet').count() == 0)
        pill = await pg.locator('.hrow').filter(has_text='Стояння на цвяхах').locator('.pill').inner_text()
        ok('pill shows value', '5:30' in pill, pill)
        # 3. число
        await pg.locator('.hrow').filter(has_text='Прогулянка').locator('.pill').click(); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f'{OUT}/value_num.png')
        await pg.locator('.sheet input').first.fill('3,5'); await pg.get_by_text('Зберегти', exact=True).click(); await pg.wait_for_timeout(500)
        st = await state(pg); e = st['days'][today]['entries'].get('h8', {})
        ok('number value 3,5', e.get('value') == 3.5, str(e))
        # 4. таймер
        if await pg.locator('.celebrate').count(): await pg.screenshot(path=f'{OUT}/celebrate.png'); await pg.get_by_text('Круто').click(); await pg.wait_for_timeout(300)
        await pg.locator('.hrow').filter(has_text='Холодний душ').locator('.pill').click(timeout=5000); await pg.wait_for_timeout(500)
        await pg.screenshot(path=f'{OUT}/timer0.png')
        ok('timer opened', await pg.locator('.timer').count() == 1)
        btns = await pg.locator('.timer button').all_inner_texts(); res.append('  timer buttons: ' + ' | '.join(x.strip() for x in btns))
        await pg.locator('.timer .big-btn').click(); await pg.wait_for_timeout(2300)
        await pg.screenshot(path=f'{OUT}/timer1.png')
        btns = await pg.locator('.timer button').all_inner_texts(); res.append('  timer buttons running: ' + ' | '.join(x.strip() for x in btns))
        await pg.locator('.timer .btn.primary').click(); await pg.wait_for_timeout(600)
        await pg.screenshot(path=f'{OUT}/timer2.png')
        st = await state(pg); e = st['days'][today]['entries'].get('h0', {})
        ok('timer saved value ≈2s', e.get('done') and 1 <= (e.get('value') or 0) <= 4, str(e))
        ok('timer closed', await pg.locator('.timer').count() == 0)
        # 5. reload persistence
        await pg.reload(); await pg.wait_for_timeout(800)
        st = await state(pg); ok('persist after reload', st['days'][today]['entries'].get('h2',{}).get('value') == 330)
        if await pg.get_by_text('розгорнути').count(): await pg.get_by_text('розгорнути').first.click(); await pg.wait_for_timeout(300)
        # 6. back button closes sheet / no navigation away
        await pg.locator('.hrow').filter(has_text='Спорт').locator('.hrow-body').click(); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f'{OUT}/habit_page.png')
        await pg.go_back(); await pg.wait_for_timeout(400)
        ok('back closes habit page', await pg.locator('.screen-overlay').count() == 0 and await pg.locator('.sheet').count() == 0 and 'localhost' in pg.url)
        # 7. нова звичка «не роблю»
        await pg.locator('.tab').nth(1).click(); await pg.wait_for_timeout(300)
        await pg.get_by_text('Додати звичку').click(); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f'{OUT}/abst_new.png')
        await pg.locator('.screen-overlay input, .sheet input').first.fill('Тест'); 
        await pg.locator('.screen-overlay, .sheet').get_by_text('Зберегти').first.click(); await pg.wait_for_timeout(500)
        st = await state(pg); ok('abstain created', any(a['name']=='Тест' for a in st['abstains']))
        await pg.screenshot(path=f'{OUT}/abst_list.png')
        # зрив + undo
        card = pg.locator('.card.abst').filter(has_text='Тест')
        await card.get_by_text('Зірвався').click(); await pg.wait_for_timeout(400)
        await pg.get_by_text('Так, зірвався').click(); await pg.wait_for_timeout(500)
        st = await state(pg); a = [a for a in st['abstains'] if a['name']=='Тест'][0]
        ok('relapse recorded', len(a['relapses']) == 1)
        await pg.screenshot(path=f'{OUT}/after_relapse.png')
        await card.get_by_text('Скасувати останній зрив').click(); await pg.wait_for_timeout(400)
        st = await state(pg); a = [a for a in st['abstains'] if a['name']=='Тест'][0]
        ok('relapse undone', len(a['relapses']) == 0)
        # редагування/видалення
        await card.click(); await pg.wait_for_timeout(400)
        await pg.locator('.topbar-right .icon-btn').click(); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f'{OUT}/abst_edit.png')
        await pg.get_by_text('Видалити', exact=False).last.click(); await pg.wait_for_timeout(600)
        st = await state(pg); ok('abstain deleted', not any(a['name']=='Тест' for a in st['abstains']))
        ok('no overlay left after delete', await pg.locator('.screen-overlay').count() == 0, str(await pg.locator('.screen-overlay').count()))
        await pg.screenshot(path=f'{OUT}/after_delete.png')
        # 8. нова справа
        await pg.locator('.tab').nth(0).click(); await pg.wait_for_timeout(300)
        await pg.get_by_text('Додати справу').last.click(); await pg.wait_for_timeout(400)
        await pg.locator('.screen-overlay input').first.fill('Читання')
        for d in ['Вт', 'Чт', 'Сб', 'Нд']: await pg.locator('.hf-day', has_text=d).click()
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=f'{OUT}/habit_new.png', full_page=False)
        await pg.locator('.hf-save').click(); await pg.wait_for_timeout(500)
        st = await state(pg); h = [h for h in st['habits'] if h['name']=='Читання']
        ok('habit created', len(h)==1 and h[0]['schedule'] == {'type': 'weekdays', 'days': [0, 2, 4]}, str(h[0]['schedule'] if h else ''))
        await pg.screenshot(path=f'{OUT}/today_after_new.png', full_page=True)
        # 9. правила
        await pg.locator('.page-head .icon-btn').first.click(); await pg.wait_for_timeout(400)
        steppers = pg.locator('.screen-overlay .stepper')
        await steppers.nth(0).locator('button').nth(1).click(); await pg.wait_for_timeout(200)
        st = await state(pg); ok('rules morningMin=2', (st['settings'].get('rules') or {}).get('morningMin') == 2, str(st['settings'].get('rules')))
        await steppers.nth(0).locator('button').nth(0).click(); await pg.wait_for_timeout(200)
        # 10. пауза: додати і завершити
        await pg.locator('.screen-overlay').get_by_text('Пауза').last.click(); await pg.wait_for_timeout(400)
        await pg.locator('.sheet button.btn').filter(has_text='Поставити паузу').click(); await pg.wait_for_timeout(400)
        st = await state(pg); ok('pause added', len(st['pauses']) == 1)
        await pg.locator('.screen-overlay').get_by_text('Пауза').last.click(); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f'{OUT}/pause_list.png')
        await pg.locator('.sheet').get_by_text('Завершити').click(); await pg.wait_for_timeout(400)
        st = await state(pg); ok('pause ended/removed', len(st['pauses']) == 0, str(st['pauses']))
        await pg.go_back(); await pg.wait_for_timeout(300)
        if await pg.locator('.celebrate').count(): res.append('  (celebrate shown after pause)'); await pg.get_by_text('Круто').click(); await pg.wait_for_timeout(300)
        # 11. резервна копія і відновлення
        async with pg.expect_download() as dl:
            await pg.locator('.screen-overlay').get_by_text('Зберегти резервну копію').click()
        d = await dl.value; path = f'{OUT}/backup.json'; await d.save_as(path)
        bk = json.load(open(path)); ok('backup has habits', len(bk['habits']) >= 12)
        async with pg.expect_download() as dl2:
            await pg.locator('.screen-overlay').get_by_text('Експорт у CSV').click()
        d2 = await dl2.value; await d2.save_as(f'{OUT}/export.csv'); csv = open(f'{OUT}/export.csv', encoding='utf-8-sig').read()
        res.append('  csv head: ' + csv.splitlines()[0][:150] + ' | lines ' + str(len(csv.splitlines())))
        await pg.locator('.screen-overlay input[type=file]').set_input_files(path); await pg.wait_for_timeout(600)
        st = await state(pg); ok('restore ok', len(st['habits']) == len(bk['habits']))
        await pg.go_back(); await pg.wait_for_timeout(300)
        # 12. навігація назад з глибини: деталь «не роблю» → редагування → назад → назад
        res.append('errors: ' + str(errs))
        await b.close()
try:
    asyncio.run(main())
except Exception as e: res.append('CRASH '+str(e)[:1500])
print('\n'.join(res))
