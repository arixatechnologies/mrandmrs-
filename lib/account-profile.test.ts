import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountProfileInput } from './account-profile';

const profile={name:'Owner',email:'owner@example.invalid',updatedAt:'2026-12-31T01:02:03.004Z'};
test('account profile keeps only normalized owner name and login email',()=>{
  assert.deepEqual(accountProfileInput({...profile,name:'  New Owner  ',email:' OWNER@Example.Invalid '}),{...profile,name:'New Owner'});
  assert.equal(accountProfileInput({...profile,currentPassword:' Test password '}).currentPassword,' Test password ');
});
test('profile rejects invalid names, emails, versions and password types',()=>{
  for(const name of ['', '   ', 'x'.repeat(101), 'Owner\nAdmin',12])assert.throws(()=>accountProfileInput({...profile,name}),/name/);
  for(const email of ['', 'missing-at', 'one@@example.com', 'name@example', 'one two@example.com','x'.repeat(250)+'@mail.com'])assert.throws(()=>accountProfileInput({...profile,email}),/email/);
  for(const updatedAt of ['', '2026-12-31', '2026-19-31T01:02:03.004Z',1])assert.throws(()=>accountProfileInput({...profile,updatedAt}),/Reload/);
  for(const currentPassword of [1,null,'x'.repeat(129)])assert.throws(()=>accountProfileInput({...profile,currentPassword}),/password/);
});
test('profile cannot choose another user, business, role or password hash',()=>{
  for(const key of ['id','userId','businessId','role','active','passwordHash','password','mobile'])assert.throws(()=>accountProfileInput({...profile,[key]:'not-allowed'}),/Only your account/);
  for(const invalid of [null,undefined,[],1,'owner'])assert.throws(()=>accountProfileInput(invalid));
});
