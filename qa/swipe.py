import asyncio
from playwright.async_api import async_playwright
async def swipe(cdp, pg, x, y1, y2, steps=12, ms=16):
    await cdp.send('Input.dispatchTouchEvent', {'type':'touchStart','touchPoints':[{'x':x,'y':y1}]})
    for i in range(1, steps+1):
        await cdp.send('Input.dispatchTouchEvent', {'type':'touchMove','touchPoints':[{'x':x,'y':y1+(y2-y1)*i/steps}]})
        await pg.wait_for_timeout(ms)
    await cdp.send('Input.dispatchTouchEvent', {'type':'touchEnd','touchPoints':[]})
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        cdp = await ctx.new_cdp_session(pg)
        await ctx.add_init_script("try { localStorage.setItem('swipe-hint', '1') } catch (e) {}")
        await pg.goto('http://localhost:4173/'); await pg.wait_for_timeout(700)
        await pg.get_by_text('Спробувати приклад').click(); await pg.wait_for_timeout(500)
        await pg.evaluate('window.scrollTo(0, 200)'); await pg.wait_for_timeout(200)
        sy0 = await pg.evaluate('scrollY')
        await pg.locator('.hrow').filter(has_text='Прогулянка').locator('.pill').tap(); await pg.wait_for_timeout(400)
        print('sheet', await pg.locator('.sheet').count(), 'title y', await pg.evaluate("document.querySelector('h1').getBoundingClientRect().top"))
        # свайп по фону вгору/вниз
        await swipe(cdp, pg, 200, 150, 50); await swipe(cdp, pg, 200, 50, 250)
        print('scroll after bg swipes', sy0, await pg.evaluate('scrollY'), 'sheet', await pg.locator('.sheet').count())
        # маленький свайп по шторці — повертається
        box = await pg.locator('.sheet').bounding_box()
        await swipe(cdp, pg, 200, box['y']+200, box['y']+250, 6, 40); await pg.wait_for_timeout(300)
        print('small swipe: sheet', await pg.locator('.sheet').count(), await pg.evaluate("getComputedStyle(document.querySelector('.sheet')).transform"), 'scroll', await pg.evaluate('scrollY'))
        # середина свайпу — скріншот
        await cdp.send('Input.dispatchTouchEvent', {'type':'touchStart','touchPoints':[{'x':200,'y':box['y']+150}]})
        for i in range(1,8):
            await cdp.send('Input.dispatchTouchEvent', {'type':'touchMove','touchPoints':[{'x':200,'y':box['y']+150+i*30}]}); await pg.wait_for_timeout(16)
        await pg.wait_for_timeout(50); await pg.screenshot(path='/tmp/s1.png')
        await cdp.send('Input.dispatchTouchEvent', {'type':'touchEnd','touchPoints':[]}); await pg.wait_for_timeout(400)
        print('big swipe: sheet', await pg.locator('.sheet').count(), 'scroll', await pg.evaluate('scrollY'), 'locked', await pg.evaluate("document.documentElement.className"))
        # швидкий короткий фліп
        await pg.locator('.hrow').filter(has_text='Прогулянка').locator('.pill').tap(); await pg.wait_for_timeout(400)
        box = await pg.locator('.sheet').bounding_box()
        await swipe(cdp, pg, 200, box['y']+100, box['y']+160, 3, 10); await pg.wait_for_timeout(400)
        print('flick: sheet', await pg.locator('.sheet').count(), 'scroll', await pg.evaluate('scrollY'))
        print('errors', errs); await b.close()
asyncio.run(main())
