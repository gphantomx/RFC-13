import {random,derive,account} from "./accounts.mjs"
import {descendants,totals} from "../app/sales.mjs"

export function init(db){
 db.exec(`
 PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS members(
 id TEXT PRIMARY KEY,name TEXT NOT NULL,level TEXT NOT NULL,parent TEXT NOT NULL,
 college TEXT,email TEXT UNIQUE,active INTEGER DEFAULT 1,terms INTEGER,scanner INTEGER DEFAULT 0);
 CREATE INDEX IF NOT EXISTS parent_idx ON members(parent);
 CREATE TABLE IF NOT EXISTS applications(
 number INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT,phone TEXT,email TEXT,college TEXT,
 parent TEXT,salt TEXT,digest BLOB,status TEXT DEFAULT 'Pending',created INTEGER);
 CREATE TABLE IF NOT EXISTS orders(
 id TEXT PRIMARY KEY,owner TEXT,name TEXT,phone TEXT,email TEXT,type TEXT,units INTEGER,
 method TEXT,status TEXT,created INTEGER,expires INTEGER,paid INTEGER,provider TEXT,
 remote TEXT UNIQUE,url TEXT,payment TEXT UNIQUE,token TEXT UNIQUE,used INTEGER DEFAULT 0);
 CREATE INDEX IF NOT EXISTS seller_idx ON orders(owner,created);
 CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT);
 CREATE TABLE IF NOT EXISTS audit(at INTEGER,actor TEXT,event TEXT,target TEXT);
 CREATE TABLE IF NOT EXISTS mail(id INTEGER PRIMARY KEY,email TEXT,subject TEXT,body TEXT,state TEXT DEFAULT 'Queued');
 CREATE TABLE IF NOT EXISTS resets(phone TEXT PRIMARY KEY,token TEXT UNIQUE,expires INTEGER);
 CREATE TABLE IF NOT EXISTS serial(n INTEGER PRIMARY KEY AUTOINCREMENT);
 INSERT OR IGNORE INTO serial VALUES(66);
 `)
}
export function check(condition,message="Access denied"){
 if(!condition)throw new Error(message)
}
export function transaction(db,fn){
 db.exec("BEGIN IMMEDIATE")
 try{const result=fn();db.exec("COMMIT");return result}
 catch(err){db.exec("ROLLBACK");throw err}
}
export const one=(d,q,...p)=>d.prepare(q).get(...p)
export const all=(d,q,...p)=>d.prepare(q).all(...p)
export const run=(d,q,...p)=>d.prepare(q).run(...p)
export function log(db,actor,event,target){
 run(db,"INSERT INTO audit VALUES(?,?,?,?)",Date.now(),actor,event,target)
}
export function queue(db,email,subject,body){
 if(email)run(db,"INSERT INTO mail(email,subject,body) VALUES(?,?,?)",email,subject,body)
}
export function identity(db,token){
 const user=account(db,token)
 if(!user)return null
 const m=one(db,"SELECT * FROM members WHERE id=? AND active=1",user.volunteer)
 return m?{...m,phone:user.phone}:null
}
export function settings(d){
 return Object.fromEntries(all(d,"SELECT * FROM settings").map(x=>[x.key,x.value]))
}
export function contact(b){
 const clean=k=>String(b[k]??"").trim()
 const name=clean("name"),phone=clean("phone"),email=clean("email").toLowerCase(),college=clean("college")
 check(name.length>=2&&name.length<=80&&/^\d{10}$/.test(phone)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&email.length<=200&&college.length<=120,"Check name, phone, email and college.")
 return {name,phone,email,college}
}
const parents={L1:"L2",L2:"L4",L4:"L6",L6:"L8",L8:""}
export function validParent(d,level,parent){
 check(Object.hasOwn(parents,level)&& (level==="L8"?parent==="":one(d,"SELECT level FROM members WHERE id=? AND active=1",parent)?.level===parents[level]),"Choose an active senior at the next level.")
 check(!["L6","L8"].includes(level)||!one(d,"SELECT id FROM members WHERE level=?",level),"This level already has a volunteer.")
}
export function activate(d,b){
 const id="V"+String(run(d,"INSERT INTO serial DEFAULT VALUES").lastInsertRowid).padStart(4,"0")
 run(d,"INSERT INTO members(id,name,level,parent,college,email) VALUES(?,?,?,?,?,?)",id,b.name,b.level,b.parent,b.college,b.email)
 run(d,"INSERT INTO users VALUES(?,?,?,?)",b.phone,id,b.salt,b.digest)
 queue(d,b.email,"RFC 13 account activated","Your volunteer number is "+id+". Sign in with your phone and accept the terms.")
 return id
}
export async function register(d,actor,b){
 const admin=actor?.level==="Admin"&&b.action==="add"
 check(admin||b.action==="register")
 const info=contact(b)
 check(info.college&&typeof b.password==="string"&&b.password.length>=8&&b.password.length<=200,"Enter your college and an 8 to 200 character password.")
 const level=admin?b.level:"L1",parent=String(b.parent||"")
 const salt=random(),digest=await derive(b.password,salt)
 return transaction(d,()=>{
  validParent(d,level,parent)
  check(!one(d,"SELECT 1 FROM users WHERE phone=?",info.phone)&&!one(d,"SELECT 1 FROM members WHERE email=?",info.email)&&!one(d,"SELECT 1 FROM applications WHERE status='Pending' AND (email=? OR phone=?)",info.email,info.phone),"This registration cannot be added. Check for an existing account or request.")
  if(admin){
   const id=activate(d,{...info,level,parent,salt,digest})
   log(d,actor.id,"Created",id)
   return "Account created · "+id
  }
  const key=run(d,"INSERT INTO applications(name,phone,email,college,parent,salt,digest,created) VALUES(?,?,?,?,?,?,?,?)",info.name,info.phone,info.email,info.college,parent,salt,digest,Date.now()).lastInsertRowid
  queue(d,one(d,"SELECT email FROM members WHERE id=?",parent).email,"New L1 request","Open Pending Approvals to review request "+key+".")
  return "Request sent. Your L2 must approve it before sign-in."
 })
}
export function decide(d,actor,b){
 return transaction(d,()=>{
  check(actor.level==="L2"&&["Approve","Reject"].includes(b.decision))
  const row=one(d,"SELECT * FROM applications WHERE number=? AND parent=? AND status='Pending'",b.number,actor.id)
  check(row,"This request is no longer pending.")
  const approve=b.decision==="Approve"
  const id=approve?activate(d,{...row,level:"L1"}):""
  if(!approve)queue(d,row.email,"RFC 13 registration","Your request was declined. Please contact your L2.")
  run(d,"UPDATE applications SET status=?,salt=NULL,digest=NULL WHERE number=?",approve?"Approved":"Rejected",row.number)
  log(d,actor.id,b.decision,String(row.number))
  return approve?"Approved · "+id:"Request rejected"
 })
}
export function snapshot(d,m){
 const config=settings(d)
 const basic={event:config.event||"2027-02-28",venue:config.venue||"To be confirmed",terms:config.terms||"",about:config.about||"",privacy:config.privacy||"",refunds:config.refunds||"",contact:config.contact||""}
 if(!m)return {...basic,leaders:all(d,"SELECT id,name,college FROM members WHERE level='L2' AND active=1 ORDER BY name")}
 if(!m.terms)return {...basic,me:m}
 const admin=m.level==="Admin",global=admin||["L8","L6"].includes(m.level)
 const people=all(d,"SELECT id,name,level,parent,college,active,scanner FROM members WHERE level!='Admin'")
 const scope=descendants(people,m.id)
 scope.add(m.id)
 const visible=people.filter(p=>global||scope.has(p.id))
 const manager=people.find(p=>p.id===m.parent)?.name
 const orders=all(d,"SELECT id,name,owner,type,units,method,status,created,expires,paid,used,provider FROM orders ORDER BY created DESC").filter(o=>global||scope.has(o.owner)).map(o=>({...o,status:o.status==="Pending"&&o.expires<=Date.now()?"Expired":o.status,date:new Date(o.created).toISOString()}))
 const waiting=all(d,"SELECT number,name,college,parent,created FROM applications WHERE status='Pending'").filter(p=>global||scope.has(p.parent))
 const extra=admin?{config,audit:all(d,"SELECT * FROM audit ORDER BY rowid DESC LIMIT 100"),mail:all(d,"SELECT id,email,subject,state FROM mail ORDER BY id DESC LIMIT 100")}:{}
 return {...basic,...extra,me:m,people:visible,orders,manager,waiting,mode:process.env.RFC_PAYMENTS||"disabled"}
}
