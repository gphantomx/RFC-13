import {NextRequest,NextResponse} from "next/server"
import {account,database,authenticate,hash} from "../../../lib/accounts.mjs"
const reply=(role=null as string|null,status=200)=>NextResponse.json({role},{status,headers:{"Cache-Control":"no-store"}})
export function GET(req:NextRequest){
 const token=req.cookies.get("rfc_session")?.value
 if(!token)return reply()
 const db=database()
 try{return reply(account(db,token)?.volunteer??null)}finally{db.close()}
}
export async function POST(req:NextRequest){
 const origin=req.headers.get("origin")
 if(!origin||new URL(origin).host!==req.headers.get("host")||req.headers.get("content-type")!=="application/json")return reply(null,403)
 const body=await req.json().catch(()=>null)
 if(!body)return reply(null,400)
 const token=req.cookies.get("rfc_session")?.value||""
 const db=database()
 try{
  const opts={httpOnly:true,sameSite:"strict" as const,path:"/",secure:origin.startsWith("https:")}
  if(body.action==="logout"){
   db.prepare("DELETE FROM sessions WHERE id=?").run(hash(token))
   const res=reply()
   res.cookies.set("rfc_session","",{...opts,maxAge:0})
   return res
  }
  const change=body.action==="change"
  const phone=change?account(db,token)?.phone:body.phone
  if(typeof phone!=="string"||!/^\d{10}$/.test(phone)||typeof body.password!=="string"||body.password.length>200||change&&(typeof body.next!=="string"||body.next.length<8||body.next.length>200||body.next===body.password))return reply(null,400)
  const result=await authenticate(db,phone,body.password,change?body.next:null)
  if(!result)return reply(null,401)
  const res=reply(result.role)
  res.cookies.set("rfc_session",result.token,{...opts,maxAge:28800})
  return res
 }finally{db.close()}
}
