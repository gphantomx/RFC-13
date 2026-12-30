import {hash,random,derive} from "./accounts.mjs"
import {one,run,transaction,queue,check,log} from "./portal.mjs"
export function forgot(d,phone){
 const notice="If the account is eligible, a reset email will be queued."
 const row=one(d,"SELECT m.id,m.email FROM members m JOIN users u ON m.id=u.volunteer WHERE u.phone=? AND m.active=1",String(phone))
 if(!row?.email)return notice
 const now=Date.now()
 if(one(d,"SELECT 1 FROM resets WHERE phone=? AND expires>?",phone,now+1500000))return notice
 const token=random()
 run(d,"INSERT OR REPLACE INTO resets VALUES(?,?,?)",phone,hash(token),now+1800000)
 queue(d,row.email,"RFC 13 password reset","Reset your password within 30 minutes: "+(process.env.RFC_BASE_URL||"http://127.0.0.1:3014")+"/?reset="+token)
 return notice
}
export async function reset(d,b){
 check(typeof b.password==="string"&&b.password.length>=8&&b.password.length<=200,"Use 8 to 200 characters.")
 const key=hash(String(b.token))
 const row=one(d,"SELECT phone FROM resets WHERE token=? AND expires>?",key,Date.now())
 check(row,"Reset link is invalid or expired.")
 const salt=random(),digest=await derive(b.password,salt)
 return transaction(d,()=>{
  check(run(d,"DELETE FROM resets WHERE token=? AND expires>?",key,Date.now()).changes===1)
  run(d,"UPDATE users SET salt=?,digest=? WHERE phone=?",salt,digest,row.phone)
  run(d,"DELETE FROM sessions WHERE phone=?",row.phone)
  return "Password changed. Sign in again."
 })
}
