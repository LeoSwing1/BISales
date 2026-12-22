# Optional Chromium smoke test. Install Playwright for Python and its Chromium browser,
# or set BI_TEST_CHROMIUM to an installed Chromium executable. Uses isolated synthetic SQLite data.
import os, subprocess, tempfile, re
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
os.chdir(Path(__file__).resolve().parents[1])

pwd='Local-Test-Only-12345'
with tempfile.TemporaryDirectory(prefix='bi-ui-') as temp:
 env={**{k:v for k,v in os.environ.items() if not k.startswith(('BI_','BREVO_','EXOTEL_','TRANSCRIPTION_','SUPABASE_','VERCEL','DATABASE_URL','COOKIE_SECURE','CRON_SECRET','OPENAI_','VAPID_'))},'BI_DATABASE_MODE':'sqlite','BI_DB_PATH':temp+'/test.db','BI_DATA_DIR':temp,'BI_ADMIN_PASSWORD':pwd,'BI_ADMIN_USERNAME':'admin','BI_WORKER_ENABLED':'false','HOST':'127.0.0.1','PORT':'0','DATABASE_URL':'','BREVO_API_KEY':'test-only','BREVO_SENDER_EMAIL':'sender@example.test','EXOTEL_ENABLED':'false'}
 server=subprocess.Popen(['node','--import','./tests/mock-brevo.mjs','server.mjs'],env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
 try:
  for line in server.stdout:
   match=re.search(r'http://127\.0\.0\.1:\d+',line)
   if match: base=match.group(0);break
  else: raise RuntimeError('Server failed to start')
  print('Fixture server ready:',base,flush=True)
  with sync_playwright() as pw:
   browser=pw.chromium.launch(executable_path=os.getenv('BI_TEST_CHROMIUM') or None,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'])
   ctx=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True,timezone_id='America/Los_Angeles')
   page=ctx.new_page()
   errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('requestfailed',lambda r:print('REQUEST FAILED',r.url,r.failure,flush=True));page.on('console',lambda m:print('CONSOLE',m.type,m.text[:200],flush=True) if m.type=='error' else None)
   page.goto(base,wait_until='domcontentloaded',timeout=15000)
   def login(name):
    page.locator('form[data-form="login"]').wait_for(timeout=15000)
    page.locator('#brand-loading').wait_for(state='hidden',timeout=15000);page.locator('[name="username"]').fill(name);page.locator('[name="password"]').fill(pwd)
    page.locator('#brand-loading').wait_for(state='hidden',timeout=15000);dismiss_install();page.locator('form[data-form="login"] button').click()
    
    try: page.locator('.mobile-nav').wait_for(timeout=15000)
    except Exception:
     print('PAGE ERRORS:',errors,flush=True);print('UI:',page.locator('body').inner_text()[:2000],flush=True);print('WIDTH',page.evaluate('({inner:innerWidth,client:document.documentElement.clientWidth,nav:document.querySelector(".mobile-nav")?.outerHTML,display:document.querySelector(".mobile-nav")?getComputedStyle(document.querySelector(".mobile-nav")).display:null})'),flush=True);raise
    page.locator('#brand-loading').wait_for(state='hidden',timeout=15000)
   def dismiss_install():
    banner=page.locator('#install-banner')
    if banner.is_visible(): page.locator('#install-dismiss').click(force=True)
   def menu():
    dismiss_install();page.locator('.mobile-nav [data-action=openmenu]').click()
    expect(page.locator('#mobile-menu')).to_be_visible()
   def check_width(label,width):
    page.set_viewport_size({'width':width,'height':844 if width<800 else 900})
    page.wait_for_timeout(100)
    m=page.evaluate('({scroll:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth})')
    assert m['scroll']<=m['viewport']+1,(label,width,m)
    print(label,width,'no horizontal overflow',flush=True)
   login('admin');print('Admin UI sign-in successful',flush=True)
   # Create only isolated test records through same authenticated server.
   team=ctx.request.post(base+'/api/teams',data={'name':'UI test team'});assert team.status==201,team.text()
   user=ctx.request.post(base+'/api/users',data={'name':'UI associate','username':'uiassociate','role':'ASSOCIATE','team_id':team.json()['id'],'password':pwd});assert user.status==201,user.text()
   uid=user.json()['id']
   check_width('Admin dashboard',390)
   menu();page.locator('#mobile-menu [data-action="nav:settings"]').click()
   expect(page.get_by_text('Server runtime',exact=True)).to_be_visible()
   expect(page.get_by_text('Background worker · Disabled')).to_be_visible()
   menu();expect(page.locator('#mobile-menu [data-action="nav:team"]')).to_be_visible()
   page.locator('#mobile-menu [data-action="nav:team"]').click()
   # Check onboarding through the actual mobile form using the mock provider.
   self_user=ctx.request.get(base+'/api/me').json()
   updated=ctx.request.patch(base+'/api/users/'+str(self_user['id']),data={'email':'admin@example.test'});assert updated.status==200,updated.text()
   create=page.locator('form[data-form=newuser]');create.wait_for()
   create.locator('[name=name]').fill('New Mobile Employee')
   create.locator('[name=username]').fill('newinvite')
   create.locator('[name=email]').fill('newinvite@example.test')
   create.locator('[name=team_id]').select_option(str(team.json()['id']))
   assert create.locator('[name=invite]').is_checked()
   create.locator('button.primary').click()
   expect(page.locator('section[role=status]').filter(has_text='Account created')).to_contain_text('newinvite')
   expect(page.locator('section[role=status]').filter(has_text='Account created')).to_contain_text('ACCEPTED')
   page.locator('[data-action^="accountemail:"]').first.click()
   page.locator('dialog[open]').get_by_role('button',name='Confirm').click()
   expect(page.locator('#toast')).to_contain_text('Sign-in details accepted by Brevo')

   page.locator(f'[data-action="employeeprofile:{uid}"]').wait_for()
   check_width('Team management',390)
   page.locator(f'[data-action="employeeprofile:{uid}"]').click()
   page.locator('form[data-form^=employeeprofile] [name=name]').fill('UI mobile employee')
   page.locator('form[data-form^=employeeprofile] [name=phone]').fill('9876501133')
   page.locator('form[data-form^=employeeprofile] button.primary').click()
   expect(page.locator('main')).to_contain_text('UI mobile employee')
   menu();page.locator('#mobile-menu [data-action=logout]').click()
   login('uiassociate');expect(page.locator('main h1')).to_have_text('My sales desk')
   check_width('Associate desk',320);check_width('Associate desk',390);check_width('Associate desk',768)
   page.set_viewport_size({'width':390,'height':844});dismiss_install()
   page.locator('form[data-form=deskstart] [name=phone]').fill('9876501199')
   page.locator('form[data-form=deskstart] [name=business]').fill('UI callback customer')
   page.locator('form[data-form=deskstart] [name=contact_allowed]').check()
   page.locator('form[data-form=deskstart] button.primary').click()
   f=page.locator('form[data-form^=disposition]');f.wait_for()
   check_width('Active call',390);check_width('Active call',320);page.set_viewport_size({'width':390,'height':844})
   f.locator('[name=outcome]').select_option('CONNECTED')
   f.locator('[data-action="deskclass:WARM"]').click()
   f.locator('[name=customer_voice]').fill('Customer requested a follow-up.')
   f.locator('[name=associate_voice]').fill('Shared information and agreed to call.')
   f.locator('[name=duration]').fill('60')
   f.locator('[data-action="callbackpreset:tomorrow"]').click()
   callback=f.locator('[name=follow_up]').input_value()
   assert callback.endswith('T10:00'), callback
   f.locator('[data-action^=savedraft]').click()
   expect(f.locator('[data-save-state]')).to_contain_text('Saved to server',timeout=10000)
   page.screenshot(path=temp+'/mobile-call.png',full_page=False)
   f.locator('button.primary').click()
   page.locator('form[data-form=deskstart]').wait_for()
   dismiss_install();page.locator('.mobile-nav [data-action="nav:reminders"]').click()
   expect(page.locator('.agenda-card')).to_be_visible()
   page.locator('[data-action="followupfilter:upcoming"]').click()
   expect(page.locator('.agenda-card')).to_contain_text('UI callback customer')
   expect(page.locator('[data-action="followupfilter:upcoming"]')).to_have_attribute('aria-pressed','true')
   check_width('Follow-up agenda',320);check_width('Follow-up agenda',390);check_width('Follow-up agenda',768)
   page.set_viewport_size({'width':390,'height':844});page.screenshot(path=temp+'/mobile-agenda.png',full_page=False)
   menu();expect(page.locator('#mobile-menu [data-action="nav:team"]')).to_have_count(0)
   page.locator('#mobile-menu [data-action="closemenu"]').click()
   check_width('Desktop',1440);expect(page.locator('.desktop-sidebar')).to_be_visible()
   expect(page.locator('.mobile-nav')).to_be_hidden()
   assert not errors,errors
   print('PASS: mobile login, role menu, profile edits, call disposition, draft, IST schedule, agenda filters, desktop layout; no JS errors',flush=True)
   browser.close()
 finally:
  server.terminate()
  try: server.wait(timeout=5)
  except subprocess.TimeoutExpired:server.kill()
