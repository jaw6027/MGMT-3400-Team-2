from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from os import environ
from threading import Thread
server = ThreadingHTTPServer(("127.0.0.1",0), SimpleHTTPRequestHandler)
Thread(target=server.serve_forever,daemon=True).start()
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=environ.get('CHROMIUM_PATH', '/usr/bin/chromium'),args=['--no-sandbox'])
    for width in [390,1280]:
        p = browser.new_page(viewport={'width':width,'height':900})
        p.set_default_timeout(2500)
        p.goto(f"http://127.0.0.1:{server.server_port}/")
        def click(label):
            p.get_by_role('button',name=label,exact=True).first.click()
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert '$192.00' in p.inner_text('body')
        click('Product votes')
        click('+ Vote')
        p.reload()
        assert '114' in p.inner_text('body')
        click('Loyalty')
        click('Redeem reward')
        click('+ Purchase')
        click('ROI calculator')
        assert '112.5%' in p.inner_text('body')
        p.locator('input').last.fill('0')
        assert 'N/A' in p.inner_text('body')
        p.select_option('#mode','own')
        click('Campaigns')
        click('+ Add campaign')
        for el,s in zip(p.locator('input').all(),['Test','20','100','40']):
            el.fill(s)
        click('Save')
        assert '200.0%' in p.inner_text('body')
        click('Edit')
        p.locator('input').first.fill('Edited')
        click('Save')
        p.reload()
        p.select_option('#mode','own')
        assert 'Edited' in p.inner_text('body')
        p.select_option('#machine','VM-02')
        assert 'Edited' not in p.inner_text('body')
        print(width,'passed')
        p.close()
