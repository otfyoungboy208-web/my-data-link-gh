import asyncio
from playwright.async_api import async_playwright
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);ctx=await b.new_context();page=await ctx.new_page();await page.goto('http://localhost:8091/');await page.wait_for_url('**/SignUp',wait_until='domcontentloaded');print('first visitor SignUp PASS');await page.goto('http://localhost:8091/');await page.wait_for_url('**/SignIn',wait_until='domcontentloaded');print('returning logged out SignIn PASS')
  for email,target in [('customer@test.local','dashboard'),('admin@test.local','admin')]:
   c=await b.new_context();s=await c.new_page();await s.goto('http://localhost:8091/SignIn');await s.get_by_label('Email address',exact=True).fill(email);await s.get_by_label('Password',exact=True).fill('correct-password');await s.get_by_role('button',name='Sign in',exact=True).click();await s.wait_for_url('**/dashboard',wait_until='domcontentloaded');await s.goto('http://localhost:8091/');await s.wait_for_url('**/'+target,wait_until='domcontentloaded');print('signed in '+target+' PASS');await c.close()
  await b.close()
asyncio.run(main())
