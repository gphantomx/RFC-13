import {NextRequest} from "next/server"
import {forgot,reset} from "../../../lib/recovery.mjs"
import {database,random,provision} from "../../../lib/accounts.mjs"
import {one,run,log,identity,check,register,decide,snapshot,settings,transaction} from "../../../lib/portal.mjs"
import {order,gate,settle} from "../../../lib/orders.mjs"
import nodemailer from "nodemailer"

function view(d,m,b){
 if(b.ticket){
  const row=one(d,"SELECT id,name,units,type,status,paid,used FROM orders WHERE token=? AND status='Paid'",b.ticket)
  check(row,"Document unavailable.")
  const config=settings(d)
  return {...row,event:config.event||"2027-02-28",venue:config.venue||"To be confirmed"}
 }
 if(b.code){
  check(process.env.RFC_PAYMENTS==="sandbox")
  const r=one(d,"SELECT id,units,type,status,token,expires FROM orders WHERE remote=? AND provider='sandbox'",b.code)
  check(r,"Checkout unavailable.")
  if(r.status==="Pending"&&Date.now()>=r.expires)r.status="Expired"
  return r
 }
 return snapshot(d,m)
}
async function perform(d,m,b,local){
 if(b.action==="setup"){
  check(local&&typeof b.password==="string"&&typeof b.phone==="string"&&!one(d,"SELECT 1 FROM users WHERE volunteer='ADMIN'"))
  check(typeof b.email==="string"&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email),"Enter a valid administrator email.")
  await provision(b.phone,"ADMIN",b.password,b.email.toLowerCase())
  return "Administrator created. Sign in with your phone."
 }
 if(b.action==="forgot")return forgot(d,b.phone)
 if(b.action==="reset")return reset(d,b)
 if(b.action==="register")return register(d,null,b)
 if(b.action==="simulate"){
  const r=view(d,null,{code:b.code})
  check(r.status==="Pending")
  settle(d,b.code,"sandbox","test_"+random(),r.units*10000,Date.now())
  return view(d,null,{code:b.code})
 }
 check(m,"Sign in again.")
 if(b.action==="terms"){
  run(d,"UPDATE members SET terms=? WHERE id=?",Date.now(),m.id)
  return "Terms accepted"
 }
 check(m.terms)
 if(b.action==="order")return order(d,m,b)
 if(b.action==="decide")return decide(d,m,b)
 if(["lookup","admit"].includes(b.action))return gate(d,m,b)
 if(b.action==="detail"){
  const r=one(d,"SELECT * FROM orders WHERE id=?",b.id)
  check(r&&(r.owner===m.id||m.level==="Admin"))
  return r
 }
 check(m.level==="Admin")
 if(b.action==="add")return register(d,m,b)
 if(b.action==="settings"){
  return transaction(d,()=>{
   for(const key of ["event","venue","terms","about","privacy","refunds","contact","L1_KIT","L2_KIT","DONOR_KIT","SC_MAIN_DECK","OPEN_LIBRARIES"]){
    const v=String(b[key]||"").trim()
    check(v.length<=5000&&(key!==key.toUpperCase()||!v||/^https:\/\//.test(v)),"Use HTTPS for resources and keep text under 5000 characters.")
    run(d,"INSERT OR REPLACE INTO settings VALUES(?,?)",key,v)
   }
   log(d,m.id,"Updated","Event and resources")
   return "Settings saved"
  })
 }
 if(b.action==="toggle"||b.action==="scanner"){
  return transaction(d,()=>{
   check(one(d,"SELECT id FROM members WHERE id=? AND level!='Admin'",b.id))
   if(b.action==="toggle"){
    run(d,"UPDATE members SET active=1-active WHERE id=?",b.id)
    run(d,"DELETE FROM sessions WHERE phone IN (SELECT phone FROM users WHERE volunteer=?)",b.id)
   }else run(d,"UPDATE members SET scanner=1-scanner WHERE id=?",b.id)
   log(d,m.id,b.action,b.id)
   return "Volunteer updated"
  })
 }
 if(b.action==="send"){
  const {SMTP_HOST,SMTP_USER,SMTP_PASS}=process.env
  check(SMTP_HOST&&SMTP_USER&&SMTP_PASS&&process.env.RFC_BASE_URL,"Configure SMTP and a public base URL first.")
  const mail=one(d,"SELECT * FROM mail WHERE id=? AND state IN ('Queued','Failed')",b.id)
  check(mail)
  run(d,"UPDATE mail SET state='Sending' WHERE id=?",b.id)
  try{
   await nodemailer.createTransport({host:SMTP_HOST,port:465,secure:true,auth:{user:SMTP_USER,pass:SMTP_PASS}}).sendMail({from:SMTP_USER,to:mail.email,subject:mail.subject,text:mail.body})
   run(d,"UPDATE mail SET state='Sent' WHERE id=?",b.id)
   return "Sent"
  }catch{run(d,"UPDATE mail SET state='Failed' WHERE id=?",b.id);throw Error("Delivery failed.")}
 }
 throw Error("Unknown action.")
}
async function handle(req:NextRequest){
 const db=database()
 try{
  const m=identity(db,req.cookies.get("rfc_session")?.value||"")
  const local=process.env.RFC_SETUP==="local"&&req.headers.get("host")==="127.0.0.1:3014"&&!req.headers.get("forwarded")&&!req.headers.get("x-real-ip")
  let result
  if(req.method==="GET"){
   result=view(db,m,Object.fromEntries(req.nextUrl.searchParams))
   if(local&&!m&&!one(db,"SELECT 1 FROM users WHERE volunteer='ADMIN'"))result.setup=true
  }
  else{
   const origin=req.headers.get("origin")
   check(origin&&new URL(origin).host===req.headers.get("host")&&req.headers.get("content-type")==="application/json")
   result=await perform(db,m,await req.json(),local)
  }
  return Response.json(result,{headers:{"Cache-Control":"no-store"}})
 }catch(e){
  return Response.json({error:e instanceof Error&&e.constructor===Error&&!e.message.includes("SQL")&&!e.message.includes("constraint")?e.message:"Please check your details."},{status:400})
 }finally{db.close()}
}
export const GET=handle,POST=handle
