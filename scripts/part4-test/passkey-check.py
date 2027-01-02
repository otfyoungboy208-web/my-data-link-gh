import asyncio,json
from playwright.async_api import async_playwright
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True);ctx=await browser.new_context(viewport={'width':1280,'height':1800});page=await ctx.new_page();cdp=await ctx.new_cdp_session(page);await cdp.send('WebAuthn.enable');auth=await cdp.send('WebAuthn.addVirtualAuthenticator',{'options':{'protocol':'ctap2','transport':'internal','hasResidentKey':True,'hasUserVerification':True,'isUserVerified':True,'automaticPresenceSimulation':True}})
  await page.goto('http://localhost:8091/SignIn');await page.get_by_label('Email address',exact=True).fill('admin@test.local');await page.get_by_label('Password',exact=True).fill('correct-password');await page.get_by_role('button',name='Sign in',exact=True).click();await page.wait_for_url('**/dashboard',wait_until='domcontentloaded');await page.goto('http://localhost:8091/admin/security');await page.get_by_label('Device name').fill('Virtual test laptop');await page.get_by_role('button',name='Register passkey',exact=True).click();await page.get_by_role('heading',name='Virtual test laptop',exact=True).wait_for(timeout=15000);print('register actual WebAuthn virtual authenticator PASS')
  creds=await cdp.send('WebAuthn.getCredentials',{'authenticatorId':auth['authenticatorId']});assert len(creds['credentials'])==1
  await page.get_by_role('button',name='Sign Out',exact=True).last.click();await page.wait_for_url('**/SignIn',wait_until='domcontentloaded');requests=[]
  page.on('request',lambda req:requests.append(req) if '/passkeys/authentication/verify' in req.url else None)
  await page.get_by_role('button',name='Sign in with an admin passkey',exact=True).click();await page.wait_for_url('**/admin',timeout=15000,wait_until='domcontentloaded');print('passkey authentication cryptographically verified PASS')
  request=requests[-1];payload=json.loads(request.post_data);replayed=await ctx.request.post(request.url,data=payload,headers={'Content-Type':'application/json'});assert replayed.status==400;print('authentication replay rejected PASS')
  await page.goto('http://localhost:8091/admin/security');await page.get_by_role('button',name='Remove',exact=True).click();await page.get_by_role('button',name='Remove passkey',exact=True).click();await page.get_by_text('No passkeys registered.',exact=False).wait_for();print('passkey removal PASS')
  await page.get_by_role('button',name='Sign Out',exact=True).last.click();await page.wait_for_url('**/SignIn',wait_until='domcontentloaded');await page.get_by_role('button',name='Sign in with an admin passkey',exact=True).click();await page.get_by_text('Unknown credential',exact=False).wait_for(timeout=15000);assert '/SignIn' in page.url;print('removed credential cannot sign in PASS')
  await page.get_by_label('Email address',exact=True).fill('admin@test.local');await page.get_by_label('Password',exact=True).fill('correct-password');await page.get_by_role('button',name='Sign in',exact=True).click();await page.wait_for_url('**/dashboard',wait_until='domcontentloaded');print('existing password fallback PASS')
  await browser.close()
asyncio.run(main())
