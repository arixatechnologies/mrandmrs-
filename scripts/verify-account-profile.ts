// Isolated account fixtures only. Never changes the real owner's login details.
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { NextRequest } from 'next/server';
import { prisma } from '../lib/prisma';
import { GET, PATCH } from '../app/api/account/profile/route';
import { GET as sessionGET, POST as login } from '../app/api/session/route';
import { createSession, sessionCookie } from '../services/session';

async function main() {
  const origin=new URL(process.env.NEXTAUTH_URL||'http://localhost:3000').origin;
  const businesses:string[]=[],users:string[]=[],password='QA-only-'+randomUUID();
  const originalUsers=await prisma.user.findMany({select:{id:true,name:true,email:true,updatedAt:true},orderBy:{id:'asc'}});
  const originalWorkspaces=await prisma.workspaceSnapshot.findMany({orderBy:{businessId:'asc'}});
  const request=(cookie='',body?:unknown,foreign=false)=>new NextRequest(origin+'/api/account/profile',{method:body===undefined?'GET':'PATCH',headers:{Cookie:cookie,Origin:foreign?'https://untrusted.invalid':origin,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  async function fixture() {
    const tag='qa-profile-'+randomUUID();
    const business=await prisma.business.create({data:{name:'Isolated profile QA',slug:tag}});businesses.push(business.id);
    const user=await prisma.user.create({data:{name:'Profile QA Owner',email:tag+'@example.invalid',passwordHash:await bcrypt.hash(password,10),memberships:{create:{businessId:business.id,role:'OWNER',permittedLocationIds:[]}}}});users.push(user.id);
    const session=await createSession(user.id,business.id);
    return {businessId:business.id,userId:user.id,email:user.email,cookie:sessionCookie+'='+session.token,passwordHash:user.passwordHash};
  }
  try {
    const a=await fixture(),b=await fixture();
    assert.equal((await GET(request())).status,401);
    let response=await GET(request(a.cookie));assert.equal(response.status,200);
    let profile=(await response.json()).profile;
    assert.deepEqual(Object.keys(profile).sort(),['email','name','updatedAt']);
    assert.equal(response.headers.get('Cache-Control'),'private, no-store');
    assert.equal((await PATCH(request(a.cookie,profile,true))).status,403);
    assert.equal((await PATCH(request(a.cookie,{...profile,userId:b.userId}))).status,422);
    assert.equal((await PATCH(request(a.cookie,{...profile,name:'x'.repeat(5000)}))).status,413);
    const otherSession=await createSession(a.userId,a.businessId);
    const otherCookie=sessionCookie+'='+otherSession.token;
    response=await PATCH(request(a.cookie,{...profile,name:'Updated QA Owner'}));assert.equal(response.status,200);
    const oldProfile=profile;profile=(await response.json()).profile;
    assert.equal(profile.name,'Updated QA Owner');
    assert.equal((await sessionGET(new NextRequest(origin+'/api/session',{headers:{Cookie:otherCookie}}))).status,200,'Name changes do not sign out other devices');
    assert.equal((await PATCH(request(a.cookie,oldProfile))).status,409,'A stale editor cannot overwrite newer details');
    const changedEmail='updated-'+randomUUID()+'@example.invalid';
    assert.equal((await PATCH(request(a.cookie,{...profile,email:changedEmail}))).status,422,'Email changes require the current password');
    assert.equal((await PATCH(request(a.cookie,{...profile,email:changedEmail,currentPassword:'not-the-password'}))).status,422);
    assert.equal((await PATCH(request(a.cookie,{...profile,email:b.email,currentPassword:password}))).status,409,'Another account email cannot be taken');
    response=await PATCH(request(a.cookie,{...profile,email:changedEmail,currentPassword:password}));assert.equal(response.status,200);
    profile=(await response.json()).profile;assert.equal(profile.email,changedEmail);
    const current=await sessionGET(new NextRequest(origin+'/api/session',{headers:{Cookie:a.cookie}}));assert.equal(current.status,200);assert.equal((await current.json()).user.email,changedEmail);
    assert.equal((await sessionGET(new NextRequest(origin+'/api/session',{headers:{Cookie:otherCookie}}))).status,401,'Email changes revoke other signed-in sessions');
    const saved=await prisma.user.findUniqueOrThrow({where:{id:a.userId}});assert.equal(saved.passwordHash,a.passwordHash,'Profile edits never change the password');
    assert.equal((await prisma.user.findUniqueOrThrow({where:{id:b.userId}})).email,b.email,'Another owner profile is unchanged');
    const loginResponse=await login(new NextRequest(origin+'/api/session',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({email:changedEmail,password})}));assert.equal(loginResponse.status,200,'The updated email works for sign-in');
    const staff=await prisma.user.create({data:{name:'QA cashier',email:'staff-'+randomUUID()+'@example.invalid',passwordHash:a.passwordHash,memberships:{create:{businessId:a.businessId,role:'BILLING_EXECUTIVE',staffRecordId:1,permittedLocationIds:[]}}}});users.push(staff.id);
    await prisma.workspaceSnapshot.create({data:{businessId:a.businessId,data:{'arixa-data:staff':[{id:1,name:'QA cashier',mobile:'',email:'',active:true}]}}});
    const staffSession=await createSession(staff.id,a.businessId,true),staffCookie=sessionCookie+'='+staffSession.token;
    assert.equal((await GET(request(staffCookie))).status,403);assert.equal((await PATCH(request(staffCookie,profile))).status,403);
    const switched=await createSession(a.userId,a.businessId,true);assert.equal((await GET(request(sessionCookie+'='+switched.token))).status,403,'Owner checkout view cannot edit account details');
    for(let i=0;i<5;i++)assert.equal((await PATCH(request(a.cookie,{...profile,email:'wrong-'+randomUUID()+'@example.invalid',currentPassword:'wrong-password'}))).status,422);
    assert.equal((await PATCH(request(a.cookie,{...profile,email:'blocked@example.invalid',currentPassword:'wrong-password'}))).status,429,'Password checks are rate limited');
    assert.equal(await prisma.auditLog.count({where:{businessId:a.businessId,action:'ACCOUNT_PROFILE_UPDATED'}}),2,'Only successful changes are audited');
    assert.ok(isDeepStrictEqual(await prisma.user.findMany({where:{id:{notIn:users}},select:{id:true,name:true,email:true,updatedAt:true},orderBy:{id:'asc'}}),originalUsers),'All real account profiles remain unchanged');
    assert.ok(isDeepStrictEqual(await prisma.workspaceSnapshot.findMany({where:{businessId:{notIn:businesses}},orderBy:{businessId:'asc'}}),originalWorkspaces),'All real workspace data remains unchanged');
    console.log('PASS account profile: saved name/email, current-password verification, sign-in with new email, duplicate/stale protection, session revocation, owner-only access, CSRF, rate limiting and unchanged real data.');
  } finally {
    for(const businessId of businesses){await prisma.auditLog.deleteMany({where:{businessId}});await prisma.business.delete({where:{id:businessId}});}
    for(const id of users)await prisma.user.delete({where:{id}});
    console.log('Removed only the temporary profile QA workspaces and accounts.');
  }
}
main().catch(error=>{console.error(error instanceof assert.AssertionError?error.message:'Profile verification failed; no credentials were logged.');process.exitCode=1;}).finally(()=>prisma.$disconnect());
