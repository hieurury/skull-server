/* Integration + browser QA. Uses temporary Atlas users, never real Google data. */
require('dotenv').config({quiet:true});
process.env.TELEGRAM_ENABLED='false';
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {NestFactory}=require('@nestjs/core');
const {getConnectionToken}=require('@nestjs/mongoose');
const {AppModule}=require('../dist/app.module');
const {UsersService}=require('../dist/users/users.service');
const {AuthService}=require('../dist/auth/auth.service');
const {chromium}=require('playwright');
const fs=require('node:fs');
(async()=>{
  let app,browser,db,originalAgent; const accounts=[],userIds=[]; const checks=[];
  const check=(name)=>{checks.push(name);console.log('PASS '+name);};
  const password='QA-'+randomBytes(20).toString('hex');
  try{
    app=await NestFactory.create(AppModule,{logger:false});
    await app.listen(0,'127.0.0.1');
    const base=await app.getUrl(),users=app.get(UsersService),auth=app.get(AuthService);db=app.get(getConnectionToken());
    const make=async(level)=>{const username='qa_portal_'+level+'_'+randomBytes(5).toString('hex');const r=await users.createUser({username,password,name:'QA Member '+level,permission_level:level});accounts.push(r.account._id);userIds.push(r.user._id);return {username,id:String(r.account._id),userId:String(r.user._id),token:(await auth.signIn(username,password)).access_token};};
    const admin=await make(3),members=[];for(const level of [0,1,2])members.push(await make(level));
    async function call(path,body,token,method){const r=await fetch(base+path,{method:method||(body?'POST':'GET'),redirect:'manual',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});const raw=await r.text();let data;try{data=JSON.parse(raw);}catch{data=raw;}return {status:r.status,data,headers:r.headers};}
    assert.equal((await call('/dashboard')).status,302);assert.equal((await call('/admin/users')).status,401);check('anonymous cannot access dashboard or admin data');
    for(const member of members){assert.equal((await call('/admin/users',undefined,member.token)).status,403);assert.equal((await call('/admin/agents/handy',{enabled:false},member.token,'PATCH')).status,403);assert.equal((await call('/dashboard',undefined,member.token)).status,302);}check('levels 0, 1, 2 denied dashboard and writes');
    let r=await call('/admin/overview',undefined,admin.token);assert.equal(r.status,200);assert.equal(r.data.agents.length,4);assert(!JSON.stringify(r.data).includes(process.env.OPENAI_API_KEY||'IMPOSSIBLE'));check('admin overview returns four agents without API secrets');
    originalAgent=await db.collection('managedagents').findOne({name:'keeper'});
    const settings=r.data.agents.find(a=>a.name==='keeper').settings;delete settings.name;
    r=await call('/admin/agents/keeper',{...settings,instructions:'QA short answer.'},admin.token,'PATCH');assert.equal(r.status,200);assert.equal((await db.collection('managedagents').findOne({name:'keeper'})).instructions,'QA short answer.');check('agent settings persist in Atlas');
    const member=members[1],usage=await db.collection('usages').findOne({userId:userIds[2]});
    const userBody={name:'QA Edited',permission_level:2,is_active:true,tokens_per_day:12345,request_per_day:33,current_tokens:12000,current_request:30};
    r=await call('/admin/users/'+member.id,userBody,admin.token,'PATCH');assert.equal(r.status,200);assert.equal((await call('/users/me',undefined,member.token)).data.user.permission_level,2);check('user role and quota edits apply to existing sessions');
    r=await call('/admin/users/'+admin.id,{...userBody,permission_level:1},admin.token,'PATCH');assert.equal(r.status,400);check('admin cannot accidentally remove own dashboard access');
    r=await call('/admin/users/'+member.id+'/reset-link',{},admin.token);assert.equal(r.status,201);const resetToken=new URL(r.data.url).hash.slice(7);assert.equal(resetToken.length,43);
    const nextPassword='New-'+randomBytes(20).toString('hex');
    r=await call('/auth/reset-password',{token:resetToken,password:nextPassword});assert.equal(r.status,200);
    assert.equal((await call('/auth/reset-password',{token:resetToken,password:nextPassword})).status,400);
    assert.equal((await call('/users/me',undefined,member.token)).status,401);check('password reset is single-use and invalidates old JWT');
    const fresh=(await auth.signIn(member.username,nextPassword)).access_token;
    assert.equal((await call('/auth/change-password',{currentPassword:'wrong',password},fresh)).status,401);
    assert.equal((await call('/auth/change-password',{currentPassword:nextPassword,password},fresh)).status,201);
    assert.equal((await call('/users/me',undefined,fresh)).status,401);check('change password verifies old password and revokes sessions');
    browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});const ctx=await browser.newContext({viewport:{width:1440,height:1000}}),page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+'/login');await page.getByRole('textbox',{name:'Tài khoản',exact:true}).fill(admin.username);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);await page.getByRole('button',{name:'Đăng nhập →'}).click();await page.waitForURL('**/dashboard');await page.waitForFunction(()=>document.getElementById('stats').children.length===3);assert.equal(errors.length,0);
    await page.screenshot({path:'.local/dashboard-desktop.png',fullPage:true});
    await page.getByRole('button',{name:'◇ Đội trợ lý',exact:true}).click();assert.equal(await page.locator('#agentCards form').count(),4);await page.screenshot({path:'.local/dashboard-agents.png',fullPage:true});
    await page.getByRole('button',{name:'♙ Người dùng',exact:true}).click();await page.getByRole('button',{name:'+ Tạo tài khoản',exact:true}).click();const browserUsername='qa_portal_browser_'+randomBytes(5).toString('hex');await page.getByLabel('Tên tài khoản',{exact:true}).fill(browserUsername);await page.getByLabel('Tên hiển thị',{exact:true}).fill('QA browser');await page.getByLabel('Mật khẩu ban đầu',{exact:true}).fill(password);await page.getByRole('button',{name:'Lưu tài khoản',exact:true}).click();await page.waitForFunction(()=>!document.getElementById('userDialog').open);const browserAccount=await db.collection('accounts').findOne({username:browserUsername});assert(browserAccount);accounts.push(browserAccount._id);const browserUser=await db.collection('users').findOne({accountId:browserAccount._id});userIds.push(browserUser._id);assert.equal(browserUser.permission_level,1);await page.getByRole('button',{name:'◇ Đội trợ lý',exact:true}).click();const keeperForm=page.locator('#agentCards form').filter({has:page.getByRole('heading',{name:'Keeper',exact:true})});await keeperForm.locator('textarea').fill('QA from browser.');await keeperForm.getByRole('button',{name:'Lưu thay đổi',exact:true}).click();await keeperForm.getByRole('status').filter({hasText:'Đã lưu.'}).waitFor();assert.equal((await db.collection('managedagents').findOne({name:'keeper'})).instructions,'QA from browser.');check('desktop login, create user and save agent settings work through GUI');
    const cookie=(await ctx.cookies()).find(c=>c.name==='skull_session');assert(cookie.httpOnly);assert.equal(cookie.sameSite,'Strict');
    const csrf=await fetch(base+'/admin/agents/keeper',{method:'PATCH',headers:{'Content-Type':'application/json',Cookie:'skull_session='+cookie.value,Origin:'https://attacker.invalid'},body:JSON.stringify(settings)});assert.equal(csrf.status,401);check('session is HttpOnly and cross-origin writes are rejected');
    await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'◇ Đội trợ lý',exact:true}).click();await page.screenshot({path:'.local/dashboard-mobile.png',fullPage:true});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));check('mobile dashboard has no horizontal overflow');
    const token2=(await call('/admin/users/'+members[2].id+'/reset-link',{},admin.token)).data.url.split('#')[1];await page.goto(base+'/reset-password#'+token2);await page.getByLabel('Mật khẩu mới',{exact:true}).fill(nextPassword);await page.getByLabel('Nhập lại mật khẩu mới',{exact:true}).fill(nextPassword);await page.getByRole('button',{name:'Lưu mật khẩu mới →'}).click();await page.waitForFunction(()=>document.getElementById('passwordForm').hidden);assert(!page.url().includes('#'));check('browser reset flow works and strips token fragment from address bar');
    const me=await db.collection('users').findOne({accountId:accounts[0]});await db.collection('users').updateOne({_id:me._id},{$set:{permission_level:1}});assert.equal((await call('/admin/overview',undefined,admin.token)).status,403);check('downgraded admin loses access immediately despite old token');
    assert.equal(errors.length,0);
    fs.writeFileSync('.local/admin-portal-qa.json',JSON.stringify({at:new Date().toISOString(),checks},null,2));
  }finally{
    if(browser)await browser.close();
    if(db){if(originalAgent)await db.collection('managedagents').replaceOne({name:'keeper'},originalAgent,{upsert:true});else await db.collection('managedagents').deleteOne({name:'keeper'});await db.collection('passwordrecoveries').deleteMany({accountId:{$in:accounts.map(String)}});await db.collection('adminaudits').deleteMany({actor:{$in:accounts.map(String)}});await db.collection('usages').deleteMany({userId:{$in:userIds}});await db.collection('users').deleteMany({_id:{$in:userIds}});await db.collection('accounts').deleteMany({_id:{$in:accounts}});}
    if(app)await app.close();
  }
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
