import {init} from "./portal.mjs"
import {DatabaseSync} from "node:sqlite"
import {randomBytes,scrypt,timingSafeEqual,createHash} from "node:crypto"
import {promisify} from "node:util"
import {mkdirSync} from "node:fs"
import path from "node:path"

const dir=process.env.RFC_DATA_DIR||path.resolve(".local-data")
export function database(){
 mkdirSync(dir,{recursive:true,mode:0o700})
 const db=new DatabaseSync(path.join(dir,"accounts.sqlite"))
 db.exec("CREATE TABLE IF NOT EXISTS users(phone TEXT PRIMARY KEY, volunteer TEXT UNIQUE, salt TEXT, digest BLOB); CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, phone TEXT, expires INTEGER); CREATE TABLE IF NOT EXISTS attempts(phone TEXT PRIMARY KEY,n INTEGER, until INTEGER)")
 init(db)
 for(const u of db.prepare("SELECT volunteer FROM users WHERE volunteer NOT IN (SELECT id FROM members)").all()){
  const level={V0001:"L8",V0002:"L6",V0003:"L4",V0005:"L2",V0007:"L1"}[u.volunteer]
  if(level)db.prepare("INSERT OR IGNORE INTO members(id,name,level,parent,terms) VALUES(?,?,?,?,?)").run(u.volunteer,u.volunteer,level,"",Date.now())
 }
 return db
}
export const random=()=>randomBytes(32).toString("hex")
export const hash=s=>createHash("sha256").update(s).digest("hex")
export const derive=(password,salt)=>promisify(scrypt)(password,salt,64,{N:32768,maxmem:67108864})
export async function provision(phone,volunteer,password,email=null){
 if(!/^\d{10}$/.test(phone)||!["ADMIN","V0001","V0002","V0003","V0005","V0007"].includes(volunteer)||password.length<8||password.length>200)throw Error("Check phone, volunteer and password length")
 const salt=random(),digest=await derive(password,salt)
 const db=database()
 try{
  const profiles={ADMIN:["Administrator","Admin",""],V0001:["Volunteer 001","L8",""],V0002:["Volunteer 002","L6","V0001"],V0003:["Volunteer 003","L4","V0002"],V0005:["Volunteer 005","L2","V0003"],V0007:["Volunteer 007","L1","V0005"]}
  db.exec("BEGIN IMMEDIATE")
  db.prepare("INSERT INTO users VALUES(?,?,?,?)").run(phone,volunteer,salt,digest)
  db.prepare("INSERT INTO members(id,name,level,parent,terms) VALUES(?,?,?,?,?)").run(volunteer,...profiles[volunteer],Date.now())
  if(email)db.prepare("UPDATE members SET email=? WHERE id=?").run(email,volunteer)
  db.exec("COMMIT")
 }finally{db.close()}
}
export function account(db,token){
 return db.prepare("SELECT users.* FROM users JOIN sessions USING(phone) WHERE id=? AND expires>?").get(hash(token),Date.now())
}
export async function authenticate(db,phone,password,next){
 const now=Date.now()
 db.prepare("DELETE FROM attempts WHERE until<=?").run(now)
 if(db.prepare("SELECT 1 FROM attempts WHERE phone=? AND n>=6").get(phone))return
 db.prepare("INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(phone) DO UPDATE SET n=n+1").run(phone,now+600000)
 const user=db.prepare("SELECT * FROM users WHERE phone=?").get(phone)
 const computed=await derive(password,user?.salt||random())
 if(!user||!db.prepare("SELECT 1 FROM members WHERE id=? AND active=1").get(user.volunteer)||!timingSafeEqual(computed,user.digest))return
 const salt=random(),digest=next?await derive(next,salt):null
 if(!db.prepare("SELECT 1 FROM users WHERE phone=? AND salt=?").get(phone,user.salt))return
 const token=random()
 db.exec("BEGIN IMMEDIATE")
 try{
  db.prepare("DELETE FROM attempts WHERE phone=?").run(phone)
  db.prepare("DELETE FROM sessions WHERE expires<=?").run(now)
  if(next){
   db.prepare("DELETE FROM resets WHERE phone=?").run(phone)
   db.prepare("UPDATE users SET salt=?,digest=? WHERE phone=?").run(salt,digest,phone)
   db.prepare("DELETE FROM sessions WHERE phone=?").run(phone)
  }
  db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(hash(token),phone,now+28800000)
  db.exec("COMMIT")
 }catch(e){db.exec("ROLLBACK");throw e}
 return {token,role:user.volunteer}
}
