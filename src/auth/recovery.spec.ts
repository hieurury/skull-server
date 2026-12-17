import { RecoveryService, FORGOT_REPLY, recoveryAddress } from './recovery.service';
import { digestResetToken } from './password.service';
import { AccountSchema } from '../users/schemas/account.schema';
import * as bcrypt from 'bcryptjs';
const q = (v: any) => ({select(){return this;},exec:async()=>v});
const id='507f1f77bcf86cd799439011';
it('normalizes valid email without stripping plus aliases and rejects header injection', () => {
  expect(recoveryAddress(' Alice+skull@Example.COM ')).toBe('alice+skull@example.com');
  for(const value of ['invalid','a@example.com\r\nBcc: b@example.com',{},''])expect(()=>recoveryAddress(value)).toThrow();
  expect(AccountSchema.indexes()).toContainEqual([{recoveryEmail:1},expect.objectContaining({unique:true,partialFilterExpression:{recoveryEmail:{$type:'string'}}})]);
});
it('checks current password before storing any verification email',async()=>{
  const update=jest.fn();const users={accountModel:{findById:()=>q({is_active:true,password:bcrypt.hashSync('right-password',4)}),findOneAndUpdate:update}};
  const service=new RecoveryService(users as any,{} as any,{configured:()=>true} as any,{} as any);
  await expect(service.requestVerification(id,'qa@example.com','wrong-password')).rejects.toThrow('hiện tại');
  expect(update).not.toHaveBeenCalled();
});
it('verification consumes a matching pending digest with version guard and never trusts email from request',async()=>{
  const token='a'.repeat(43),update=jest.fn(()=>q({_id:id}));
  const users={accountModel:{findOne:()=>q({_id:id,pendingRecoveryEmail:'verified@example.com',pendingRecoveryVersion:2}),findOneAndUpdate:update}};
  const service=new RecoveryService(users as any,{} as any,{} as any,{} as any);
  await service.verify(token);
  expect(update).toHaveBeenCalledWith(expect.objectContaining({pendingRecoveryDigest:digestResetToken(token),$expr:{$eq:[{$ifNull:['$authVersion',0]},2]}}),expect.objectContaining({$set:expect.objectContaining({recoveryEmail:'verified@example.com'}),$unset:expect.objectContaining({pendingRecoveryDigest:1})}));
  update.mockReturnValueOnce(q(null));await expect(service.verify(token)).rejects.toThrow('hết hạn');
});
it('unknown and verified accounts get identical public replies; reset tokens never returned',async()=>{
  const enqueue=jest.fn(),issue=jest.fn().mockResolvedValue({token:'a'.repeat(43),expiresAt:new Date(Date.now()+60000)});
  const findOne=jest.fn().mockReturnValueOnce(q(null)).mockReturnValueOnce(q({_id:id,authVersion:3,recoveryEmail:'qa@example.com',recoveryEmailVerifiedAt:new Date()}));
  const service=new RecoveryService({accountModel:{findOne}} as any,{issue} as any,{configured:()=>true,enqueue} as any,{} as any);jest.spyOn(service,'allowed').mockResolvedValue(true);process.env.APP_PUBLIC_URL='https://skull.example.com';
  const unknown=await service.forgot('unknown');expect(enqueue).not.toHaveBeenCalled();
  const known=await service.forgot('qa@example.com');expect(unknown).toEqual({message:FORGOT_REPLY});expect(known).toEqual(unknown);
  expect(issue).toHaveBeenCalledWith(id,'qa@example.com');expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({kind:'reset',version:3,binding:digestResetToken('a'.repeat(43))}),expect.any(Date));
  expect(JSON.stringify(known)).not.toContain('a'.repeat(43));
});
it('shared unique limiter rejects concurrent duplicate upsert once quota reached',async()=>{
  const service=new RecoveryService({} as any,{} as any,{} as any,{findOneAndUpdate:()=>({exec:async()=>{throw {code:11000};}})} as any);
  expect(await service.allowed('verify','account',60000,1)).toBe(false);
});
